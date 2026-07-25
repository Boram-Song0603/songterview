import { start } from "workflow/api";
import { runProcessMeetingPipeline } from "../services/process-meeting";
import { processMeetingWorkflow } from "../workflows/process-meeting-workflow";

/**
 * 실제 처리 실행기를 감추는 인터페이스. Phase 2 1단계에서 VercelWorkflowEngine을 추가했다
 * (docs/DECISIONS.md 13번) — LocalDirectProcessingEngine과 동일한 인터페이스를 구현하므로
 * processingEngine이 가리키는 구현체만 교체하면 API 라우트/서비스 계층은 손대지 않아도 된다.
 */
export interface ProcessingEngine {
  start(noteId: string): Promise<string>;
  retry(noteId: string, fromStage: string): Promise<string>;
}

/**
 * 개발 및 통합 테스트 전용 구현체.
 *
 * 요청 핸들러 안에서 파이프라인을 동기적으로 실행하고 완료(또는 오류) 후 반환한다.
 * `npm run dev`(타임아웃 없음)나 스크립트 기반 테스트에는 문제가 없지만, Vercel 프로덕션
 * 배포에서는 함수 타임아웃(Hobby 플랜 기준 최대 300초)에 걸릴 수 있어 최종 프로덕션 구조가
 * 될 수 없다. 실제 Vercel 배포로 Workflow SDK를 검증한 뒤 VercelWorkflowEngine으로
 * 교체해야 한다 (docs/DECISIONS.md 참고).
 */
export class LocalDirectProcessingEngine implements ProcessingEngine {
  async start(noteId: string): Promise<string> {
    await runProcessMeetingPipeline(noteId);
    return `local-${noteId}`;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 인터페이스 계약상 필요한 매개변수
  async retry(noteId: string, _fromStage: string): Promise<string> {
    // fromStage는 인터페이스 계약상 받지만, 실제로 어떤 단계를 건너뛸지는
    // runProcessMeetingPipeline이 notes.completed_stages(신뢰 가능한 소스)를 보고 스스로 판단한다.
    await runProcessMeetingPipeline(noteId);
    return `local-retry-${noteId}`;
  }
}

/**
 * 프로덕션(Vercel 배포) 구현체. `POST /api/process`/`retry` 핸들러가 이 엔진의 start/retry를
 * 호출하면 워크플로 실행을 큐에 넣기만 하고 즉시 반환한다(functions 실행시간 한도에 걸리지
 * 않음, docs/DECISIONS.md 13.1~13.2). 실제 처리는 workflows/process-meeting-workflow.ts의
 * 각 "use step" 함수가 맡고, 완료/실패 상태는 각 스텝이 직접 Neon에 기록한다.
 *
 * retry()도 start()와 동일하게 새 워크플로 실행을 시작한다 — Workflow SDK에는 "특정 단계부터
 * 재개"하는 내장 기능이 없으므로, 각 스텝이 매번 notes.completed_stages를 다시 읽어 이미 끝난
 * 단계를 스스로 건너뛰는 방식으로 재개를 구현했다(workflows/process-meeting-workflow.ts 참고).
 */
export class VercelWorkflowEngine implements ProcessingEngine {
  async start(noteId: string): Promise<string> {
    const run = await start(processMeetingWorkflow, [noteId]);
    return run.runId;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 인터페이스 계약상 필요한 매개변수
  async retry(noteId: string, _fromStage: string): Promise<string> {
    const run = await start(processMeetingWorkflow, [noteId]);
    return run.runId;
  }
}

export type ProcessingEngineKind = "local" | "vercel-workflow";

/**
 * 실행 환경에 따라 엔진을 고른다.
 * - `PROCESSING_ENGINE` 환경변수가 명시되어 있으면 그 값을 그대로 따른다(로컬에서 Workflow
 *   엔진을 강제로 테스트하거나, 반대로 배포 환경에서 문제 발생 시 Local로 되돌리는 탈출구).
 * - 명시가 없으면 Vercel이 자동으로 설정하는 `VERCEL` 환경변수 유무로 자동 선택한다 — 로컬
 *   `npm run dev`/테스트는 항상 LocalDirectProcessingEngine, 실제 Vercel 배포는 항상
 *   VercelWorkflowEngine을 쓴다.
 */
export function resolveProcessingEngine(): ProcessingEngine {
  // 빈 문자열("")도 "설정 안 됨"으로 취급한다 — .env.local/Vercel 대시보드에 빈 값으로 남아있는
  // 경우가 실제로 있을 수 있고, 빈 문자열은 nullish가 아니라서 `??`로는 걸러지지 않기 때문이다.
  const rawOverride = process.env.PROCESSING_ENGINE;
  const override = rawOverride ? rawOverride : undefined;
  if (override && override !== "local" && override !== "vercel-workflow") {
    throw new Error(
      `PROCESSING_ENGINE 값이 올바르지 않습니다: "${override}" (local 또는 vercel-workflow만 허용)`
    );
  }

  const kind: ProcessingEngineKind =
    (override as ProcessingEngineKind | undefined) ?? (process.env.VERCEL ? "vercel-workflow" : "local");

  return kind === "vercel-workflow" ? new VercelWorkflowEngine() : new LocalDirectProcessingEngine();
}

export const processingEngine: ProcessingEngine = resolveProcessingEngine();
