/**
 * 노트 상태와 처리 단계를 한 곳에서 관리한다. DB 스키마(pgEnum), API 응답, 파이프라인 서비스가
 * 모두 이 타입을 참조해야 문자열이 여러 곳에 흩어지지 않는다.
 */

/** notes.status — 노트의 전체 수명주기. */
export const NOTE_STATUSES = [
  "uploaded",
  "queued",
  "validating",
  "transcribing",
  "summarizing",
  "publishing",
  "done",
  "error",
] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

/** 처리 중(재시도 시 새로 시작하면 안 되는) 상태. */
export const IN_PROGRESS_STATUSES: readonly NoteStatus[] = [
  "queued",
  "validating",
  "transcribing",
  "summarizing",
  "publishing",
];

/** notes.completed_stages — 성공적으로 끝난 단계 기록. 재시도 시 이 목록에 있으면 반복하지 않는다. */
export const PROCESSING_STAGES = ["validated", "transcribed", "structured", "published"] as const;
export type ProcessingStage = (typeof PROCESSING_STAGES)[number];

/** notes.error_stage — 오류가 발생한 시점의 status. 종료 상태(uploaded/queued/done/error)는 제외한다. */
export const ERROR_STAGES = ["validating", "transcribing", "summarizing", "publishing"] as const;
export type ErrorStage = (typeof ERROR_STAGES)[number];

/** 처리 단계 -> 단계 완료 후 다음 status로 넘어갈 때 사용하는 매핑. */
export const STAGE_TO_NEXT_STATUS: Record<ProcessingStage, NoteStatus> = {
  validated: "transcribing",
  transcribed: "summarizing",
  structured: "publishing",
  published: "done",
};

/** ErrorStage -> 재시도 시 다시 시작해야 할 ProcessingStage 이전 단계. */
export const ERROR_STAGE_TO_RESUME_STAGE: Record<ErrorStage, ProcessingStage | "start"> = {
  validating: "start",
  transcribing: "validated",
  summarizing: "transcribed",
  publishing: "structured",
};
