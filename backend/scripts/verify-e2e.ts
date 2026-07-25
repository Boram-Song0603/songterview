/**
 * Phase 1 실제 end-to-end 검증 스크립트.
 *
 * 실행 중인 backend 서버(`npm run dev`)를 실제 HTTP로 호출해 다음 흐름을 1회 실행한다.
 *   1. POST /api/uploads/presign
 *   2. 발급된 presigned URL로 실제 음성 파일을 R2에 PUT
 *   3. POST /api/process
 *   4. GET /api/notes/:id 폴링
 *   5. 완료 시 Neon/R2/Notion을 직접 조회해 결과를 확인
 *   6. 실패 시 errorStage/errorCode/errorMessage 출력
 *
 * 기능 코드는 건드리지 않는다 — 기존 API/서비스 구현을 그대로 검증하기 위한 스크립트다.
 * 테스트로 생성된 R2 객체/DB 레코드/Notion 페이지는 삭제하지 않는다 (결과를 직접 확인할 수 있도록).
 *
 * 사용법:
 *   npm run dev                                   # 다른 터미널에서 유지
 *   npm run verify:e2e                             # 기본값: test-fixtures/sample.m4a
 *   npm run verify:e2e -- ./test-fixtures/other.m4a
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client as NotionClient } from "@notionhq/client";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { notes } from "../db/schema";
import { loadDeviceAccessEnv } from "../lib/env";
import { objectStorage } from "../lib/storage";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:3000";
const POLL_INTERVAL_MS = 2000;
const MAX_POLLS = 60; // 최대 2분

type PublicNote = {
  id: string;
  status: string;
  title: string | null;
  summary: string | null;
  keyPoints: string[];
  actionItems: unknown[];
  contentType: string | null;
  notionUrl: string | null;
  error: { stage: string | null; code: string | null; message: string | null; retryable: boolean | null } | null;
};

function fail(message: string): never {
  console.error(`[verify-e2e] ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

async function main() {
  const filePathArg = process.argv[2] ?? "./test-fixtures/sample.m4a";
  const filePath = path.resolve(process.cwd(), filePathArg);

  if (!fs.existsSync(filePath)) {
    fail(`파일을 찾을 수 없습니다: ${filePath}`);
  }

  let deviceToken: string;
  try {
    deviceToken = loadDeviceAccessEnv().DEVICE_ACCESS_TOKEN;
  } catch (err) {
    console.error("[verify-e2e] blocked_by_user_setup: DEVICE_ACCESS_TOKEN이 설정되지 않았습니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  const noteId = randomUUID();
  const fileBuffer = fs.readFileSync(filePath);
  const fileName = path.basename(filePath);
  const contentType = "audio/mp4"; // .m4a
  const authHeaders = { Authorization: `Bearer ${deviceToken}` };

  console.log(`[verify-e2e] 대상 서버: ${BACKEND_URL}`);
  console.log(`[verify-e2e] 사용 파일: ${filePath} (${(fileBuffer.byteLength / 1024).toFixed(1)} KB)`);
  console.log(`[verify-e2e] noteId: ${noteId}\n`);

  // 1) presign
  console.log("[verify-e2e] 1) POST /api/uploads/presign 호출 중...");
  let presignRes: Response;
  try {
    presignRes = await fetch(`${BACKEND_URL}/api/uploads/presign`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ noteId, fileName, contentType, sizeBytes: fileBuffer.byteLength }),
    });
  } catch (err) {
    console.error("[verify-e2e] blocked_by_user_setup: 서버에 연결할 수 없습니다.");
    console.error("  조치: 다른 터미널에서 'npm run dev'를 먼저 실행하세요.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }
  if (!presignRes.ok) {
    console.error(`[verify-e2e] presign 실패: HTTP ${presignRes.status}`);
    console.error(await presignRes.text());
    process.exitCode = 1;
    return;
  }
  const presignData = (await presignRes.json()) as {
    audioPathname: string;
    uploadUrl: string;
    expiresIn: number;
  };
  console.log(`[verify-e2e]    audioPathname=${presignData.audioPathname}, expiresIn=${presignData.expiresIn}초`);

  // 2) R2 PUT
  console.log("[verify-e2e] 2) presigned URL로 R2에 실제 업로드 중...");
  const putRes = await fetch(presignData.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: fileBuffer,
  });
  if (!putRes.ok) {
    console.error(`[verify-e2e] R2 업로드 실패: HTTP ${putRes.status}`);
    console.error(await putRes.text());
    process.exitCode = 1;
    return;
  }
  console.log(`[verify-e2e]    업로드 완료 (HTTP ${putRes.status})`);

  // 3) process
  console.log("[verify-e2e] 3) POST /api/process 호출 중 (전체 파이프라인 완료까지 대기)...");
  const processStart = Date.now();
  const processRes = await fetch(`${BACKEND_URL}/api/process`, {
    method: "POST",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      noteId,
      audioPathname: presignData.audioPathname,
      recordedAt: new Date().toISOString(),
      durationSeconds: 11,
    }),
  });
  const processElapsedSec = ((Date.now() - processStart) / 1000).toFixed(1);
  if (!processRes.ok) {
    console.error(`[verify-e2e] process 요청 실패: HTTP ${processRes.status}`);
    console.error(await processRes.text());
    process.exitCode = 1;
    return;
  }
  console.log(`[verify-e2e]    응답 수신 (${processElapsedSec}초 소요)`);

  // 4) GET /api/notes/:id 폴링
  console.log("[verify-e2e] 4) GET /api/notes/:id 폴링 중...");
  let finalNote: PublicNote | null = null;
  for (let attempt = 1; attempt <= MAX_POLLS; attempt += 1) {
    const res = await fetch(`${BACKEND_URL}/api/notes/${noteId}`, { headers: authHeaders });
    if (!res.ok) {
      console.error(`[verify-e2e] notes 조회 실패: HTTP ${res.status}`);
      process.exitCode = 1;
      return;
    }
    const note = (await res.json()) as PublicNote;
    console.log(`[verify-e2e]    (${attempt}/${MAX_POLLS}) status=${note.status}`);
    if (note.status === "done" || note.status === "error") {
      finalNote = note;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  if (!finalNote) {
    console.error("[verify-e2e] 제한 시간 내에 완료되지 않았습니다.");
    process.exitCode = 1;
    return;
  }

  if (finalNote.status === "error") {
    console.error("\n[verify-e2e] 처리 실패.");
    console.error(`  errorStage:   ${finalNote.error?.stage}`);
    console.error(`  errorCode:    ${finalNote.error?.code}`);
    console.error(`  errorMessage: ${finalNote.error?.message}`);
    console.error(`  retryable:    ${finalNote.error?.retryable}`);
    process.exitCode = 1;
    return;
  }

  // 5) 완료 — Neon/R2/Notion 직접 조회로 결과 확인 (GET API가 노출하지 않는 내부 필드 포함)
  console.log("\n[verify-e2e] 5) 완료 — Neon/R2/Notion 직접 조회로 결과 확인 중...\n");

  const db = getDb();
  const [dbNote] = await db.select().from(notes).where(eq(notes.id, noteId));
  if (!dbNote) {
    fail("Neon notes 테이블에서 레코드를 찾을 수 없습니다.");
  }
  console.log(`[verify-e2e] Neon notes 레코드 확인: id=${dbNote.id}, status=${dbNote.status}`);
  console.log(`[verify-e2e]   audioPathname: ${dbNote.audioPathname}`);
  console.log(`[verify-e2e]   transcriptPathname: ${dbNote.transcriptPathname}`);
  console.log(
    `[verify-e2e]   originalContainerBrand: ${dbNote.originalContainerBrand}, containerBrandFixed: ${dbNote.containerBrandFixed}`
  );
  console.log(`[verify-e2e]   notionPageId: ${dbNote.notionPageId}`);
  console.log(`[verify-e2e]   notionUrl: ${dbNote.notionUrl}`);
  console.log(`[verify-e2e]   completedStages: ${JSON.stringify(dbNote.completedStages)}`);

  if (!dbNote.transcriptPathname) {
    fail("transcriptPathname이 저장되지 않았습니다.");
  }
  const transcriptMeta = await objectStorage.getObjectMetadata(dbNote.transcriptPathname);
  console.log(
    `[verify-e2e] R2 전사문 객체 존재 확인: ${transcriptMeta ? "예" : "아니오"} (${dbNote.transcriptPathname}, ${transcriptMeta?.contentLength ?? 0}바이트)`
  );
  if (!transcriptMeta) {
    fail("R2에서 전사문 객체를 찾을 수 없습니다.");
  }

  console.log(`\n[verify-e2e] title: ${dbNote.title}`);
  console.log(`[verify-e2e] summary: ${dbNote.summary}`);
  console.log(`[verify-e2e] keyPoints: ${JSON.stringify(dbNote.keyPoints)}`);
  console.log(`[verify-e2e] actionItems: ${JSON.stringify(dbNote.actionItems)}`);
  if (!dbNote.title || !dbNote.summary) {
    fail("title 또는 summary가 저장되지 않았습니다.");
  }

  if (!dbNote.notionPageId || !dbNote.notionUrl) {
    fail("notionPageId 또는 notionUrl이 저장되지 않았습니다.");
  }

  // Notion에서 실제로 페이지를 다시 조회해 진짜 생성됐는지 확인한다 (DB에 URL만 있고 실제로는
  // 실패했을 가능성을 배제하기 위함). lib/notion.ts는 수정하지 않고 이 스크립트에서만 직접 조회한다.
  const notion = new NotionClient({
    auth: process.env.NOTION_API_KEY,
    notionVersion: process.env.NOTION_VERSION,
  });
  const notionPage = await notion.pages.retrieve({ page_id: dbNote.notionPageId });
  const notionPageUrl = "url" in notionPage ? notionPage.url : "(알 수 없음)";
  console.log(`\n[verify-e2e] Notion 페이지 실제 조회 성공: id=${notionPage.id}, url=${notionPageUrl}`);

  console.log("\n[verify-e2e] 성공. 테스트로 생성된 R2 객체/DB 레코드/Notion 페이지는 삭제하지 않았습니다.");
  console.log(`[verify-e2e] noteId=${noteId}`);
  console.log(`[verify-e2e] Notion 페이지: ${dbNote.notionUrl}`);
}

main().catch((err) => {
  if (!process.exitCode) process.exitCode = 1;
  console.error("[verify-e2e] 실패:", err instanceof Error ? err.message : err);
});
