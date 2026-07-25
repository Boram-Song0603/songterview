import { useCallback, useEffect, useRef, useState } from "react";
import type { ProcessingError, ProcessingStage } from "../types/note";
import { PROCESSING_STAGE_ORDER, type ProcessingScenario } from "../types/processing";

const STAGE_DELAY_MS: Record<ProcessingStage, number> = {
  uploading: 900,
  validating: 700,
  transcribing: 1600,
  structuring: 1300,
  publishing: 900,
  done: 0,
  error: 0,
};

const SCENARIO_FAIL_STAGE: Partial<Record<ProcessingScenario, ProcessingStage>> = {
  "error-transcribe": "transcribing",
  "error-notion": "publishing",
};

const SCENARIO_ERROR: Partial<Record<ProcessingScenario, ProcessingError>> = {
  "error-transcribe": {
    code: "TRANSCRIPTION_FAILED",
    message: "음성을 텍스트로 변환하지 못했어요. 네트워크 상태를 확인한 뒤 다시 시도해주세요.",
    retryable: true,
  },
  "error-notion": {
    code: "NOTION_PUBLISH_FAILED",
    message: "Notion에 등록하지 못했어요. 잠시 후 다시 시도해주세요.",
    retryable: true,
  },
};

export type ProcessingRunState = {
  stage: ProcessingStage;
  error: ProcessingError | null;
  isOffline: boolean;
  /** 이미 성공적으로 지나간 단계 — completedStages와 같은 개념(재시도 시 반복하지 않음을 보여준다). */
  completedStages: ProcessingStage[];
};

/**
 * 실제 backend의 processMeetingWorkflow(단계별 durable step, 완료 단계는 재시도 시 건너뜀)와
 * 같은 정신을 목업으로 재현한다 — 재시도는 실패한 단계부터 이어가고, 이미 끝난 단계를 반복하지
 * 않는다.
 */
export function useMockProcessingRun(scenario: ProcessingScenario) {
  const [state, setState] = useState<ProcessingRunState>({
    stage: "uploading",
    error: null,
    isOffline: scenario === "error-network",
    completedStages: [],
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runIdRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const runFrom = useCallback(
    (startIndex: number, activeScenario: ProcessingScenario, myRunId: number) => {
      const failStage = SCENARIO_FAIL_STAGE[activeScenario];

      const step = (index: number) => {
        if (myRunId !== runIdRef.current) return; // 재시도 등으로 새 run이 시작됨 — 이전 타이머 무시
        const stage = PROCESSING_STAGE_ORDER[index];
        if (!stage) return;

        if (stage === failStage) {
          setState((prev) => ({
            ...prev,
            stage: "error",
            error: SCENARIO_ERROR[activeScenario] ?? null,
          }));
          return;
        }

        setState((prev) => ({ ...prev, stage, error: null }));

        if (stage === "done") return;

        timerRef.current = setTimeout(() => {
          setState((prev) => ({
            ...prev,
            completedStages: prev.completedStages.includes(stage)
              ? prev.completedStages
              : [...prev.completedStages, stage],
          }));
          step(index + 1);
        }, STAGE_DELAY_MS[stage]);
      };

      step(startIndex);
    },
    []
  );

  useEffect(() => {
    runIdRef.current += 1;
    const myRunId = runIdRef.current;
    clearTimer();

    // setState를 effect 안에서 동기적으로 호출하지 않도록(react-hooks/set-state-in-effect) 다음
    // 태스크로 한 틱 미룬다 — 사용자에게는 체감되지 않는 지연이다.
    timerRef.current = setTimeout(() => {
      if (myRunId !== runIdRef.current) return;
      if (scenario === "error-network") {
        setState({ stage: "uploading", error: null, isOffline: true, completedStages: [] });
        return;
      }
      setState({ stage: "uploading", error: null, isOffline: false, completedStages: [] });
      runFrom(0, scenario, myRunId);
    }, 0);

    return clearTimer;
  }, [scenario, clearTimer, runFrom]);

  /** 실패한 단계부터 다시 시도한다 — 완료된 단계는 건너뛴다. 재시도는 항상 성공하는 것으로 시뮬레이션한다. */
  const retry = useCallback(() => {
    runIdRef.current += 1;
    const myRunId = runIdRef.current;
    clearTimer();

    if (state.isOffline) {
      setState((prev) => ({ ...prev, isOffline: false }));
      runFrom(0, "success", myRunId);
      return;
    }

    const resumeIndex = PROCESSING_STAGE_ORDER.indexOf(state.stage === "error" ? failStageOf(state) : state.stage);
    setState((prev) => ({ ...prev, error: null }));
    runFrom(Math.max(resumeIndex, 0), "success", myRunId);
  }, [clearTimer, runFrom, state]);

  /** 테스트용: 자동 진행을 기다리지 않고 즉시 다음 단계로 넘긴다. */
  const advanceForTesting = useCallback(() => {
    clearTimer();
    setState((prev) => {
      const currentIndex = PROCESSING_STAGE_ORDER.indexOf(prev.stage);
      const nextStage = PROCESSING_STAGE_ORDER[currentIndex + 1];
      if (!nextStage) return prev;
      return {
        ...prev,
        stage: nextStage,
        completedStages: prev.completedStages.includes(prev.stage)
          ? prev.completedStages
          : [...prev.completedStages, prev.stage],
      };
    });
  }, [clearTimer]);

  return { state, retry, advanceForTesting };
}

/** state.error가 마지막으로 실패한 단계를 기억하지 않으므로, completedStages 다음 단계를 실패 지점으로 본다. */
function failStageOf(state: ProcessingRunState): ProcessingStage {
  const next = PROCESSING_STAGE_ORDER.find((stage) => !state.completedStages.includes(stage));
  return next ?? "uploading";
}
