/** useProcessingPoll.ts가 쓰는 순수 정책 함수들 — RN/expo 의존성이 전혀 없어 단위 테스트가 쉽다. */

import { ApiClientError } from "./api-client-error";

export const POLL_INTERVAL_MS = 2000;
export const MAX_POLL_WAIT_MS = 10 * 60 * 1000; // 최대 대기시간 10분(요구사항 8번)
export const MAX_CONSECUTIVE_POLL_FAILURES = 5;

/**
 * 폴링 시작 이후 최대 대기시간을 넘겼는지 판단한다. `pausedMs`는 화면이 background였거나 연결
 * 오류로 서버 상태를 확인하지 못했던 누적 시간이다 — 이 시간은 실제 처리 시간이 아니므로
 * 10분 한도에서 제외한다(화면 꺼짐/네트워크 단절 시간만으로 처리 timeout을 확정하지 않기 위함).
 * 생략하면(pausedMs=0) 기존과 동일하게 동작한다.
 */
export function hasPollTimedOut(startedAt: number, now: number, pausedMs = 0): boolean {
  return now - startedAt - pausedMs > MAX_POLL_WAIT_MS;
}

/** 연속 실패 횟수가 "서버 상태를 확인하지 못하고 있다"고 화면에 표시할 임계치에 도달했는지
 * 판단한다 — 일시적인 실패 한두 번으로는 표시를 바꾸지 않는다. 임계치에 도달해도 폴링 자체를
 * 멈추지는 않는다(연결 오류는 서버 처리 실패가 아니므로) — useProcessingPoll.ts가 이 값을 보고
 * "note-error가 아닌 연결 오류" 표시로만 전환하고 backoff로 계속 재시도한다. */
export function shouldStopAfterFailures(consecutiveFailures: number): boolean {
  return consecutiveFailures >= MAX_CONSECUTIVE_POLL_FAILURES;
}

/**
 * 연속 실패 횟수에 따라 다음 조회까지 대기시간을 늘린다 — 화면 잠금 해제 직후처럼 네트워크가
 * 잠깐 불안정한 구간에서 2초마다 공격적으로 재시도하지 않기 위함이다.
 * 1~2회: 2초(기본 간격), 3~4회: 5초, 5회 이상: 10초로 고정(더 늘어나지 않음).
 */
export function pollBackoffDelayMs(consecutiveFailures: number): number {
  if (consecutiveFailures >= 5) return 10_000;
  if (consecutiveFailures >= 3) return 5_000;
  return POLL_INTERVAL_MS;
}

/**
 * 서버가 실제로 처리에 실패했다고 보기 어려운 오류인지 판별한다 — 타임아웃/네트워크 단절/일시적
 * 5xx/토큰 준비 전(TOKEN_NOT_READY)은 다시 시도하면 해결될 수 있는 "연결 문제"로 취급한다.
 * 인증 실패(AUTH_MISSING/AUTH_INVALID)·404·응답 형식 오류처럼 재시도해도 같은 결과가 나오는
 * 오류는 포함하지 않는다 — 이런 경우는 기존과 동일하게 최종 실패로 처리해야 한다.
 */
export function isConnectionClassError(err: unknown): boolean {
  if (!(err instanceof ApiClientError)) return false;
  return err.code === "NETWORK" || err.code === "TIMEOUT" || err.code === "SERVER" || err.code === "TOKEN_NOT_READY";
}
