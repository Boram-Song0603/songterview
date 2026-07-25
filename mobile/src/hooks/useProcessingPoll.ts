import { useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { apiGet } from "../services/api-client";
import { apiPublicNoteSchema, mapApiNoteToDetail } from "../services/note-mapping";
import { hasPollTimedOut, POLL_INTERVAL_MS, shouldStopAfterFailures } from "../services/poll-policy";
import { wrapApiError, type RecordingFlowError } from "../services/recording-flow-error";
import type { NoteDetail } from "../types/note";

export type PollState =
  /** note는 아직 첫 응답을 못 받았으면 null, 받았으면 화면이 진행 단계(전사/요약 등)를 실제
   * 값으로 표시할 수 있도록 매번 최신 값을 담는다 — 임의로 단계를 지어내지 않는다. */
  | { kind: "polling"; note: NoteDetail | null }
  | { kind: "done"; note: NoteDetail }
  | { kind: "note-error"; note: NoteDetail }
  | { kind: "timeout" }
  | { kind: "failed"; error: RecordingFlowError };

/**
 * `GET /api/notes/:id`를 2초 간격으로 폴링한다(요구사항 8번).
 * - 앱이 백그라운드면 조회를 건너뛰고, 다시 활성화되면 즉시 1회 조회한다.
 * - 완료(done)/실패(error) 상태를 받으면 폴링을 멈춘다.
 * - 10분이 지나도 끝나지 않으면 timeout으로 멈춘다.
 * - 연속으로 여러 번(5회) 요청 자체가 실패하면(네트워크 등) failed로 멈춘다 — 일시적인 실패
 *   한두 번으로는 전체 흐름을 포기하지 않는다.
 * - noteId가 유지되는 한(effect의 유일한 의존성) 폴링 루프는 하나만 존재한다.
 * - 화면이 unmount되면 예약된 타이머와 진행 중인 요청(AbortController)을 모두 정리한다.
 *
 * `poll` 함수는 effect 내부의 지역 함수로 정의한다 — 컴포넌트 스코프의 useCallback으로 뽑으면
 * 재귀 호출 시점에 자기 참조를 안정적으로 잡을 수 없다(React Compiler
 * react-hooks/immutability 규칙과 충돌).
 */
export function useProcessingPoll(noteId: string | null): PollState {
  const [state, setState] = useState<PollState>({ kind: "polling", note: null });
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const pollNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!noteId) return;
    const id = noteId;

    let mounted = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let abortController: AbortController | null = null;
    let consecutiveFailures = 0;
    const startedAt = Date.now();

    function clearTimer() {
      if (timer) clearTimeout(timer);
      timer = null;
    }

    function poll() {
      if (!mounted) return;

      if (appStateRef.current !== "active") {
        // 백그라운드에서는 조회하지 않고 다음 tick으로만 미룬다 — 활성화 즉시 재개는 아래
        // pollNowRef를 통해 별도 effect가 담당한다.
        timer = setTimeout(poll, POLL_INTERVAL_MS);
        return;
      }

      if (hasPollTimedOut(startedAt, Date.now())) {
        setState({ kind: "timeout" });
        return;
      }

      abortController = new AbortController();

      apiGet(`/api/notes/${encodeURIComponent(id)}`, (json) => apiPublicNoteSchema.parse(json), abortController.signal)
        .then((note) => {
          consecutiveFailures = 0;
          if (!mounted) return;
          const detail = mapApiNoteToDetail(note);
          if (note.status === "done") {
            setState({ kind: "done", note: detail });
            return;
          }
          if (note.status === "error") {
            setState({ kind: "note-error", note: detail });
            return;
          }
          setState({ kind: "polling", note: detail });
          timer = setTimeout(poll, POLL_INTERVAL_MS);
        })
        .catch((err) => {
          if (!mounted) return;
          consecutiveFailures += 1;
          if (shouldStopAfterFailures(consecutiveFailures)) {
            setState({ kind: "failed", error: wrapApiError("polling", err) });
            return;
          }
          timer = setTimeout(poll, POLL_INTERVAL_MS);
        });
    }

    pollNowRef.current = () => {
      clearTimer();
      poll();
    };

    // setState를 effect 안에서 동기적으로 호출하지 않도록(react-hooks/set-state-in-effect) 다음
    // 태스크로 한 틱 미룬다(이 코드베이스의 기존 관용구).
    const startTimer = setTimeout(() => {
      setState({ kind: "polling", note: null });
      poll();
    }, 0);

    return () => {
      clearTimeout(startTimer);
      mounted = false;
      clearTimer();
      abortController?.abort();
      pollNowRef.current = null;
    };
  }, [noteId]);

  // 앱이 백그라운드 -> 활성화로 돌아오면 즉시 한 번 조회한다(PROJECT_SPEC 16장 원칙).
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      const prev = appStateRef.current;
      appStateRef.current = next;
      if (prev !== "active" && next === "active") {
        pollNowRef.current?.();
      }
    });
    return () => subscription.remove();
  }, []);

  return state;
}
