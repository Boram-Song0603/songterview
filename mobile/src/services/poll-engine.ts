import { mapApiNoteToDetail, type ApiPublicNote } from "./note-mapping";
import {
  hasPollTimedOut,
  isConnectionClassError,
  MAX_CONSECUTIVE_POLL_FAILURES,
  pollBackoffDelayMs,
  POLL_INTERVAL_MS,
} from "./poll-policy";
import { wrapApiError, type RecordingFlowError } from "./recording-flow-error";
import type { NoteDetail } from "../types/note";

export type PollState =
  /** note는 아직 첫 응답을 못 받았으면 null, 받았으면 화면이 진행 단계(전사/요약 등)를 실제
   * 값으로 표시할 수 있도록 매번 최신 값을 담는다 — 임의로 단계를 지어내지 않는다. */
  | { kind: "polling"; note: NoteDetail | null }
  /** 서버 상태를 아직 확인하지 못한 상태(타임아웃/네트워크 단절/일시적 5xx가 연속으로 발생) —
   * 서버가 실제로 실패했다는 뜻이 아니다. note는 마지막으로 확인된 값(있다면)을 그대로 담는다.
   * 폴링은 계속된다(멈추지 않음). */
  | { kind: "connection-error"; note: NoteDetail | null }
  | { kind: "done"; note: NoteDetail }
  | { kind: "note-error"; note: NoteDetail }
  | { kind: "timeout" }
  /** 인증 실패/404/응답 형식 오류처럼 재시도해도 해결되지 않는 오류 — 최종 실패로 폴링을 멈춘다. */
  | { kind: "failed"; error: RecordingFlowError };

export type PollEngineDeps = {
  /** `GET /api/notes/:id` 한 번 호출. 실패하면 throw한다(ApiClientError 등). */
  fetchNote: (signal: AbortSignal) => Promise<ApiPublicNote>;
  onState: (state: PollState) => void;
  /** 엔진을 만드는 시점의 활성 상태 — 기본 true(포그라운드). RN 훅에서는 AppState.currentState로
   * 채운다. */
  initiallyActive?: boolean;
  /** 아래 세 개는 테스트 전용 주입 지점이다 — 생략하면 실제 시계/타이머를 쓴다. */
  now?: () => number;
  scheduleTimeout?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearScheduledTimeout?: (handle: ReturnType<typeof setTimeout>) => void;
};

export type PollEngine = {
  /** 최초 조회를 시작한다. 같은 엔진 인스턴스에서 두 번 호출해도 두 번째는 무시된다. */
  start: () => void;
  /** 타이머/진행 중인 요청을 모두 정리한다. 이후 어떤 콜백도 호출되지 않는다. */
  dispose: () => void;
  /** 대기 중인 타이머를 취소하고 즉시 한 번 조회한다. `GET /api/notes/:id` 조회만 트리거하며
   * 다른 어떤 API도 호출하지 않는다("다시 확인" 버튼, AppState 활성 복귀가 이 경로를 쓴다). */
  pollNow: () => void;
  /** 화면이 background/inactive에서 active로 돌아왔을 때 호출한다. */
  notifyActive: () => void;
  /** 화면이 background/inactive로 전환됐을 때 호출한다. */
  notifyBackground: () => void;
};

/**
 * `useProcessingPoll.ts`의 폴링 루프를 RN/expo 의존성 없이 순수 로직으로 뽑은 엔진이다
 * (`quick-record-auto-start.ts`의 `createPendingQuickStart`와 같은 패턴 — 실제 시간/네트워크를
 * 주입받아 단위 테스트에서 제어할 수 있게 한다).
 *
 * 핵심 정책:
 * - 조회가 연속으로 실패해도(네트워크/타임아웃/일시적 5xx) 곧바로 최종 실패로 보지 않는다.
 *   `MAX_CONSECUTIVE_POLL_FAILURES`(5회) 미만이면 화면 표시를 바꾸지 않고 조용히 backoff 후
 *   재시도한다(`pollBackoffDelayMs`).
 * - 5회 이상 연속 실패했을 때: 오류가 "연결 문제"로 분류되면(`isConnectionClassError`)
 *   `connection-error`로 표시만 바꾸고 폴링은 계속한다 — 서버가 실제로 실패했다는 뜻이 아니다.
 *   인증 실패/404/응답 형식 오류처럼 재시도해도 해결되지 않는 오류만 `failed`로 최종 처리한다.
 * - `notifyBackground()`가 불리면 활성 상태를 꺼서 이후 조회를 건너뛰고, 진행 중이던 요청이
 *   있으면 취소한다 — 이 취소는 실패로 집계하지 않는다.
 * - `notifyActive()`가 불리면(background/inactive에서 active로 전환될 때만) 즉시 한 번 재조회한다.
 * - background/연결 오류로 쉰 시간은 10분 처리 대기 한도(`hasPollTimedOut`)에서 제외한다 — 화면
 *   꺼짐/네트워크 단절 시간만으로 처리 timeout을 확정하지 않기 위함이다.
 * - 조회가 성공하면 연속 실패 카운터를 0으로 초기화하고 쉰 시간 누적을 끝낸다.
 */
