import type { Note } from "../db/schema";
import { AppError } from "../lib/errors";
import {
  AudioTooLargeError,
  TranscriptionApiError,
  UnsupportedAudioFileError,
  transcribeAudioBuffer,
} from "../lib/openai";
import { buildTranscriptPathname, extensionFromAudioPathname } from "../lib/pathnames";
import { objectStorage } from "../lib/storage";
import * as notesRepo from "../repositories/notes-repository";

/**
 * R2에서 오디오를 내려받아 OpenAI로 전사하고, 전사문을 다시 R2에 저장한다.
 * fixM4aContainerBrandIfNeeded()(lib/openai.ts)가 삼성 Android 3gp4 m4a 보정을 처리하므로
 * 이 서비스는 결과 필드(originalContainerBrand/containerBrandFixed)를 notes에 기록만 하면 된다.
 */
export async function transcribeNoteAudio(note: Note): Promise<Note> {
  const ext = extensionFromAudioPathname(note.audioPathname);
  if (!ext) {
    throw new AppError({
      code: "AUDIO_INVALID_FORMAT",
      message: `지원하지 않는 오디오 경로입니다: ${note.audioPathname}`,
      stage: "transcribing",
    });
  }

  let audioBytes: Uint8Array;
  try {
    audioBytes = await objectStorage.downloadObject(note.audioPathname);
  } catch (err) {
    throw new AppError({
      code: "AUDIO_NOT_FOUND",
      message: "R2에서 오디오 파일을 내려받지 못했습니다.",
      stage: "transcribing",
      cause: err,
    });
  }

  // OpenAI로 보내기 전 크기를 다시 확인한다 (R2 메타데이터와 실제 다운로드 바이트가 다를 수 있으므로).
  const buffer = Buffer.from(audioBytes);
  const fileName = `original.${ext}`;

  let result;
  try {
    result = await transcribeAudioBuffer(buffer, fileName);
  } catch (err) {
    if (err instanceof AudioTooLargeError) {
      throw new AppError({
        code: "AUDIO_TOO_LARGE",
        message: err.message,
        stage: "transcribing",
        retryable: false,
      });
    }
    if (err instanceof UnsupportedAudioFileError) {
      throw new AppError({
        code: "AUDIO_INVALID_FORMAT",
        message: err.message,
        stage: "transcribing",
        retryable: false,
      });
    }
    if (err instanceof TranscriptionApiError) {
      throw new AppError({
        code: "TRANSCRIPTION_FAILED",
        message: err.message,
        stage: "transcribing",
        cause: err,
      });
    }
    throw new AppError({
      code: "TRANSCRIPTION_FAILED",
      message: "전사 중 알 수 없는 오류가 발생했습니다.",
      stage: "transcribing",
      cause: err,
    });
  }

  const transcriptPathname = buildTranscriptPathname(note.id);
  try {
    await objectStorage.putObject(transcriptPathname, result.text, "text/plain; charset=utf-8");
  } catch (err) {
    throw new AppError({
      code: "R2_UPLOAD_FAILED",
      message: "전사문을 R2에 저장하지 못했습니다.",
      stage: "transcribing",
      cause: err,
    });
  }

  return notesRepo.update(note.id, {
    transcriptPathname,
    audioSizeBytes: result.fileSizeBytes,
    originalContainerBrand: result.originalContainerBrand,
    containerBrandFixed: result.containerBrandFixed,
  });
}
