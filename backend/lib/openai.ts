import fs from "node:fs";
import path from "node:path";
import OpenAI, { toFile } from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { DIARIZE_TRANSCRIBE_MODEL, diarizedTranscriptionSchema, type DiarizedSegment } from "./diarization";
import { loadOpenAIEnv } from "./env";

let client: OpenAI | null = null;

function getClient(): OpenAI {
  const env = loadOpenAIEnv();
  if (!client) {
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }
  return client;
}

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/**
 * 확장자별 MIME 타입. openai SDK가 Node의 fs.ReadStream을 스트리밍 multipart로 보낼 때는
 * Content-Type을 추론하지 않고 "application/octet-stream"으로 고정해 보낸다 (openai SDK
 * internal/uploads.ts의 getStreamingFileType() 참고 — StreamingFile/NamedBlob/Response가 아니면
 * 무조건 이 기본값을 반환한다). OpenAI 전사 API가 이 값만으로 형식을 인식하지 못해 파일 자체는
 * 정상인데도 "400 Invalid file format"이 발생할 수 있다. 그래서 toFile()로 감싸서 파일명과
 * MIME 타입을 명시적으로 지정한다.
 */
const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
};
const SUPPORTED_EXTENSIONS = Object.keys(CONTENT_TYPE_BY_EXTENSION);

/** ftyp 박스가 있으면 major_brand(4글자)를, 없으면 null을 반환한다. */
function readFtypMajorBrand(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer.toString("latin1", 4, 8) !== "ftyp") return null;
  return buffer.toString("latin1", 8, 12);
}

/**
 * 일부 Android 음성 녹음 앱은 표준 M4A(AAC-in-MP4) 오디오를 기록하면서도 컨테이너의
 * ftyp major_brand를 "3gp4"/"3gp5" 등 3GPP 계열로 잘못 표기한다. 오디오 데이터 자체는
 * 정상인데도 OpenAI 전사 API는 이 브랜드만 보고 "400 Invalid file format"으로 거부한다.
 * 실제 샘플 파일로 재현·검증했다 — major_brand 4바이트만 "3gp4" -> "M4A "로 바꾸면(오디오
 * 데이터는 전혀 건드리지 않음) 동일 파일이 정상적으로 전사된다.
 *
 * .m4a 파일에만 적용하고, major_brand가 3gp/3g2 계열일 때만 패치한다. 일반 M4A(브랜드가
 * 이미 M4A/isom 등 정상)나 WAV/MP3/기타 형식에는 아무 영향이 없다. 원본 버퍼는 수정하지
 * 않고 항상 새 Buffer 사본을 반환한다.
 */
export function fixM4aContainerBrandIfNeeded(
  buffer: Buffer,
  ext: string
): { buffer: Buffer; fixed: boolean; originalBrand: string | null } {
  const originalBrand = readFtypMajorBrand(buffer);
  const shouldFix =
    ext === ".m4a" &&
    originalBrand !== null &&
    (originalBrand.startsWith("3gp") || originalBrand.startsWith("3g2"));

  if (!shouldFix) {
    return { buffer, fixed: false, originalBrand };
  }

  const patched = Buffer.from(buffer);
  patched.write("M4A ", 8, "latin1");
  return { buffer: patched, fixed: true, originalBrand };
}

/**
 * `gpt-4o-transcribe-diarize` + `response_format: "diarized_json"`으로 실제 화자 구분에
 * 성공했는지를 나타낸다. openai SDK(6.49.0)는 diarized_json 응답을 `TranscriptionDiarized`로
 * 좁혀주는 타입 오버로드가 없어(항상 `Transcription`으로 추론됨) 런타임에 zod로 직접 검증한
 * 결과다 — 모델이 diarize가 아니거나, 응답에 segments가 없거나 비어 있으면 `applied: false`.
 */
export type DiarizationOutcome =
  | { applied: true; duration: number; segments: DiarizedSegment[] }
  | { applied: false; reason: string };

export type TranscribeResult = {
  text: string;
  fileSizeBytes: number;
  model: string;
  containerBrandFixed: boolean;
  originalContainerBrand: string | null;
  diarization: DiarizationOutcome;
};

