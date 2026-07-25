import { afterEach, describe, expect, it, vi } from "vitest";
import { QUICK_RECORD_AUTO_START_DELAY_MS, runQuickRecordAutoStart, type QuickAutoStartDeps } from "./quick-record-auto-start";

function baseDeps(overrides: Partial<QuickAutoStartDeps> = {}): QuickAutoStartDeps {
  return {
    mode: "production",
    token: "dev-token",
    wait: vi.fn().mockResolvedValue(undefined),
    isStillValid: vi.fn().mockReturnValue(true),
    ensurePermissions: vi.fn().mockResolvedValue({ kind: "granted" }),
    start: vi.fn().mockResolvedValue(undefined),
    triggerHaptic: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("runQuickRecordAutoStart — hydration·인증·권한", () => {
  it("Production에서 인증값이 없으면 auth-missing을 반환하고 start를 호출하지 않는다", async () => {
    const deps = baseDeps({ mode: "production", token: "" });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "auth-missing" });
    expect(deps.start).not.toHaveBeenCalled();
    expect(deps.ensurePermissions).not.toHaveBeenCalled();
  });

  it("Mock 모드에서는 실제 마이크/알림 권한 확인을 호출하지 않는다", async () => {
    const deps = baseDeps({ mode: "mock", token: "" });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "started" });
    expect(deps.ensurePermissions).not.toHaveBeenCalled();
    expect(deps.start).toHaveBeenCalledTimes(1);
  });

  it("알림 권한이 거부되면 denied(notification)를 반환하고 start를 호출하지 않는다", async () => {
    const deps = baseDeps({
      ensurePermissions: vi.fn().mockResolvedValue({ kind: "denied", reason: "notification" }),
    });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "denied", reason: "notification" });
    expect(deps.start).not.toHaveBeenCalled();
  });

  it("마이크 권한이 거부되면 denied(microphone)를 반환하고 start를 호출하지 않는다", async () => {
    const deps = baseDeps({
      ensurePermissions: vi.fn().mockResolvedValue({ kind: "denied", reason: "microphone" }),
    });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "denied", reason: "microphone" });
    expect(deps.start).not.toHaveBeenCalled();
  });

  it("권한 허용 완료 후 요청이 여전히 유효하면 start를 호출한다", async () => {
    const deps = baseDeps();

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "started" });
    expect(deps.start).toHaveBeenCalledTimes(1);
  });

  it("권한 확인 도중/이후 화면을 벗어나면(isStillValid=false) start를 호출하지 않는다", async () => {
    let permissionChecked = false;
    const deps = baseDeps({
      ensurePermissions: vi.fn().mockImplementation(async () => {
        permissionChecked = true;
        return { kind: "granted" as const };
      }),
      isStillValid: vi.fn().mockImplementation(() => !permissionChecked),
    });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "cancelled" });
    expect(deps.start).not.toHaveBeenCalled();
  });
});

describe("runQuickRecordAutoStart — 상태 보호", () => {
  it("시작 시점에 이미 유효하지 않으면(recording/preparing 등) start를 호출하지 않는다", async () => {
    const deps = baseDeps({ isStillValid: vi.fn().mockReturnValue(false) });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "cancelled" });
    expect(deps.start).not.toHaveBeenCalled();
    expect(deps.ensurePermissions).not.toHaveBeenCalled();
  });

  it("대기(wait) 이후 유효하지 않게 되면 start를 호출하지 않는다", async () => {
    let waited = false;
    const deps = baseDeps({
      wait: vi.fn().mockImplementation(async () => {
        waited = true;
      }),
      isStillValid: vi.fn().mockImplementation(() => !waited),
    });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "cancelled" });
    expect(deps.start).not.toHaveBeenCalled();
  });
});

describe("runQuickRecordAutoStart — haptic", () => {
  it("녹음 시작 성공 시 haptic을 정확히 한 번 호출한다", async () => {
    const deps = baseDeps();

    await runQuickRecordAutoStart(deps);

    expect(deps.triggerHaptic).toHaveBeenCalledTimes(1);
  });

  it("녹음 시작이 실패하면(start가 reject) haptic을 호출하지 않는다", async () => {
    const deps = baseDeps({ start: vi.fn().mockRejectedValue(new Error("start failed")) });

    await expect(runQuickRecordAutoStart(deps)).rejects.toThrow("start failed");
    expect(deps.triggerHaptic).not.toHaveBeenCalled();
  });

  it("haptic이 실패해도(reject) 녹음 성공 결과(started)는 유지된다", async () => {
    const deps = baseDeps({ triggerHaptic: vi.fn().mockRejectedValue(new Error("haptic unavailable")) });

    const outcome = await runQuickRecordAutoStart(deps);

    expect(outcome).toEqual({ kind: "started" });
  });
});

describe("runQuickRecordAutoStart — timer(약 1초 지연)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("약 1초 이전에는 start가 호출되지 않는다", async () => {
    vi.useFakeTimers();
    const realWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const deps = baseDeps({ wait: realWait });

    const promise = runQuickRecordAutoStart(deps);
    await vi.advanceTimersByTimeAsync(QUICK_RECORD_AUTO_START_DELAY_MS - 1);

    expect(deps.start).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await promise;
  });

  it("약 1초 후 조건이 충족되면 start가 정확히 한 번 호출된다", async () => {
    vi.useFakeTimers();
    const realWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const deps = baseDeps({ wait: realWait });

    const promise = runQuickRecordAutoStart(deps);
    await vi.advanceTimersByTimeAsync(QUICK_RECORD_AUTO_START_DELAY_MS);
    const outcome = await promise;

    expect(outcome).toEqual({ kind: "started" });
    expect(deps.start).toHaveBeenCalledTimes(1);
  });

  it("delayMs를 명시적으로 넘기면 그 값을 쓴다(테스트 전용 오버라이드)", async () => {
    vi.useFakeTimers();
    const realWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const deps = baseDeps({ wait: realWait, delayMs: 50 });

    const promise = runQuickRecordAutoStart(deps);
    await vi.advanceTimersByTimeAsync(49);
    expect(deps.start).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(deps.start).toHaveBeenCalledTimes(1);
  });
});
