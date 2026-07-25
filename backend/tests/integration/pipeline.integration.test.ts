/**
 * Phase 1 파이프라인 통합 테스트. 실제 외부 서비스를 호출한다.
 * `npm run test:integration`으로만 명시적으로 실행한다 (`npm run test`에는 포함되지 않음).
 * 각 서비스의 환경변수가 없으면 실패시키지 않고 건너뛴다 (blocked_by_user_setup과 동일한 사상).
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { transcribeAudioFile, structureMeetingNotes } from "../../lib/openai";
import { objectStorage } from "../../lib/storage";
import { resolveDataSourceId, createTestPage } from "../../lib/notion";
import { getDb } from "../../db/client";
import { notes } from "../../db/schema";
import { eq } from "drizzle-orm";

const hasOpenAI = Boolean(process.env.OPENAI_API_KEY);
const hasR2 = Boolean(
  process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET_NAME
);
const hasNotion = Boolean(
  process.env.NOTION_API_KEY && (process.env.NOTION_DATA_SOURCE_ID || process.env.NOTION_DATABASE_ID)
);
const hasDb = Boolean(process.env.DATABASE_URL);
const sampleAudioPath = path.resolve(process.cwd(), "test-fixtures/sample.m4a");
const hasSampleAudio = fs.existsSync(sampleAudioPath);

describe("OpenAI 전사 (실제 API 호출)", () => {
  it.skipIf(!hasOpenAI || !hasSampleAudio)(
    "transcribes the real sample.m4a file (verifies 3gp4 brand fix survives the real pipeline)",
    async () => {
      const result = await transcribeAudioFile(sampleAudioPath);
      expect(result.text.length).toBeGreaterThan(0);
      expect(typeof result.containerBrandFixed).toBe("boolean");
    }
  );

  if (!hasOpenAI || !hasSampleAudio) {
    it.skip("blocked_by_user_setup: OPENAI_API_KEY 또는 test-fixtures/sample.m4a가 없음", () => {});
  }
});

describe("OpenAI Structured Outputs (실제 API 호출)", () => {
  it.skipIf(!hasOpenAI)("structures a short Korean transcript into the expected schema", async () => {
    const result = await structureMeetingNotes(
      "김민준: 다음 주 월요일까지 시안을 공유하겠습니다. 박지훈: 예산은 이미 승인됐습니다."
    );
    expect(result.title.length).toBeGreaterThan(0);
    expect(["meeting", "lecture", "other"]).toContain(result.contentType);
  });

  if (!hasOpenAI) {
    it.skip("blocked_by_user_setup: OPENAI_API_KEY 없음", () => {});
  }
});

describe("Cloudflare R2 (실제 API 호출)", () => {
  const pathname = `phase-1-integration-test/${randomUUID()}.txt`;

  it.skipIf(!hasR2)("round-trips an object through put/head/get/delete", async () => {
    await objectStorage.putObject(pathname, "phase-1 integration test", "text/plain");
    const metadata = await objectStorage.getObjectMetadata(pathname);
    expect(metadata?.contentLength).toBeGreaterThan(0);

    const downloaded = await objectStorage.downloadObject(pathname);
    expect(Buffer.from(downloaded).toString("utf-8")).toBe("phase-1 integration test");

    await objectStorage.deleteObject(pathname);
    expect(await objectStorage.objectExists(pathname)).toBe(false);
  });

  if (!hasR2) {
    it.skip("blocked_by_user_setup: R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET_NAME 없음", () => {});
  }
});

describe("Notion 페이지 생성 (실제 API 호출)", () => {
  it.skipIf(!hasNotion)("creates a test page via the resolved data source", async () => {
    const { dataSourceId } = await resolveDataSourceId();
    const page = await createTestPage(dataSourceId, `[Phase 1 통합 테스트] ${new Date().toISOString()}`);
    expect(page.pageId).toBeTruthy();

    // Notion API가 app.notion.com과 notion.so 중 어느 쪽 도메인을 반환하든 통과해야 한다.
    const { hostname } = new URL(page.url);
    const isNotionHost = hostname === "app.notion.com" || hostname === "notion.so" || hostname.endsWith(".notion.so");
    expect(isNotionHost).toBe(true);
  });

  if (!hasNotion) {
    it.skip("blocked_by_user_setup: NOTION_API_KEY/NOTION_DATA_SOURCE_ID(또는 NOTION_DATABASE_ID) 없음", () => {});
  }
});

describe("Neon Postgres CRUD (실제 DB 연결)", () => {
  const testId = randomUUID();

  it.skipIf(!hasDb)("creates, reads, updates, and deletes a note row", async () => {
    const db = getDb();
    await db.insert(notes).values({
      id: testId,
      status: "uploaded",
      audioPathname: `phase-1-integration-test/${testId}/original.m4a`,
    });

    const [fetched] = await db.select().from(notes).where(eq(notes.id, testId));
    expect(fetched?.status).toBe("uploaded");

    await db.update(notes).set({ status: "done" }).where(eq(notes.id, testId));
    const [updated] = await db.select().from(notes).where(eq(notes.id, testId));
    expect(updated?.status).toBe("done");
  });

  afterAll(async () => {
    if (!hasDb) return;
    const db = getDb();
    await db.delete(notes).where(eq(notes.id, testId));
  });

  if (!hasDb) {
    it.skip("blocked_by_user_setup: DATABASE_URL 없음", () => {});
  }
});