export class UnsupportedAudioFileError extends Error {}
/** 25MB 한도를 넘는 경우만 구분해서 던진다 (호출자가 AUDIO_TOO_LARGE로 매핑할 수 있도록). */
export class AudioTooLargeError extends UnsupportedAudioFileError {}
export class TranscriptionApiError extends Error {
  constructor(
    message: string,
    public readonly status: number | undefined,
    public readonly code: string | null | undefined
  ) {
    super(message);
    this.name = "TranscriptionApiError";
  }
}

function assertSupportedExtension(fileName: string): string {
  const ext = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    throw new UnsupportedAudioFileError(
      `지원하지 않는 파일 형식입니다 (${ext}). 지원 형식: ${SUPPORTED_EXTENSIONS.join(", ")}`
    );
  }
  return ext;
}

/**
 * 오디오 버퍼를 OpenAI 전사 API로 보낸다. 파일시스템에 의존하지 않으므로 로컬 파일이든
 * R2에서 내려받은 바이트든 동일하게 사용할 수 있다 (Phase 1 파이프라인은 R2 다운로드 바이트를
 * 임시 파일 없이 바로 이 함수에 전달한다).
 */
export async function transcribeAudioBuffer(
  buffer: Buffer,
  fileName: string
): Promise<TranscribeResult> {
  const env = loadOpenAIEnv();
  const ext = assertSupportedExtension(fileName);

  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new AudioTooLargeError(
      `파일 크기(${(buffer.byteLength / 1024 / 1024).toFixed(2)}MB)가 OpenAI 업로드 한도(25MB)를 초과합니다. 분할이 필요합니다.`
    );
  }

  const openai = getClient();

  try {
    const { buffer: patchedBuffer, fixed, originalBrand } = fixM4aContainerBrandIfNeeded(buffer, ext);

    const uploadFile = await toFile(patchedBuffer, fileName, {
      type: CONTENT_TYPE_BY_EXTENSION[ext],
    });

    const isDiarizeModel = env.OPENAI_TRANSCRIBE_MODEL === DIARIZE_TRANSCRIBE_MODEL;
    const requestParams: OpenAI.Audio.Transcriptions.TranscriptionCreateParamsNonStreaming = {
      file: uploadFile,
      model: env.OPENAI_TRANSCRIBE_MODEL,
    };
    if (isDiarizeModel) {
      // "diarized_json"이어야 화자 annotation을 받는다. chunking_strategy는 30초 초과 입력에서
      // gpt-4o-transcribe-diarize 사용 시 필수라 항상 켠다(짧은 오디오에도 무해하다).
      // prompt/timestamp_granularities/include(logprobs)는 diarize 모델에서 지원되지 않는데,
      // 기존 코드도 애초에 이 옵션들을 쓰지 않았으므로 조건부로 뺄 것 자체가 없다.
      requestParams.response_format = "diarized_json";
      requestParams.chunking_strategy = "auto";
    }

    // 전사 API는 이 한 번만 호출한다 — 화자 구분 실패 시에도 whisper-1 등으로 재호출하지 않는다
    // (아래 diarization 판정은 이미 받은 응답을 재해석할 뿐, 추가 API 호출을 하지 않는다).
    const transcription = await openai.audio.transcriptions.create(requestParams);

    let diarization: DiarizationOutcome;
    if (!isDiarizeModel) {
      diarization = { applied: false, reason: "model_not_diarize" };
    } else {
      const parsed = diarizedTranscriptionSchema.safeParse(transcription);
      diarization =
        parsed.success && parsed.data.segments.length > 0
          ? { applied: true, duration: parsed.data.duration, segments: parsed.data.segments }
          : { applied: false, reason: "segments_missing" };
    }

    return {
      text: transcription.text,
      fileSizeBytes: buffer.byteLength,
      model: env.OPENAI_TRANSCRIBE_MODEL,
      containerBrandFixed: fixed,
      originalContainerBrand: originalBrand,
      diarization,
    };
  } catch (err) {
    if (err instanceof OpenAI.APIError) {
      throw new TranscriptionApiError(err.message, err.status, err.code);
    }
    throw err;
  }
}

