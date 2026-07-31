import { describe, expect, it } from "vitest";
import { ApiClientError } from "./api-client-error";
import {
  hasPollTimedOut,
  isConnectionClassError,
  MAX_CONSECUTIVE_POLL_FAILURES,
  MAX_POLL_WAIT_MS,
  pollBackoffDelayMs,
  POLL_INTERVAL_MS,
  shouldStopAfterFailures,
} from "./poll-policy";

describe("hasPollTimedOut", () => {
  it("최대 대기시간(10분) 이내면 false", () => {
    const startedAt = 0;
    expect(hasPollTimedOut(startedAt, MAX_POLL_WAIT_MS - 1)).toBe(false);
  });

  it("정확히 10분이면 아직 초과가 아니다(초과 판정은 '>'만 true)", () => {
    expect(hasPollTimedOut(0, MAX_POLL_WAIT_MS)).toBe(false);
  });

  it("10분을 넘기면 true", () => {
    expect(hasPollTimedOut(0, MAX_POLL_WAIT_MS + 1)).toBe(true);
  });
});

describe("shouldStopAfterFailures", () => {
  it("연속 실패가 임계치 미만이면 false(일시적 실패는 재시도 계속)", () => {
    expect(shouldStopAfterFailures(MAX_CONSECUTIVE_POLL_FAILURES - 1)).toBe(false);
  });

  it("연속 실패가 임계치(5회)에 도달하면 true", () => {
    expect(shouldStopAfterFailures(MAX_CONSECUTIVE_POLL_FAILURES)).toBe(true);
  });

  it("임계치를 넘어도 true", () => {
    expect(shouldStopAfterFailures(MAX_CONSECUTIVE_POLL_FAILURES + 10)).toBe(true);
  });

  it("실패가 0이면 false", () => {
    expect(shouldStopAfterFailures(0)).toBe(false);
  });
});

describe("hasPollTimedOut — pausedMs 반영", () => {
  it("pausedMs를 생략하면 기존과 동일하게 동작한다(0으로 취급)", () => {
    expect(hasPollTimedOut(0, MAX_POLL_WAIT_MS + 1)).toBe(true);
  });

  it("background/연결 오류로 쉰 시간(pausedMs)은 10분 계산에서 제외된다", () => {
    // 실제 경과는 11분이지만 그중 2분이 pausedMs라면, 실질 경과는 9분 — 아직 초과가 아니다.
    const elapsed = MAX_POLL_WAIT_MS + 60_000;
    const paused = 2 * 60_000;
    expect(hasPollTimedOut(0, elapsed, paused)).toBe(false);
  });

  it("pausedMs를 제외하고도 10분을 넘기면 true", () => {
    const elapsed = MAX_POLL_WAIT_MS + 5 * 60_000;
    const paused = 2 * 60_000;
    expect(hasPollTimedOut(0, elapsed, paused)).toBe(true);
  });
});

describe("pollBackoffDelayMs", () => {
  it("1~2회 실패는 기본 간격(2초)", () => {
    expect(pollBackoffDelayMs(1)).toBe(POLL_INTERVAL_MS);
    expect(pollBackoffDelayMs(2)).toBe(POLL_INTERVAL_MS);
  });

  it("3~4회 실패는 5초", () => {
    expect(pollBackoffDelayMs(3)).toBe(5_000);
    expect(pollBackoffDelayMs(4)).toBe(5_000);
  });

  it("5회 이상 실패는 10초로 고정(더 늘어나지 않음)", () => {
    expect(pollBackoffDelayMs(5)).toBe(10_000);
    expect(pollBackoffDelayMs(50)).toBe(10_000);
  });
});

describe("isConnectionClassError", () => {
  it("NETWORK/TIMEOUT/SERVER/TOKEN_NOT_READY는 연결 문제로 분류한다", () => {
    expect(isConnectionClassError(new ApiClientError("NETWORK", "네트워크 연결을 확인해주세요."))).toBe(true);
    expect(isConnectionClassError(new ApiClientError("TIMEOUT", "서버 응답이 지연되고 있어요."))).toBe(true);
    expect(isConnectionClassError(new ApiClientError("SERVER", "서버에 문제가 발생했어요."))).toBe(true);
    expect(isConnectionClassError(new ApiClientError("TOKEN_NOT_READY", "저장된 인증값을 불러오는 중이에요."))).toBe(
      true
    );
  });

  it("AUTH_MISSING/AUTH_INVALID/NOT_FOUND/INVALID_RESPONSE는 연결 문제가 아니다(재시도해도 해결 안 됨)", () => {
    expect(isConnectionClassError(new ApiClientError("AUTH_MISSING", "설정에서 개발용 인증값을 입력해주세요."))).toBe(
      false
    );
    expect(isConnectionClassError(new ApiClientError("AUTH_INVALID", "인증에 실패했어요."))).toBe(false);
    expect(isConnectionClassError(new ApiClientError("NOT_FOUND", "요청한 항목을 찾을 수 없어요."))).toBe(false);
    expect(isConnectionClassError(new ApiClientError("INVALID_RESPONSE", "서버 응답 형식이 올바르지 않아요."))).toBe(
      false
    );
  });

  it("ApiClientError가 아닌 오류는 연결 문제로 분류하지 않는다", () => {
    expect(isConnectionClassError(new Error("일반 오류"))).toBe(false);
    expect(isConnectionClassError("문자열 오류")).toBe(false);
    expect(isConnectionClassError(null)).toBe(false);
  });
});
