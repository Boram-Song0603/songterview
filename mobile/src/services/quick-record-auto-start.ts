import type { DataSourceMode } from "../state/dev-auth-store";
import type { RecordingPermissionResult } from "./audio-permissions";

/**
 * 화면 mount 완료, hydration/권한 상태 확정, 라우트 전환 안정화, 중복 effect·start 호출 방지,
 * 그리고 사용자에게 "녹음 화면이 열렸다"는 최소한의 시각적 피드백을 주기 위한 대기 시간(요구사항
 * 5번 "1초 지연 이유"). 의미 있는 이름의 상수로 분리해둔다.
 */
export const QUICK_RECORD_AUTO_START_DELAY_MS = 1000;

export type QuickAutoStartOutcome =
  | { kind: "started" }
  | { kind: "denied"; reason: "notification" | "microphone" }
  | { kind: "auth-missing" }
  | { kind: "cancelled" };

export type QuickAutoStartDeps = {
  mode: DataSourceMode;
  /** Production일 때만 의미가 있다. 빈 문자열이면 인증값이 없는 것으로 취급한다. */
  token: string;
  /** 대기 시간(ms). 기본값은 QUICK_RECORD_AUTO_START_DELAY_MS — 테스트에서만 오버라이드한다. */
  delayMs?: number;
  /** setTimeout 기반 대기를 주입받는다 — 테스트에서 fake timer로 제어하기 위함. */
  wait: (ms: number) => Promise<void>;
  /**
   * mount 상태·이 자동 시작 요청이 아직 최신인지·현재 녹음 상태가 idle인지를 한 번에 확인한다
   * (요구사항 7번 "현재 녹음 상태 확인", 8번 "start 직전에도 녹음 상태와 mount 상태를 다시
   * 확인"). false면 이 요청은 조용히 취소된 것으로 본다.
   */
  isStillValid: () => boolean;
  /** Production일 때만 호출된다 — 알림 권한 -> 마이크 권한 순서로 확인한다(기존
   * `ensureRecordingPermissions`/`prepareRecordingIfPermitted` 재사용). */
  ensurePermissions: () => Promise<RecordingPermissionResult>;
  /** 실제 녹음 시작(noteId 생성 + phase 전환 + recorder.start() 등 기존 로직 재사용). */
  start: () => Promise<void>;
  /** 녹음 시작 성공 후에만 호출되는 진동 피드백. 이 함수 자체가 실패를 흡수해야 한다. */
  triggerHaptic: () => Promise<void>;
};

/**
 * 빠른 녹음 자동 시작 순서(요구사항 5번): (Production이면) 인증값 확인 -> 알림 권한 -> 마이크
 * 권한 -> 약 1초 대기 -> 실제 녹음 시작 -> 성공 시 haptic. 어느 단계에서든 조건이 충족되지
 * 않으면 그 이유를 반환하고 이후 단계(특히 `start()`)를 호출하지 않는다.
 *
 * React 컴포넌트나 타이머 자체에 의존하지 않는 순수 비동기 함수라 실제 기기/네이티브 모듈 없이
 * 단위 테스트할 수 있다 — hydration 대기는 이 함수의 책임이 아니다(호출부인 record/active.tsx가
 * hydration 완료 후에만 이 함수를 호출한다).
 */
export async function runQuickRecordAutoStart(deps: QuickAutoStartDeps): Promise<QuickAutoStartOutcome> {
  if (!deps.isStillValid()) {
    return { kind: "cancelled" };
  }

  if (deps.mode === "production" && !deps.token) {
    return { kind: "auth-missing" };
  }

  if (deps.mode === "production") {
    const permission = await deps.ensurePermissions();
    if (permission.kind === "denied") {
      return { kind: "denied", reason: permission.reason };
    }
  }

  if (!deps.isStillValid()) {
    return { kind: "cancelled" };
  }

  await deps.wait(deps.delayMs ?? QUICK_RECORD_AUTO_START_DELAY_MS);

  if (!deps.isStillValid()) {
    return { kind: "cancelled" };
  }

  await deps.start();

  try {
    await deps.triggerHaptic();
  } catch {
    // haptic 실패가 녹음 성공 결과를 바꾸지 않는다(요구사항 6번).
  }

  return { kind: "started" };
}

