import { z } from "zod";
import type { NoteDetail, NoteSummary, ProcessingStage, RecordingType } from "../types/note";

/**
 * backend/lib/note-view.ts의 PublicNote 응답 형태를 그대로 복사해 독립적으로 검증한다
 * (CLAUDE.md 지침 — mobile이 backend 코드를 import하지 않고, 필요한 형태만 복사해 관리한다).
 * backend 응답 스키마가 바뀌면 이 파일도 함께 갱신해야 한다.
 */
const apiNoteStatusSchema = z.enum([
  "uploaded",
  "queued",
  "validating",
  "transcribing",
  "summarizing",
  "publishing",
  "done",
  "error",
]);

const apiActionItemSchema = z.object({
  task: z.string(),
  owner: z.string().nullable(),
  dueDate: z.string().nullable(),
});

const apiNoteErrorSchema = z
  .object({
    stage: z.string().nullable(),
    code: z.string().nullable(),
    message: z.string().nullable(),
    retryable: z.boolean().nullable(),
  })
  .nullable();

export const apiPublicNoteSchema = z.object({
  id: z.string(),
  status: apiNoteStatusSchema,
  title: z.string().nullable(),
  summary: z.string().nullable(),
  keyPoints: z.array(z.string()),
  actionItems: z.array(apiActionItemSchema),
  contentType: z.string().nullable(),
  notionUrl: z.string().nullable(),
  error: apiNoteErrorSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
});

export const apiNotesListResponseSchema = z.object({
  notes: z.array(apiPublicNoteSchema),
});

export type ApiPublicNote = z.infer<typeof apiPublicNoteSchema>;

/** backend note_status -> mobile ProcessingStage. backend/lib/processing-status.ts NOTE_STATUSES 기준. */
const STATUS_MAP: Record<ApiPublicNote["status"], ProcessingStage> = {
  uploaded: "uploading",
  queued: "uploading",
  validating: "validating",
  transcribing: "transcribing",
  summarizing: "structuring",
  publishing: "publishing",
  done: "done",
  error: "error",
};

const VALID_CONTENT_TYPES: readonly RecordingType[] = ["meeting", "lecture", "other"];

function toRecordingType(value: string | null): RecordingType {
  return value !== null && (VALID_CONTENT_TYPES as readonly string[]).includes(value)
    ? (value as RecordingType)
    : "other";
}

function toTitle(note: ApiPublicNote): string {
  if (note.title) return note.title;
  return note.status === "done" ? "제목 없음" : "제목 정리 중…";
}

/**
 * 알려진 한계: backend의 공개 GET 응답(PublicNote)에는 아직 recordedAt/durationSeconds/
 * 전사문 원문이 없다(backend/lib/note-view.ts 참고). 이번 작업은 backend를 수정하지 않는
 * 범위이므로, recordedAt은 createdAt으로 근사하고 durationSeconds는 0으로, transcript는
 * 빈 문자열로 매핑한다(상세 화면은 빈 문자열을 "아직 전사문이 없어요"로 자연스럽게 표시한다).
 * decisions/wikiExportStatus도 backend가 아직 생성하지 않는 필드라 항상 빈 값/"not_planned"로
 * 둔다. 실제 값이 필요해지면 backend PublicNote에 필드를 추가하는 별도 작업이 필요하다.
 */
export function mapApiNoteToSummary(note: ApiPublicNote): NoteSummary {
  return {
    id: note.id,
    title: toTitle(note),
    recordedAt: note.createdAt,
    contentType: toRecordingType(note.contentType),
    durationSeconds: 0,
    status: STATUS_MAP[note.status],
  };
}

export function mapApiNoteToDetail(note: ApiPublicNote): NoteDetail {
  return {
    ...mapApiNoteToSummary(note),
    summary: note.summary ?? "",
    keyPoints: note.keyPoints,
    decisions: [],
    actionItems: note.actionItems,
    transcript: "",
    notionUrl: note.notionUrl,
    wikiExportStatus: "not_planned",
    error: note.error
      ? {
          code: note.error.code ?? "UNKNOWN",
          message: note.error.message ?? "처리 중 오류가 발생했습니다.",
          retryable: note.error.retryable ?? false,
        }
      : null,
  };
}
