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
