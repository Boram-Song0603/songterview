/** useProcessingPoll.ts가 쓰는 순수 정책 함수들 — RN/expo 의존성이 전혀 없어 단위 테스트가 쉽다. */

export const POLL_INTERVAL_MS = 2000;
export const MAX_POLL_WAIT_MS = 10 * 60 * 1000; // 최대 대기시간 10분(요구사항 8번)
export const MAX_CONSECUTIVE_POLL_FAILURES = 5;

/** 폴링 시작 이후 최대 대기시간을 넘겼는지 판단한다. */
export function hasPollTimedOut(startedAt: number, now: number): boolean {
  return now - startedAt > MAX_POLL_WAIT_MS;
}

/** 연속 실패 횟수가 폴링을 포기할 임계치에 도달했는지 판단한다 — 일시적인 실패 한두 번으로는
 * 전체 흐름을 포기하지 않는다. */
export function shouldStopAfterFailures(consecutiveFailures: number): boolean {
  return consecutiveFailures >= MAX_CONSECUTIVE_POLL_FAILURES;
}
