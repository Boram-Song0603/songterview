import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPendingQuickStart,
  QUICK_RECORD_AUTO_START_DELAY_MS,
  runQuickRecordAutoStart,
  type PendingQuickStartDeps,
  type QuickAutoStartDeps,
} from "./quick-record-auto-start";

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

/**
 * 잠금화면 해제 후 자동 녹음이 시작되지 않던 문제 감사 결과 반영 — "요청을 받음"과 "실제 녹음
 * 시작 완료"를 하나의 boolean으로 뭉치지 않고 pending/in-progress/completed/denied를 구분하는
 * createPendingQuickStart()를 검증한다. AppState/hydration 등 실제 판단은 이 함수를 부르는 쪽
 * (mobile/app/record/active.tsx)의 책임이라, 여기서는 `isReady`/`run`을 순수하게 주입해 검증한다.
 */
function pendingDeps(overrides: Partial<PendingQuickStartDeps> = {}): PendingQuickStartDeps {
  return {
    isReady: vi.fn().mockReturnValue(true),
    run: vi.fn().mockResolvedValue({ kind: "started" }),
    onOutcome: vi.fn(),
    ...overrides,
  };
}

describe("createPendingQuickStart — 준비 안 됐으면 pending 유지", () => {
  it("isReady가 false면 attempt()를 호출해도 run이 호출되지 않는다(즉시 시작하지 않음)", () => {
    const deps = pendingDeps({ isReady: vi.fn().mockReturnValue(false) });
    const controller = createPendingQuickStart(deps);

    controller.attempt();

    expect(deps.run).not.toHaveBeenCalled();
    expect(controller.getStatus()).toBe("pending");
  });

  it("isReady가 false인 동안 attempt()를 여러 번 불러도 여전히 pending이고, true가 되면 그때 run이 호출된다", async () => {
    let ready = false;
    const deps = pendingDeps({ isReady: () => ready });
    const controller = createPendingQuickStart(deps);

    // 잠금 해제(또는 hydration)가 오래 걸리는 상황을 흉내낸다 — 몇 번을 불러도 시작하지 않는다.
    controller.attempt();
    controller.attempt();
    controller.attempt();
    expect(deps.run).not.toHaveBeenCalled();
    expect(controller.getStatus()).toBe("pending");

    // AppState가 active로 바뀌는 시점(1.5초보다 오래 걸렸어도 요청이 폐기되지 않았어야 한다).
    ready = true;
    controller.attempt();
    await Promise.resolve();

    expect(deps.run).toHaveBeenCalledTimes(1);
  });
});

describe("createPendingQuickStart — 성공/실패 최종 상태", () => {
  it("run이 started를 반환하면 completed로 전이되고 onOutcome(completed)가 호출된다", async () => {
    const deps = pendingDeps({ run: vi.fn().mockResolvedValue({ kind: "started" }) });
    const controller = createPendingQuickStart(deps);

    controller.attempt();
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getStatus()).toBe("completed");
    expect(deps.onOutcome).toHaveBeenCalledWith({ kind: "completed" });
  });

  it("run이 denied를 반환하면 denied로 전이되고, 이후 attempt()를 다시 불러도 재시도하지 않는다(무한 재시도 방지)", async () => {
    const deps = pendingDeps({
      run: vi.fn().mockResolvedValue({ kind: "denied", reason: "microphone" }),
    });
    const controller = createPendingQuickStart(deps);

    controller.attempt();
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getStatus()).toBe("denied");
    expect(deps.onOutcome).toHaveBeenCalledWith({ kind: "denied", reason: "microphone" });

    controller.attempt();
    expect(deps.run).toHaveBeenCalledTimes(1);
  });

  it("run이 auth-missing을 반환해도 denied 상태가 되어 더 이상 재시도하지 않는다", async () => {
    const deps = pendingDeps({ run: vi.fn().mockResolvedValue({ kind: "auth-missing" }) });
    const controller = createPendingQuickStart(deps);

    controller.attempt();
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getStatus()).toBe("denied");
    expect(deps.onOutcome).toHaveBeenCalledWith({ kind: "auth-missing" });
  });

  it("run이 reject되면 denied 상태가 되고 onOutcome(error)가 호출된다", async () => {
    const deps = pendingDeps({ run: vi.fn().mockRejectedValue(new Error("native failure")) });
    const controller = createPendingQuickStart(deps);

    controller.attempt();
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getStatus()).toBe("denied");
    expect(deps.onOutcome).toHaveBeenCalledWith({ kind: "error" });
  });
});