/** 로컬 파일 경로로 전사한다 (verify-openai.ts 등 CLI 검증 스크립트 전용 진입점). */
export async function transcribeAudioFile(filePath: string): Promise<TranscribeResult> {
  if (!fs.existsSync(filePath)) {
    throw new UnsupportedAudioFileError(`파일을 찾을 수 없습니다: ${filePath}`);
  }
  assertSupportedExtension(filePath);
  const buffer = await fs.promises.readFile(filePath);
  return transcribeAudioBuffer(buffer, path.basename(filePath));
}

// ---- 회의록 구조화 (Version 0.1부터 OpenAI Structured Outputs로 처리, Anthropic 대체) ----

export const actionItemSchema = z.object({
  task: z.string(),
  owner: z.string().nullable(),
  dueDate: z.string().nullable(),
});

export const meetingNotesResultSchema = z.object({
  title: z.string(),
  summary: z.string(),
  keyPoints: z.array(z.string()),
  actionItems: z.array(actionItemSchema),
  contentType: z.enum(["meeting", "lecture", "other"]),
});

export type MeetingNotesResult = z.infer<typeof meetingNotesResultSchema>;

const SUMMARY_PRINCIPLES = `
- 전사문에 없는 내용을 추측하지 않는다.
- 담당자나 기한이 명확하지 않으면 null로 표시한다.
- 단순 감사 내용을 억지로 액션아이템으로 작성하지 않는다.
- 한국어 전사문은 한국어로 정리한다.
- 불필요한 인사말과 반복 발언은 요약에서 제외한다.
- 의사결정, 숫자, 후속 과제를 우선적으로 추출한다.
`.trim();

export class SummarizationApiError extends Error {
  constructor(
    message: string,
    public readonly status: number | undefined,
    public readonly code: string | null | undefined
  ) {
    super(message);
    this.name = "SummarizationApiError";
  }
}

/**
 * OpenAI 텍스트 모델의 Structured Outputs(`responses.parse` + `zodTextFormat`)로 전사문을 구조화한다.
 * JSON Schema가 strict 모드로 강제되므로(모든 필드 필수 + additionalProperties: false), 스키마 자체가
 * Anthropic strict tool-use와 동등한 보장을 제공한다.
 */
export async function structureMeetingNotes(transcript: string): Promise<MeetingNotesResult> {
  const env = loadOpenAIEnv();
  const openai = getClient();

  try {
    const response = await openai.responses.parse({
      model: env.OPENAI_SUMMARY_MODEL,
      instructions: `당신은 회의/강의 전사문을 구조화하는 도우미입니다. 다음 원칙을 따르세요.\n${SUMMARY_PRINCIPLES}`,
      input: transcript,
      text: { format: zodTextFormat(meetingNotesResultSchema, "meeting_notes") },
      // gpt-5 계열 reasoning 모델 전용 파라미터(openai SDK `Shared.Reasoning`, "gpt-5 and
      // o-series models only"). 회의록 구조화는 깊은 추론이 필요한 작업이 아니므로 effort를
      // 낮춰 응답 지연/비용을 줄인다. 지원 값은 SDK 타입(`ReasoningEffort`)으로 확인했다:
      // none/minimal/low/medium/high/xhigh/max.
      reasoning: { effort: "low" },
      // 회의/강의 전사문은 개인정보를 포함할 수 있으므로 OpenAI 쪽에 응답을 저장하지 않는다.
      store: false,
    });

    const refusal = response.output
      .flatMap((item) => (item.type === "message" ? item.content : []))
      .find((part) => part.type === "refusal");
    if (refusal && refusal.type === "refusal") {
      throw new Error(`모델이 응답을 거부했습니다: ${refusal.refusal}`);
    }

    if (!response.output_parsed) {
      throw new Error("모델이 구조화된 응답을 반환하지 않았습니다.");
    }

    return meetingNotesResultSchema.parse(response.output_parsed);
  } catch (err) {
    if (err instanceof OpenAI.APIError) {
      throw new SummarizationApiError(err.message, err.status, err.code);
    }
    throw err;
  }
}
