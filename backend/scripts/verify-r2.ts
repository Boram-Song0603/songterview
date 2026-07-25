/**
 * Cloudflare R2 (S3 호환) 검증 스크립트.
 * Presigned PUT 생성 -> 업로드 -> HeadObject -> GetObject 다운로드 -> 크기 비교 -> 삭제 -> 삭제 확인.
 *
 * 사용법: npm run verify:r2
 */
import "dotenv/config";
import { objectStorage } from "../lib/storage";
import { loadR2Env } from "../lib/env";

const TEST_PATHNAME = `phase-0.5-verify/${Date.now()}.bin`;
const TEST_CONTENT = Buffer.from(`phase-0.5 r2 검증 ${new Date().toISOString()}`, "utf-8");

/** presigned URL에는 서명된 자격 증명이 포함되므로 호스트만 로그에 남긴다. */
function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "(파싱 실패)";
  }
}

async function main() {
  try {
    loadR2Env();
  } catch (err) {
    console.error("[verify-r2] blocked_by_user_setup: R2 환경변수가 부족합니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  try {
    console.log(`[verify-r2] 1. Presigned PUT URL 생성 중: ${TEST_PATHNAME}`);
    const { uploadUrl, pathname, expiresAt } = await objectStorage.createUploadUrl({
      pathname: TEST_PATHNAME,
      contentType: "application/octet-stream",
      contentLength: TEST_CONTENT.byteLength,
    });
    console.log(`[verify-r2]    host=${safeHost(uploadUrl)} pathname=${pathname} expiresAt=${expiresAt}`);

    console.log("[verify-r2] 2. 테스트 파일 업로드 중...");
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: TEST_CONTENT,
    });
    if (!putRes.ok) {
      throw new Error(`업로드 실패: HTTP ${putRes.status}`);
    }
    console.log(`[verify-r2]    업로드 완료 (HTTP ${putRes.status})`);

    console.log("[verify-r2] 3. HeadObject로 메타데이터 확인 중...");
    const metadata = await objectStorage.getObjectMetadata(TEST_PATHNAME);
    if (!metadata) throw new Error("업로드 직후 HeadObject가 객체를 찾지 못했습니다.");
    console.log(
      `[verify-r2]    contentType=${metadata.contentType ?? "(없음)"} contentLength=${metadata.contentLength}`
    );

    console.log("[verify-r2] 4. GetObject로 다운로드 중...");
    const downloaded = await objectStorage.downloadObject(TEST_PATHNAME);

    console.log("[verify-r2] 5. 원본과 다운로드 크기 비교...");
    if (downloaded.byteLength !== TEST_CONTENT.byteLength) {
      throw new Error(
        `크기 불일치: 원본=${TEST_CONTENT.byteLength}바이트, 다운로드=${downloaded.byteLength}바이트`
      );
    }
    const downloadedText = Buffer.from(downloaded).toString("utf-8");
    if (downloadedText !== TEST_CONTENT.toString("utf-8")) {
      throw new Error("다운로드한 내용이 원본과 다릅니다.");
    }
    console.log(`[verify-r2]    일치 확인됨 (${downloaded.byteLength}바이트)`);

    console.log("[verify-r2] 6. DeleteObject 삭제 중...");
    await objectStorage.deleteObject(TEST_PATHNAME);

    console.log("[verify-r2] 7. 삭제 확인 중...");
    const stillExists = await objectStorage.objectExists(TEST_PATHNAME);
    if (stillExists) {
      throw new Error("삭제 후에도 객체가 여전히 존재합니다.");
    }
    console.log("[verify-r2]    삭제 확인됨.");

    console.log("\n[verify-r2] 모든 단계 통과.");
  } catch (err) {
    console.error("[verify-r2] 실패:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

main();
