/**
 * Anthropic strict tool-use 검증 스크립트.
 * 짧은 한국어 회의 전사문을 submit_meeting_notes 도구로 구조화하고 Zod로 재검증한다.
 *
 * 사용법: npm run verify:anthropic
 */
import "dotenv/config";
import { structureMeetingNotes, meetingNotesResultSchema } from "../lib/anthropic";
import { loadAnthropicEnv } from "../lib/env";

const SAMPLE_TRANSCRIPT = `
오늘 회의는 3분기 마케팅 캠페인 일정 조율입니다.
김민준: 지난주 논의한 대로 신규 캠페인은 8월 첫째 주에 시작하는 것으로 확정하겠습니다.
이서연: 배너 디자인 시안은 제가 이번 주 금요일까지 3개 만들어서 공유하겠습니다.
박지훈: 예산은 이미 승인이 났으니 그 부분은 걱정 안 하셔도 됩니다.
김민준: 그럼 서연님 시안 나오는 대로 다음 주 월요일에 다시 모여서 최종안을 정하죠.
이서연: 네, 알겠습니다.
박지훈: 저는 별도로 처리할 일은 없고, 그냥 진행 상황만 지켜보겠습니다.
`.trim();

async function main() {
  try {
    loadAnthropicEnv();
  } catch (err) {
    console.error("[verify-anthropic] blocked_by_user_setup: ANTHROPIC_API_KEY가 설정되지 않았습니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  console.log("[verify-anthropic] 테스트 전사문으로 구조화 요청 중...\n");

  try {
    const result = await structureMeetingNotes(SAMPLE_TRANSCRIPT);

    // lib/anthropic.ts의 structureMeetingNotes 내부에서 이미 한 번 검증하지만,
    // 검증 스크립트 목적상 반환값을 별도로 다시 한번 확인한다.
    const reValidated = meetingNotesResultSchema.parse(result);

    console.log("[verify-anthropic] 구조화 결과:");
    console.log(JSON.stringify(reValidated, null, 2));
    console.log("\n[verify-anthropic] Zod 재검증 통과.");
  } catch (err) {
    console.error("[verify-anthropic] 실패:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

main();
