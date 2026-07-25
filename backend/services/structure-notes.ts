import type { Note } from "../db/schema";
import { AppError } from "../lib/errors";
import { SummarizationApiError, structureMeetingNotes } from "../lib/openai";
import { objectStorage } from "../lib/storage";
import * as notesRepo from "../repositories/notes-repository";

/**
 * R2에 저장된 전사문을 읽어 OpenAI Structured Outputs로 구조화하고 결과를 notes에 저장한다.
 * structureMeetingNotes()(lib/openai.ts)가 store:false, refusal 감지, Zod 재검증을 이미 처리한다.
 */
export async function structureNoteTranscript(note: Note): Promise<Note> {
  if (!note.transcriptPathname) {
    throw new AppError({
      code: "STRUCTURE_FAILED",
      message: "전사문 경로가 없습니다. transcribing 단계가 완료되지 않았습니다.",
      stage: "summarizing",
    });
  }

  let transcriptBytes: Uint8Array;
  try {
    transcriptBytes = await objectStorage.downloadObject(note.transcriptPathname);
  } catch (err) {
    throw new AppError({
      code: "STRUCTURE_FAILED",
      message: "R2에서 전사문을 내려받지 못했습니다.",
      stage: "summarizing",
      cause: err,
    });
  }
  const transcript = Buffer.from(transcriptBytes).toString("utf-8");

  try {
    const result = await structureMeetingNotes(transcript);
    return notesRepo.update(note.id, {
      title: result.title,
      summary: result.summary,
      keyPoints: result.keyPoints,
      actionItems: result.actionItems,
      contentType: result.contentType,
    });
  } catch (err) {
    if (err instanceof SummarizationApiError) {
      throw new AppError({
        code: "STRUCTURE_FAILED",
        message: err.message,
        stage: "summarizing",
        cause: err,
      });
    }
    if (err instanceof Error && err.message.includes("거부")) {
      throw new AppError({
        code: "OPENAI_REFUSAL",
        message: err.message,
        stage: "summarizing",
        retryable: false,
        cause: err,
      });
    }
    throw new AppError({
      code: "STRUCTURE_FAILED",
      message: "구조화 중 알 수 없는 오류가 발생했습니다.",
      stage: "summarizing",
      cause: err,
    });
  }
}
