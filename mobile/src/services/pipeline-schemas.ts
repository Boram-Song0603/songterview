import { z } from "zod";
import { apiPublicNoteSchema, type ApiPublicNote } from "./note-mapping";

/**
 * backend/app/api/uploads/presign/route.ts의 실제 응답 형태를 복사해 독립적으로 검증한다
 * (CLAUDE.md 지침 — backend 코드를 import하지 않는다).
 */
export const presignResponseSchema = z.object({
  noteId: z.string(),
  audioPathname: z.string(),
  uploadUrl: z.string(),
  expiresIn: z.number(),
});
export type PresignResponse = z.infer<typeof presignResponseSchema>;

/**
 * backend/app/api/process/route.ts는 두 가지 형태 중 하나를 반환한다
 * (backend/lib/note-view.ts의 `toProcessResult()` 참고).
 * - 이미 처리 완료/실패(done/error)했거나 이미 존재하는 노트면 PublicNote 그대로(status 200)
 * - VercelWorkflowEngine이 방금 처리를 큐에 넣었을 뿐이면 { noteId, status: "running", ... }(202)
 *
 * `status: "running"`은 backend의 note_status enum(uploaded/queued/validating/transcribing/
 * summarizing/publishing/done/error)에 없는 값이라 두 형태를 확실하게 구분할 수 있다.
 */
const processAcceptedSchema = z.object({
  noteId: z.string(),
  status: z.literal("running"),
  workflowRunId: z.string().optional(),
});

export type ProcessResult =
  | { kind: "accepted"; noteId: string; workflowRunId?: string }
  | { kind: "note"; note: ApiPublicNote };

/** 두 응답 형태 중 무엇인지 판별해 통일된 형태로 반환한다. 어느 쪽도 아니면 zod가 예외를 던진다
 * (apiPost의 parse 래퍼가 이를 INVALID_RESPONSE로 변환한다). */
export function parseProcessResponse(json: unknown): ProcessResult {
  const accepted = processAcceptedSchema.safeParse(json);
  if (accepted.success) {
    return { kind: "accepted", noteId: accepted.data.noteId, workflowRunId: accepted.data.workflowRunId };
  }
  const note = apiPublicNoteSchema.parse(json);
  return { kind: "note", note };
}
