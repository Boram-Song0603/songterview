import type { Note } from "../db/schema";

/**
 * API 응답으로 내보낼 노트 형태. OpenAI 원문 응답, DB 연결 정보, R2/Notion 자격증명 등은
 * Note 타입에 애초에 없으므로 여기서 필드를 명시적으로 골라 반환하는 것만으로 노출을 막는다.
 */
export type PublicNote = {
  id: string;
  status: Note["status"];
  title: string | null;
  summary: string | null;
  keyPoints: string[];
  actionItems: { task: string; owner: string | null; dueDate: string | null }[];
  contentType: string | null;
  durationSeconds: number | null;
  notionUrl: string | null;
  error: {
    stage: string | null;
    code: string | null;
    message: string | null;
    retryable: boolean | null;
  } | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

export function toPublicNote(note: Note): PublicNote {
  return {
    id: note.id,
    status: note.status,
    title: note.title,
    summary: note.summary,
    keyPoints: note.keyPoints ?? [],
    actionItems: note.actionItems ?? [],
    contentType: note.contentType,
    durationSeconds: note.durationSeconds,
    notionUrl: note.notionUrl,
    error:
      note.status === "error"
        ? {
            stage: note.errorStage,
            code: note.errorCode,
            message: note.errorMessage,
            retryable: note.retryable,
          }
        : null,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    completedAt: note.completedAt ? note.completedAt.toISOString() : null,
  };
}

/** processingEngine.start()/retry() 호출 직후, 처리가 아직 끝나지 않았을 때 반환하는 응답 형태. */
export type ProcessAcceptedResponse = {
  noteId: string;
  status: "running";
  workflowRunId?: string;
};

/**
 * `POST /api/process`, `POST /api/notes/:id/retry`가 엔진 호출 직후 공통으로 쓰는 응답 규칙.
 * LocalDirectProcessingEngine은 엔진 호출 자체가 파이프라인 완료까지 기다리므로 이 시점에는
 * 항상 상태가 종료(done/error)돼 있어 200 + 전체 노트가 반환된다. VercelWorkflowEngine은
 * 워크플로를 큐에 넣기만 하고 바로 반환하므로 상태가 아직 진행 중이며, 이 경우 202로 즉시
 * 응답하고 클라이언트는 GET /api/notes/:id로 폴링해야 한다.
 */
export function toProcessResult(
  note: Note,
  runId: string | null
): { body: PublicNote | ProcessAcceptedResponse; status: number } {
  if (note.status === "done" || note.status === "error") {
    return { body: toPublicNote(note), status: 200 };
  }
  return {
    body: { noteId: note.id, status: "running", workflowRunId: runId ?? undefined },
    status: 202,
  };
}
