/**
 * Vercel Private Blob 업로드/다운로드/삭제 검증 스크립트.
 * 실제 회의 음성은 업로드하지 않고 작은 텍스트만 사용한다.
 *
 * 사용법: npm run verify:blob
 */
import "dotenv/config";
import {
  putTestBlob,
  headTestBlob,
  readTestBlob,
  deleteTestBlob,
  assertUrlNotPubliclyAccessible,
} from "../lib/blob";
import { loadBlobEnv } from "../lib/env";

const TEST_CONTENT = `phase-0 blob 검증 ${new Date().toISOString()}`;
const TEST_PATHNAME = `phase-0-verify/${Date.now()}.txt`;

async function main() {
  try {
    loadBlobEnv();
  } catch (err) {
    console.error("[verify-blob] blocked_by_user_setup: BLOB_READ_WRITE_TOKEN이 설정되지 않았습니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  try {
    console.log(`[verify-blob] 업로드 중: ${TEST_PATHNAME}`);
    const uploaded = await putTestBlob(TEST_PATHNAME, TEST_CONTENT);
    console.log(`[verify-blob] 업로드 완료. pathname=${uploaded.pathname}`);
    console.log(`[verify-blob] url=${uploaded.url}`);

    console.log("[verify-blob] 인증 없이 직접 접근 시도 (차단되어야 함)...");
    const accessCheck = await assertUrlNotPubliclyAccessible(uploaded.url);
    if (accessCheck.blocked) {
      console.log(`[verify-blob] 예상대로 차단됨 (HTTP ${accessCheck.status}).`);
    } else {
      console.error(
        `[verify-blob] 경고: private blob이 인증 없이 접근 가능합니다 (HTTP ${accessCheck.status}). Store 설정을 확인하세요.`
      );
      process.exitCode = 1;
    }

    console.log("[verify-blob] 서버 SDK로 읽기 시도...");
    const readBack = await readTestBlob(uploaded.url);
    if (readBack === TEST_CONTENT) {
      console.log("[verify-blob] 읽은 내용이 업로드한 내용과 일치합니다.");
    } else {
      console.error("[verify-blob] 경고: 읽은 내용이 업로드한 내용과 다릅니다.");
      process.exitCode = 1;
    }

    console.log("[verify-blob] 테스트 blob 삭제 중...");
    await deleteTestBlob(uploaded.url);

    try {
      await headTestBlob(uploaded.url);
      console.error("[verify-blob] 경고: 삭제 후에도 head() 조회가 성공했습니다.");
      process.exitCode = 1;
    } catch {
      console.log("[verify-blob] 삭제 확인됨 (head 조회 실패 = 정상).");
    }

    console.log("\n[verify-blob] 모든 단계 통과.");
  } catch (err) {
    console.error("[verify-blob] 실패:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

main();