// ---- 잠금화면 해제 대기 — pending 요청 보존 ----
//
// 잠금화면 해제 후 자동 녹음이 시작되지 않는 문제를 감사한 결과, 기존 코드는 "요청을 받음"과
// "실제로 한 번 시도해봄"을 구분하지 않았다(quickStartHandledRef 하나로 뭉쳐 있었음) — hydration만
// 끝나면 AppState가 실제로 foreground인지 확인하지 않고 바로 시도했고, 그 시도가 실패(취소)해도
// 다시는 재시도하지 않았다. 아래 컨트롤러는 "받음(pending)"과 "실제 시작 완료(completed)"를
// 명확히 분리하고, 아직 준비되지 않았으면(`isReady()`가 false) 조용히 pending을 유지하다가
// 준비 신호(AppState active 전환 등)가 올 때마다 다시 `attempt()`를 불러도 안전하게 만든다.

export type PendingQuickStartStatus = "pending" | "in-progress" | "completed" | "denied";

export type PendingQuickStartOutcome =
  | { kind: "completed" }
  | { kind: "denied"; reason: "notification" | "microphone" }
  | { kind: "auth-missing" }
  | { kind: "error" };

export type PendingQuickStartDeps = {
  /** 지금 실제로 한 번 시도해도 되는지(hydration 완료·AppState active·recorder idle 등) —
   * 호출부가 판단해서 알려준다. 이 함수 자체는 부작용이 없어야 한다. */
  isReady: () => boolean;
  /** 실제 한 번의 시도(권한 확인 -> 대기 -> 시작). 보통 `runQuickRecordAutoStart(...)` 호출을
   * 그대로 넘긴다. */
  run: () => Promise<QuickAutoStartOutcome>;
  /** 시도가 최종 상태(completed/denied)에 도달했을 때만 정확히 한 번 호출된다. */
  onOutcome: (outcome: PendingQuickStartOutcome) => void;
};

export type PendingQuickStartController = {
  /**
   * 지금 조건이 맞으면(`isReady()`) 실제 시도를 한 번 시작한다. 이미 진행 중이거나(in-progress)
   * 최종 상태(completed/denied)면 아무 것도 하지 않는다 — AppState 변화·재렌더링 등 여러 이벤트가
   * 이 함수를 반복 호출해도 안전하다.
   */
  attempt: () => void;
  getStatus: () => PendingQuickStartStatus;
};

/**
 * `run()`이 `{ kind: "cancelled" }`를 반환하면(시도 도중 유효하지 않게 됨 — 예: 대기 중
 * AppState가 active가 아니게 됨) 실패로 취급하지 않고 상태를 pending으로 되돌려, 다음
 * `attempt()` 호출(AppState가 다시 active가 될 때 등)에서 이어서 시도할 수 있게 한다.
 * `started`/`denied`/`auth-missing`/오류는 모두 최종 상태이며, 이후 `attempt()`를 아무리 호출해도
 * 다시 시도하지 않는다(권한 거부 시 무한 재시도 방지).
 */
export function createPendingQuickStart(deps: PendingQuickStartDeps): PendingQuickStartController {
  let status: PendingQuickStartStatus = "pending";
  let attemptId = 0;

  function attempt(): void {
    if (status !== "pending") return;
    if (!deps.isReady()) return;

    status = "in-progress";
    attemptId += 1;
    const myAttemptId = attemptId;

    deps
      .run()
      .then((outcome) => {
        if (myAttemptId !== attemptId) return; // 이미 새 시도로 대체됨(이 결과는 무시)
        if (outcome.kind === "started") {
          status = "completed";
          deps.onOutcome({ kind: "completed" });
          return;
        }
        if (outcome.kind === "denied") {
          status = "denied";
          deps.onOutcome({ kind: "denied", reason: outcome.reason });
          return;
        }
        if (outcome.kind === "auth-missing") {
          status = "denied";
          deps.onOutcome({ kind: "auth-missing" });
          return;
        }
        // cancelled — 아직 실패로 확정된 게 아니므로 pending으로 되돌려 재시도를 허용한다.
        status = "pending";
      })
      .catch(() => {
        if (myAttemptId !== attemptId) return;
        status = "denied";
        deps.onOutcome({ kind: "error" });
      });
  }

  return {
    attempt,
    getStatus: () => status,
  };
}
