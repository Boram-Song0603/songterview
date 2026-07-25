import { describe, expect, it } from "vitest";
import {
  hasPollTimedOut,
  MAX_CONSECUTIVE_POLL_FAILURES,
  MAX_POLL_WAIT_MS,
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
