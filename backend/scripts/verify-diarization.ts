/**
 * 화자분리(diarization) 실제 API 검증 스크립트.
 *
 * verify-openai.ts와 달리 전사문 전체를 콘솔에 출력하지 않는다 — 화자 수, segment 수,
 * 각 segment의 speaker/start/end/텍스트 길이만 출력하고 텍스트 내용은 앞부분 일부만
 * 마스킹해서 보여준다. OPENAI_TRANSCRIBE_MODEL이 gpt-4o-transcribe-diarize가 아니면
 * 바로 중단한다 (다른 모델로 폴백하거나 재호출하지 않는다).
 *
 * 사용법:
 *   npm run verify:diarization -- ./test-fixtures/diarize-sample.m4a
 */
import "dotenv/config";
import path from "node:path";
import { transcribeAudioFile, UnsupportedAudioFileError, TranscriptionApiError } from "../lib/openai";
import { DIARIZE_TRANSCRIBE_MODEL } from "../lib/diarization";
import { loadOpenAIEnv } from "../lib/env";

function preview(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}… (${trimmed.length}자 중 일부만 표시)`;
}

async function main() {
  const filePathArg = process.argv[2];
  if (!filePathArg) {
    console.log("사용법: npm run verify:diarization -- ./test-fixtures/diarize-sample.m4a");
    process.exitCode = 1;
    return;
  }

  const env = loadOpenAIEnv();
  if (env.OPENAI_TRANSCRIBE_MODEL !== DIARIZE_TRANSCRIBE_MODEL) {
    console.error(
      `[verify-diarization] OPENAI_TRANSCRIBE_MODEL이 ${DIARIZE_TRANSCRIBE_MODEL}이 아닙니다 (현재: ${env.OPENAI_TRANSCRIBE_MODEL}). 중단합니다.`
    );
    process.exitCode = 1;
    return;
  }

  const filePath = path.resolve(process.cwd(), filePathArg);
  console.log(`[verify-diarization] 파일: ${filePath}`);
  console.log(`[verify-diarization] 모델(요청 예정): ${env.OPENAI_TRANSCRIBE_MODEL}`);
  console.log("[verify-diarization] OpenAI 전사 API 호출 중 (1회)...");

  try {
    const result = await transcribeAudioFile(filePath);

    console.log(`[verify-diarization] 파일 크기: ${(result.fileSizeBytes / 1024).toFixed(1)} KB`);
    console.log(`[verify-diarization] 응답 model 필드: ${result.model}`);
    console.log(`[verify-diarization] 컨테이너 브랜드 보정 적용: ${result.containerBrandFixed} (원본 brand: ${result.originalContainerBrand})`);

    if (!result.diarization.applied) {
      console.error(`[verify-diarization] 화자분리 미적용 — reason: ${result.diarization.reason}`);
      process.exitCode = 1;
      return;
    }

    const { duration, segments } = result.diarization;
    const speakers = new Set(segments.map((s) => s.speaker));

    console.log(`[verify-diarization] diarizationApplied: true`);
    console.log(`[verify-diarization] duration: ${duration}`);
    console.log(`[verify-diarization] segment 수: ${segments.length}`);
    console.log(`[verify-diarization] 화자 수: ${speakers.size} (라벨: ${[...speakers].join(", ")})`);
    console.log(`[verify-diarization] 전체 text 길이: ${result.text.length}자`);
    console.log(
      `[verify-diarization] 필수 필드(speaker/start/end/text) 존재 여부: ${segments.every(
        (s) => typeof s.speaker === "string" && typeof s.start === "number" && typeof s.end === "number" && typeof s.text === "string"
      )}`
    );
    console.log(`[verify-diarization] 빈 transcript 여부: ${result.text.trim().length === 0}`);
    console.log("[verify-diarization] segment 미리보기 (짧게, 비민감 확인용):");
    segments.slice(0, 6).forEach((s, i) => {
      console.log(
        `  #${i} speaker=${s.speaker} start=${s.start} end=${s.end} textLen=${s.text.length} preview="${preview(s.text, 12)}"`
      );
    });

    console.log("\n[verify-diarization] 성공.");
  } catch (err) {
    if (err instanceof UnsupportedAudioFileError) {
      console.error(`[verify-diarization] 파일 오류 — ${err.message}`);
    } else if (err instanceof TranscriptionApiError) {
      console.error(`[verify-diarization] API 오류 (status=${err.status}, code=${err.code}): ${err.message}`);
    } else {
      console.error("[verify-diarization] 알 수 없는 오류:", err instanceof Error ? err.message : err);
    }
    process.exitCode = 1;
  }
}

main();
