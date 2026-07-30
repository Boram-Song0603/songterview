import type { Note } from "../db/schema";
import {
  buildDiarizedSegmentsJson,
  buildFallbackDiarizedJson,
  buildReadableTranscript,
  type DiarizedJsonV1,
} from "../lib/diarization";
import { AppError } from "../lib/errors";
import {
  AudioTooLargeError,
  TranscriptionApiError,
  UnsupportedAudioFileError,
  transcribeAudioBuffer,
  type TranscribeResult,
} from "../lib/openai";
import { buildDiarizedJsonPathname, buildTranscriptPathname, extensionFromAudioPathname } from "../lib/pathnames";
import { objectStorage } from "../lib/storage";
import * as notesRepo from "../repositories/notes-repository";

/** 화자 구분 성공 시 사람이 읽는 전사문(발화자 라벨 포함), 실패/미적용 시 기존과 동일한
 * 원문 텍스트. 순수 문자열 처리만 쓰고 추가 API 호출은 하지 않는다. */
function buildFullTranscriptText(result: TranscribeResult): string {
  if (result.diarization.applied) {
    return buildReadableTranscript(result.diarization.segments);
  }
  return result.text;
}

/** diarized.json에 저장할 정규화된 구조. OpenAI 응답 객체 전체가 아니라 필요한 값만 담는다. */
function buildDiarizedJsonPayload(result: TranscribeResult): DiarizedJsonV1 {
  if (result.diarization.applied) {
    return buildDiarizedSegmentsJson({
      model: result.model,
      duration: result.diarization.duration,
      text: result.text,
      segments: result.diarization.segments,
    });
  }
  return buildFallbackDiarizedJson({ model: result.model, text: result.text, reason: result.diarization.reason });
}

/**
 * R2에서 오디오를 내려받아 OpenAI로 전사하고, 전사문을 다시 R2에 저장한다.
 * fixM4aContainerBrandIfNeeded()(lib/openai.ts)가 삼성 Android 3gp4 m4a 보정을 처리하므로
 * 이 서비스는 결과 필드(originalContainerBrand/containerBrandFixed)를 notes에 기록만 하면 된다.
 *
 * OPENAI_TRANSCRIBE_MODEL이 gpt-4o-transcribe-diarize면 화자 구분된 사람이 읽는 전사문을
 * full.txt(기존 경로, 기존 컬럼 그대로)에 저장하고, 구조화 원본은 diarized.json(noteId로부터
 * 결정적으로 계산되는 새 경로, 별도 DB 컬럼 없음)에 추가로 저장한다. 다른 모델이거나 응답에
 * segments가 없으면 기존과 완전히 동일하게 원문 텍스트만 저장한다.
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

  // 빈 문자열/공백뿐인 결과는 전사 실패로 취급한다 — 빈 full.txt를 저장하거나 완료 처리하지
  // 않는다. 다른 모델로 재시도하거나 OpenAI를 추가 호출하지 않고 여기서 바로 실패시킨다
  // (재시도는 기존과 동일하게 워크플로/파이프라인의 재시도 로직에 맡긴다). 메시지에 실제
  // 전사 내용이나 OpenAI 응답 원문을 포함하지 않는다.
  if (!result.text.trim()) {
    // 같은 음성을 다시 보내도 결과가 똑같이 비어 있을 가능성이 높다(무음/OpenAI가 텍스트를 못
    // 만든 경우) — retryable:false로 워크플로가 같은 OpenAI 요청을 최대 3번까지 반복하지
    // 않게 한다. 다른 오류(TranscriptionApiError 등 일시적 API/네트워크 오류)의 재시도 정책은
    // 그대로 둔다(바로 위 catch 블록들은 건드리지 않음).
    throw new AppError({
      code: "TRANSCRIPTION_FAILED",
      message: "전사 결과가 비어 있습니다.",
      stage: "transcribing",
      retryable: false,
    });
  }

  const transcriptPathname = buildTranscriptPathname(note.id);
  const diarizedJsonPathname = buildDiarizedJsonPathname(note.id);
  try {
    await objectStorage.putObject(transcriptPathname, buildFullTranscriptText(result), "text/plain; charset=utf-8");
    await objectStorage.putObject(
      diarizedJsonPathname,
      JSON.stringify(buildDiarizedJsonPayload(result)),
      "application/json; charset=utf-8"
    );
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
