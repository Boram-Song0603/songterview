import type { Note } from "../db/schema";
import { AppError } from "../lib/errors";
import { objectStorage } from "../lib/storage";
import * as notesRepo from "../repositories/notes-repository";

/** R2에 오디오 객체가 실제로 존재하는지 HeadObject로 확인하고 실제 크기를 기록한다. */
export async function validateNoteAudio(note: Note): Promise<Note> {
  const metadata = await objectStorage.getObjectMetadata(note.audioPathname);
  if (!metadata) {
    throw new AppError({
      code: "AUDIO_NOT_FOUND",
      message: `R2에서 오디오 파일을 찾을 수 없습니다: ${note.audioPathname}`,
      stage: "validating",
    });
  }
  return notesRepo.update(note.id, {
    audioSizeBytes: metadata.contentLength ?? note.audioSizeBytes,
  });
}
