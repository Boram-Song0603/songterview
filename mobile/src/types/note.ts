/** 녹음 유형 — backend의 contentType과 동일한 값 집합을 쓴다. */
export type RecordingType = "meeting" | "lecture" | "other";

/** 처리 파이프라인 단계 — backend의 note_status/processing stage와 대응한다(목데이터 전용). */
export type ProcessingStage =
  | "uploading"
  | "validating"
  | "transcribing"
  | "structuring"
  | "publishing"
  | "done"
  | "error";

/**
 * Wiki 반영 상태. 이번 단계에서는 실제 Wiki 발행 기능이 없으므로 화면에 표시할 데이터 모델만
 * 준비한다(docs/WIKI_ARCHITECTURE.md). Wiki 실패는 회의록 처리(ProcessingStage) 완료 여부에
 * 영향을 주지 않는다 — 그래서 이 값은 NoteDetail에서 완전히 독립된 필드로 존재한다.
 */
export type WikiExportStatus = "not_planned" | "pending" | "exported" | "failed";

export type ActionItem = {
  task: string;
  owner: string | null;
  dueDate: string | null;
};

export type ProcessingError = {
  code: string;
  message: string;
  retryable: boolean;
};

/** 목록 화면에 필요한 최소 정보. */
export type NoteSummary = {
  id: string;
  title: string;
  recordedAt: string; // ISO 8601
  contentType: RecordingType;
  durationSeconds: number;
  status: ProcessingStage;
};

/** 상세 화면에 필요한 전체 정보. */
export type NoteDetail = NoteSummary & {
  summary: string;
  keyPoints: string[];
  decisions: string[];
  actionItems: ActionItem[];
  transcript: string;
  notionUrl: string | null;
  wikiExportStatus: WikiExportStatus;
  error: ProcessingError | null;
};
