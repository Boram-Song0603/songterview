/**
 * OpenAI 음성 전사 검증 스크립트.
 *
 * 사용법:
 *   npm run verify:openai -- ./test-fixtures/sample.m4a
 *
 * 테스트 오디오가 없다면:
 *   1. 휴대폰이나 Windows 녹음기로 10~30초 길이의 한국어 음성을 녹음한다.
 *   2. 파일명을 sample.m4a로 바꾼다.
 *   3. backend/test-fixtures/sample.m4a 로 저장한다 (이 폴더는 git에 커밋되지 않는다).
 *   4. 위 명령을 실행한다.
 */
import "dotenv/config";
import path from "node:path";
import {
  transcribeAudioFile,
  UnsupportedAudioFileError,
  TranscriptionApiError,
} from "../lib/openai";
import { loadOpenAIEnv } from "../lib/env";

/** status/code로 인증·결제·모델·기타 오류를 구분해 사용자가 바로 조치할 수 있게 안내한다. */
function classifyApiError(err: TranscriptionApiError): string {
  if (err.status === 401) {
    return "인증 오류 — OPENAI_API_KEY가 올바른지 확인하세요.";
  }
  if (err.status === 429 && err.code === "insufficient_quota") {
    return "결제 오류 — OpenAI 계정의 사용 한도/결제 수단을 확인하세요.";
  }
  if (err.status === 429) {
    return "일시적 오류(rate limit) — 잠시 후 다시 시도하세요.";
  }
  if (err.status === 403) {
    return "결제/권한 오류 — 계정의 결제 상태 또는 이 모델에 대한 접근 권한을 확인하세요.";
  }
  if (err.status === 404 || err.code === "model_not_found") {
    return "모델 오류 — OPENAI_TRANSCRIBE_MODEL 값이 이 계정에서 사용 가능한지 `npm run verify:openai-models`로 확인하세요.";
  }
  if (err.status === 400) {
    return "요청 오류 — 파일 형식/모델 조합을 확인하세요 (자세한 내용은 아래 메시지 참고).";
  }
  return "알 수 없는 API 오류";
}

async function main() {
  const filePathArg = process.argv[2];

  if (!filePathArg) {
    console.log("[verify-openai] 파일 경로가 필요합니다.\n");
    console.log("  사용법: npm run verify:openai -- ./test-fixtures/sample.m4a");
    console.log("  테스트 파일이 없다면:");
    console.log("    1. 휴대폰이나 Windows 녹음기로 10~30초 한국어 음성을 녹음하세요.");
    console.log("    2. 파일명을 sample.m4a로 바꾸세요.");
    console.log("    3. backend/test-fixtures/sample.m4a 위치에 복사하세요.");
    process.exitCode = 1;
    return;
  }

  try {
    loadOpenAIEnv();
  } catch (err) {
    console.error("[verify-openai] blocked_by_user_setup: OpenAI 환경변수가 설정되지 않았습니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  const filePath = path.resolve(process.cwd(), filePathArg);
  console.log(`[verify-openai] 파일: ${filePath}`);

  try {
    const result = await transcribeAudioFile(filePath);
    console.log(`[verify-openai] 파일 크기: ${(result.fileSizeBytes / 1024).toFixed(1)} KB`);
    console.log(`[verify-openai] 모델: ${result.model}`);
    if (result.containerBrandFixed) {
      console.log(
        "[verify-openai] 컨테이너 브랜드 보정 적용됨 (ftyp major_brand가 3gp 계열이라 M4A로 고쳐서 전송)."
      );
    }
    console.log("[verify-openai] 전사 결과:\n");
    console.log(result.text);
    console.log("\n[verify-openai] 성공.");
  } catch (err) {
    if (err instanceof UnsupportedAudioFileError) {
      console.error(`[verify-openai] 파일 오류 — ${err.message}`);
    } else if (err instanceof TranscriptionApiError) {
      console.error(`[verify-openai] ${classifyApiError(err)}`);
      console.error(`  (status=${err.status}, code=${err.code}): ${err.message}`);
    } else {
      console.error("[verify-openai] 알 수 없는 오류:", err instanceof Error ? err.message : err);
    }
    process.exitCode = 1;
  }
}

main();
