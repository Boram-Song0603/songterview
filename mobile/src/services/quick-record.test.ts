import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isQuickAutoStartRequest,
  parseAutoStart,
  QUICK_RECORD_DEDUPE_WINDOW_MS,
  QUICK_RECORD_DEFAULT_TYPE,
} from "./quick-record";

describe("parseAutoStart — query 파싱", () => {
  it('"true"이면 true', () => {
    expect(parseAutoStart("true")).toBe(true);
  });

  it('"false"이면 false', () => {
    expect(parseAutoStart("false")).toBe(false);
  });

  it("없으면(undefined) false", () => {
    expect(parseAutoStart(undefined)).toBe(false);
  });

  it('"True"이면 false(대소문자 관대하지 않음)', () => {
    expect(parseAutoStart("True")).toBe(false);
  });

  it('"TRUE"이면 false', () => {
    expect(parseAutoStart("TRUE")).toBe(false);
  });

  it('"1"이면 false', () => {
    expect(parseAutoStart("1")).toBe(false);
  });

  it('"yes" 등 다른 문자열이면 false', () => {
    expect(parseAutoStart("yes")).toBe(false);
    expect(parseAutoStart("on")).toBe(false);
  });

  it("배열이면 false(비정상 query 형태를 안전하게 처리)", () => {
    expect(parseAutoStart(["true", "true"])).toBe(false);
    expect(parseAutoStart(["true"])).toBe(false);
  });

  it("숫자/불리언/null 등 문자열이 아닌 값도 false", () => {
    expect(parseAutoStart(1)).toBe(false);
    expect(parseAutoStart(true)).toBe(false);
    expect(parseAutoStart(null)).toBe(false);
  });
});

describe("QUICK_RECORD_DEFAULT_TYPE — 빠른 녹음 기본 유형", () => {
  it("기존 RecordingType enum의 'other'를 그대로 쓴다(사용자 표시 '기타')", () => {
    expect(QUICK_RECORD_DEFAULT_TYPE).toBe("other");
  });
});

describe("isQuickAutoStartRequest — 일반 실행과 빠른 실행 구분", () => {
  it("quickStartRequestId가 없으면(일반 실행) false", () => {
    expect(isQuickAutoStartRequest({ quickStartRequestId: null, autostart: "true" })).toBe(false);
    expect(isQuickAutoStartRequest({ autostart: "true" })).toBe(false);
  });

  it("quickStartRequestId가 있어도 autostart=false면 false(녹음 화면만 열기)", () => {
    expect(isQuickAutoStartRequest({ quickStartRequestId: "req-1", autostart: "false" })).toBe(false);
  });

  it("quickStartRequestId가 있고 autostart가 없어도 false", () => {
    expect(isQuickAutoStartRequest({ quickStartRequestId: "req-1" })).toBe(false);
  });

  it("quickStartRequestId가 있고 autostart=true면 true", () => {
    expect(isQuickAutoStartRequest({ quickStartRequestId: "req-1", autostart: "true" })).toBe(true);
  });

  it("외부에서 임의의 type 값을 보내도 이 함수는 애초에 type을 읽지 않는다", () => {
    const params = { quickStartRequestId: "req-1", autostart: "true", type: "meeting" } as Record<string, unknown>;
    // isQuickAutoStartRequest의 파라미터 타입 자체가 quickStartRequestId/autostart만 받으므로
    // 여기 담긴 type 필드는 애초에 함수 시그니처에서 무시된다 — 결과가 흔들리지 않는지만 확인.
    expect(isQuickAutoStartRequest(params as { quickStartRequestId?: string | null; autostart?: unknown })).toBe(
      true
    );
  });
});

describe("shouldConsumeAutoStartRequest — 중복 실행 방지", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("첫 요청은 항상 소비된다", async () => {
    const { shouldConsumeAutoStartRequest: fresh } = await import("./quick-record");
    expect(fresh(1_000)).toBe(true);
  });

  it("deduplication window 안의 동일 이벤트는 중복 처리하지 않는다", async () => {
    const { shouldConsumeAutoStartRequest: fresh } = await import("./quick-record");
    expect(fresh(1_000)).toBe(true);
    expect(fresh(1_000 + QUICK_RECORD_DEDUPE_WINDOW_MS - 1)).toBe(false);
  });

  it("deduplication window가 지나면 같은 URL도 새로운 정상 요청으로 허용한다", async () => {
    const { shouldConsumeAutoStartRequest: fresh } = await import("./quick-record");
    expect(fresh(1_000)).toBe(true);
    expect(fresh(1_000 + QUICK_RECORD_DEDUPE_WINDOW_MS + 1)).toBe(true);
  });
});