describe("createPendingQuickStart — cancelled는 실패가 아니라 재시도 가능한 pending", () => {
  it("run이 cancelled를 반환하면 pending으로 되돌아가 다음 attempt()에서 다시 시도한다", async () => {
    const run = vi.fn().mockResolvedValueOnce({ kind: "cancelled" }).mockResolvedValueOnce({ kind: "started" });
    const deps = pendingDeps({ run });
    const controller = createPendingQuickStart(deps);

    controller.attempt();
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getStatus()).toBe("pending"); // 실패로 확정되지 않음 — 재시도 가능
    expect(deps.onOutcome).not.toHaveBeenCalled();

    controller.attempt();
    await Promise.resolve();
    await Promise.resolve();

    expect(run).toHaveBeenCalledTimes(2);
    expect(controller.getStatus()).toBe("completed");
  });
});

describe("createPendingQuickStart — 중복 실행 방지", () => {
  it("in-progress 상태에서 attempt()를 다시 불러도 run이 또 호출되지 않는다", async () => {
    let resolveRun: (value: { kind: "started" }) => void = () => {};
    const run = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRun = resolve;
        })
    );
    const deps = pendingDeps({ run });
    const controller = createPendingQuickStart(deps);

    controller.attempt();
    expect(controller.getStatus()).toBe("in-progress");

    // AppState active 이벤트가 여러 번 발생하는 상황을 흉내낸다 — 아직 진행 중이므로 무시된다.
    controller.attempt();
    controller.attempt();
    expect(run).toHaveBeenCalledTimes(1);

    resolveRun({ kind: "started" });
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getStatus()).toBe("completed");
  });

  it("completed 이후 attempt()를 다시 불러도 run이 호출되지 않는다(녹음 중 동일 요청 재수신과 동일한 모양)", async () => {
    const deps = pendingDeps({ run: vi.fn().mockResolvedValue({ kind: "started" }) });
    const controller = createPendingQuickStart(deps);

    controller.attempt();
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getStatus()).toBe("completed");

    controller.attempt();
    expect(deps.run).toHaveBeenCalledTimes(1);
  });

  it("이전 시도가 늦게 resolve돼도(새 시도가 이미 진행 중) 그 결과는 무시된다", async () => {
    let firstResolve: (value: { kind: "cancelled" }) => void = () => {};
    const run = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            firstResolve = resolve;
          })
      )
      .mockResolvedValueOnce({ kind: "started" });
    const deps = pendingDeps({ run });
    const controller = createPendingQuickStart(deps);

    controller.attempt(); // 첫 시도 — 아직 미해결 상태로 남겨둠

    // 첫 시도가 아직 안 끝난 상태에서 cancelled로 되돌아간 것처럼 만들고 재시도하는 시나리오를
    // 흉내내기 위해, 먼저 cancelled로 resolve해 pending으로 되돌린 뒤 새 시도를 시작한다.
    firstResolve({ kind: "cancelled" });
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getStatus()).toBe("pending");

    controller.attempt(); // 두 번째 시도 — started로 즉시 resolve
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getStatus()).toBe("completed");
    expect(deps.onOutcome).toHaveBeenCalledTimes(1);
    expect(deps.onOutcome).toHaveBeenCalledWith({ kind: "completed" });
  });
});