export function createPollEngine(deps: PollEngineDeps): PollEngine {
  const now = deps.now ?? (() => Date.now());
  const scheduleTimeout = deps.scheduleTimeout ?? ((cb, ms) => setTimeout(cb, ms));
  const clearScheduledTimeout = deps.clearScheduledTimeout ?? ((handle) => clearTimeout(handle));

  let disposed = false;
  let finished = false;
  let active = deps.initiallyActive ?? true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let abortController: AbortController | null = null;
  let consecutiveFailures = 0;
  let lastNote: NoteDetail | null = null;
  let pauseStartedAt: number | null = null;
  let pausedMs = 0;
  let startedAt: number | null = null;

  function clearTimer() {
    if (timer !== null) clearScheduledTimeout(timer);
    timer = null;
  }

  /** background였거나 서버 상태를 확인하지 못한 구간의 시작을 기록한다(이미 기록 중이면 무시). */
  function beginPause(at: number) {
    if (pauseStartedAt === null) pauseStartedAt = at;
  }

  /** 서버 상태를 다시 확인하는 데 성공한 시점에만 호출한다. */
  function endPause(at: number) {
    if (pauseStartedAt !== null) {
      pausedMs += at - pauseStartedAt;
      pauseStartedAt = null;
    }
  }

  function emit(state: PollState) {
    if (disposed || finished) return;
    if (state.kind === "done" || state.kind === "note-error" || state.kind === "timeout" || state.kind === "failed") {
      finished = true;
    }
    deps.onState(state);
  }

  function poll() {
    if (disposed || finished) return;

    if (!active) {
      // 백그라운드에서는 조회하지 않고 다음 tick으로만 미룬다 — 활성화 즉시 재개는 notifyActive()가
      // 담당한다. 이 시간은 처리 timeout에 포함하지 않는다.
      beginPause(now());
      timer = scheduleTimeout(poll, POLL_INTERVAL_MS);
      return;
    }

    if (startedAt !== null && hasPollTimedOut(startedAt, now(), pausedMs)) {
      emit({ kind: "timeout" });
      return;
    }

    abortController = new AbortController();
    const controllerForThisPoll = abortController;

    deps
      .fetchNote(controllerForThisPoll.signal)
      .then((note) => {
        if (disposed || finished) return;
        consecutiveFailures = 0;
        endPause(now());
        const detail = mapApiNoteToDetail(note);
        lastNote = detail;
        if (note.status === "done") {
          emit({ kind: "done", note: detail });
          return;
        }
        if (note.status === "error") {
          emit({ kind: "note-error", note: detail });
          return;
        }
        emit({ kind: "polling", note: detail });
        timer = scheduleTimeout(poll, POLL_INTERVAL_MS);
      })
      .catch((err) => {
        if (disposed || finished) return;

        if (controllerForThisPoll.signal.aborted) {
          // background 전환으로 우리가 직접 취소한 요청 — 실패로 집계하지 않는다(왜 reject됐는지와
          // 무관하게, 이 요청의 signal이 우리가 abort()를 부른 결과라면 항상 이 경로를 탄다).
          beginPause(now());
          timer = scheduleTimeout(poll, POLL_INTERVAL_MS);
          return;
        }

        consecutiveFailures += 1;

        if (consecutiveFailures < MAX_CONSECUTIVE_POLL_FAILURES) {
          // 일시적인 실패 한두 번으로는 화면 표시를 바꾸지 않는다 — 조용히 backoff 후 재시도.
          timer = scheduleTimeout(poll, pollBackoffDelayMs(consecutiveFailures));
          return;
        }

        beginPause(now());

        if (isConnectionClassError(err)) {
          // 서버가 실제로 실패했다고 볼 근거가 없다 — note-error가 아니라 연결 오류로 표시하고
          // 폴링은 계속한다.
          emit({ kind: "connection-error", note: lastNote });
          timer = scheduleTimeout(poll, pollBackoffDelayMs(consecutiveFailures));
          return;
        }

        // 인증 실패/404/응답 형식 오류 등 재시도로 해결되지 않는 문제만 최종 실패로 멈춘다.
        emit({ kind: "failed", error: wrapApiError("polling", err) });
      });
  }

  function start() {
    if (startedAt !== null) return; // 이미 시작됨 — 중복 시작 방지
    startedAt = now();
    poll();
  }

  function dispose() {
    disposed = true;
    clearTimer();
    abortController?.abort();
  }

  function pollNow() {
    clearTimer();
    poll();
  }

  function notifyActive() {
    const wasActive = active;
    active = true;
    if (!wasActive) {
      pollNow();
    }
  }

  function notifyBackground() {
    active = false;
    abortController?.abort();
  }

  return { start, dispose, pollNow, notifyActive, notifyBackground };
}
