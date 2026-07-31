import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { apiGet } from "../services/api-client";
import { apiPublicNoteSchema } from "../services/note-mapping";
import { createPollEngine, type PollEngine, type PollState } from "../services/poll-engine";

export type { PollState } from "../services/poll-engine";

/**
 * `GET /api/notes/:id`를 2초 간격으로 폴링한다(요구사항 8번). 실제 폴링 정책(backoff, 연결
 * 오류/서버 오류 구분, 처리 timeout에서 background/연결 오류 시간 제외 등)은 RN 의존성이 없는
 * `src/services/poll-engine.ts`(`createPollEngine`)에 있다 — 이 훅은 그 엔진을 React 생명주기와
 * `AppState`에 연결하는 얇은 어댑터일 뿐이다.
 *
 * - 앱이 백그라운드/inactive면 조회를 건너뛰고 진행 중이던 요청을 취소한다(실패로 집계 안 함).
 * - 다시 `active`로 돌아오면 즉시 1회 조회한다.
 * - `pollNow()`는 대기 중인 타이머를 취소하고 즉시 한 번 조회한다 — 화면의 "다시 확인" 버튼과
 *   AppState 활성 복귀가 이 경로를 함께 쓴다. `GET /api/notes/:id` 조회만 트리거하며 다른 어떤
 *   API도 호출하지 않는다.
 * - noteId가 유지되는 한(effect의 유일한 의존성) 엔진 인스턴스는 하나만 존재한다.
 * - 화면이 unmount되면 엔진을 dispose해 타이머와 진행 중인 요청을 모두 정리한다.
 */
export function useProcessingPoll(noteId: string | null): { state: PollState; pollNow: () => void } {
  const [state, setState] = useState<PollState>({ kind: "polling", note: null });
  const engineRef = useRef<PollEngine | null>(null);

  useEffect(() => {
    if (!noteId) return;
    const id = noteId;

    const engine = createPollEngine({
      initiallyActive: AppState.currentState === "active",
      fetchNote: (signal) =>
        apiGet(`/api/notes/${encodeURIComponent(id)}`, (json) => apiPublicNoteSchema.parse(json), signal),
      onState: setState,
    });
    engineRef.current = engine;

    // setState를 effect 안에서 동기적으로 호출하지 않도록(react-hooks/set-state-in-effect) 다음
    // 태스크로 한 틱 미룬다(이 코드베이스의 기존 관용구).
    const startTimer = setTimeout(() => {
      setState({ kind: "polling", note: null });
      engine.start();
    }, 0);

    return () => {
      clearTimeout(startTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, [noteId]);

  // 앱이 백그라운드 -> 활성화로 돌아오면 즉시 한 번 조회하고, 활성 -> 백그라운드/inactive로
  // 나가면 진행 중이던 요청을 취소한다. 엔진 쪽에서 상태 전환을 다시 확인하므로(이미 active면
  // notifyActive가 아무 일도 하지 않는 등) 중복 이벤트가 와도 안전하다.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        engineRef.current?.notifyActive();
      } else {
        engineRef.current?.notifyBackground();
      }
    });
    return () => subscription.remove();
  }, []);

  const pollNow = useCallback(() => {
    engineRef.current?.pollNow();
  }, []);

  return { state, pollNow };
}
