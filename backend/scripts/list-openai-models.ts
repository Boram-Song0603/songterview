/**
 * 현재 OPENAI_API_KEY로 실제 사용 가능한 모델 목록을 조회한다.
 * OPENAI_TRANSCRIBE_MODEL / OPENAI_SUMMARY_MODEL에 어떤 값을 넣을지 정하기 전에 실행한다.
 *
 * 전체 모델을 무분별하게 출력하지 않고 GPT 계열(텍스트/구조화용 후보)과
 * Whisper/Transcribe 계열(전사용 후보)만 걸러서 보여준다. API 키는 절대 출력하지 않는다.
 *
 * 사용법: npm run verify:openai-models
 */
import "dotenv/config";
import OpenAI from "openai";
import { loadOpenAIEnv } from "../lib/env";

const GPT_PATTERN = /^(gpt-|chatgpt-|o[0-9])/i;
const TRANSCRIBE_PATTERN = /whisper|transcribe/i;

async function main() {
  let env: ReturnType<typeof loadOpenAIEnv>;
  try {
    env = loadOpenAIEnv();
  } catch (err) {
    console.error("[list-openai-models] blocked_by_user_setup: OPENAI_API_KEY가 설정되지 않았습니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

  try {
    const page = await openai.models.list();
    const models: { id: string; created: number }[] = [];
    for await (const model of page) {
      models.push({ id: model.id, created: model.created });
    }

    const gptModels = models
      .filter((m) => GPT_PATTERN.test(m.id) && !TRANSCRIBE_PATTERN.test(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));
    const transcribeModels = models
      .filter((m) => TRANSCRIBE_PATTERN.test(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));

    console.log(`[list-openai-models] 이 계정에서 조회 가능한 모델 총 ${models.length}개 (전체 목록은 출력하지 않음)\n`);

    console.log(`[list-openai-models] 구조화(OPENAI_SUMMARY_MODEL) 후보 — GPT 계열 (${gptModels.length}개):`);
    if (gptModels.length === 0) {
      console.log("  (없음)");
    } else {
      for (const m of gptModels) console.log(`  - ${m.id}`);
    }

    console.log(`\n[list-openai-models] 전사(OPENAI_TRANSCRIBE_MODEL) 후보 — Whisper/Transcribe 계열 (${transcribeModels.length}개):`);
    if (transcribeModels.length === 0) {
      console.log("  (없음)");
    } else {
      for (const m of transcribeModels) console.log(`  - ${m.id}`);
    }

    console.log(
      "\n[list-openai-models] 위 목록에서 하나씩 골라 backend/.env.local의 OPENAI_SUMMARY_MODEL, " +
        "OPENAI_TRANSCRIBE_MODEL에 넣으세요."
    );
  } catch (err) {
    if (err instanceof OpenAI.APIError) {
      console.error(`[list-openai-models] OpenAI API 오류 (status=${err.status}, code=${err.code}): ${err.message}`);
    } else {
      console.error("[list-openai-models] 실패:", err instanceof Error ? err.message : err);
    }
    process.exitCode = 1;
  }
}

main();
