import type { Note } from "../db/schema";
import { AppError, toAppError } from "../lib/errors";
import * as notesRepo from "../repositories/notes-repository";
import { publishNoteToNotion } from "./publish-notion";
import { structureNoteTranscript } from "./structure-notes";
import { transcribeNoteAudio } from "./transcribe-audio";
import { validateNoteAudio } from "./validate-audio";

/**
 * 노트 하나를 validating -> transcribing -> summarizing -> publishing -> done까지 처리한다.
 * completedStages에 이미 있는 단계는 건너뛴다 (재시도 시 완료된 작업을 반복하지 않기 위함).
 * 각 단계 서비스가 던지는 AppError에는 stage가 이미 설정되어 있으므로 그대로 저장한다.
 */
export async function runProcessMeetingPipeline(noteId: string): Promise<Note> {
  let note = await notesRepo.findById(noteId);
  if (!note) {
    throw new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." });
  }

  const stages = new Set(note.completedStages ?? []);

  try {
    if (!stages.has("validated")) {
      note = await notesRepo.update(noteId, { status: "validating" });
      note = await validateNoteAudio(note);
      note = await notesRepo.appendCompletedStage(noteId, "validated");
    }

    if (!stages.has("transcribed")) {
      note = await notesRepo.update(noteId, { status: "transcribing" });
      note = await transcribeNoteAudio(note);
      note = await notesRepo.appendCompletedStage(noteId, "transcribed");
    }

    if (!stages.has("structured")) {
      note = await notesRepo.update(noteId, { status: "summarizing" });
      note = await structureNoteTranscript(note);
      note = await notesRepo.appendCompletedStage(noteId, "structured");
    }

    if (!stages.has("published")) {
      note = await notesRepo.update(noteId, { status: "publishing" });
      note = await publishNoteToNotion(note);
      note = await notesRepo.appendCompletedStage(noteId, "published");
    }

    return await notesRepo.markDone(noteId);
  } catch (err) {
    const appError = toAppError(err, "INTERNAL_ERROR");
    await notesRepo.markError(noteId, appError);
    throw appError;
  }
}
