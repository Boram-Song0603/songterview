import type { ErrorStage } from "./processing-status";

export const ERROR_CODES = [
  "AUTH_INVALID",
  "VALIDATION_FAILED",
  "NOTE_NOT_FOUND",
  "NOTE_ALREADY_PROCESSING",
  "NOTE_NOT_RETRYABLE",
  "NOTE_NOT_DELETABLE",
  "AUDIO_NOT_FOUND",
  "AUDIO_TOO_LARGE",
  "AUDIO_INVALID_FORMAT",
  "TRANSCRIPTION_FAILED",
  "STRUCTURE_FAILED",
  "OPENAI_REFUSAL",
  "NOTION_PERMISSION_DENIED",
  "NOTION_RATE_LIMITED",
  "NOTION_PUBLISH_FAILED",
  "NOTION_ARCHIVE_FAILED",
  "R2_UPLOAD_FAILED",
  "R2_DELETE_FAILED",
  "DATABASE_ERROR",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

const DEFAULT_STATUS_CODE: Record<ErrorCode, number> = {
  AUTH_INVALID: 401,
  VALIDATION_FAILED: 400,
  NOTE_NOT_FOUND: 404,
  NOTE_ALREADY_PROCESSING: 409,
  NOTE_NOT_RETRYABLE: 409,
  NOTE_NOT_DELETABLE: 409,
  AUDIO_NOT_FOUND: 404,
  AUDIO_TOO_LARGE: 413,
  AUDIO_INVALID_FORMAT: 400,
  TRANSCRIPTION_FAILED: 502,
  STRUCTURE_FAILED: 502,
  OPENAI_REFUSAL: 422,
  NOTION_PERMISSION_DENIED: 502,
  NOTION_RATE_LIMITED: 429,
  NOTION_PUBLISH_FAILED: 502,
  NOTION_ARCHIVE_FAILED: 502,
  R2_UPLOAD_FAILED: 502,
  R2_DELETE_FAILED: 502,
  DATABASE_ERROR: 500,
  INTERNAL_ERROR: 500,
};

/** 사용자가 재시도해서 해결될 가능성이 있는 오류인지. AUDIO_INVALID_FORMAT처럼 파일 자체가
 * 문제인 경우나 OPENAI_REFUSAL처럼 내용 문제인 경우는 재시도해도 같은 결과가 나오므로 false. */
const DEFAULT_RETRYABLE: Record<ErrorCode, boolean> = {
  AUTH_INVALID: false,
  VALIDATION_FAILED: false,
  NOTE_NOT_FOUND: false,
  NOTE_ALREADY_PROCESSING: false,
  NOTE_NOT_RETRYABLE: false,
  NOTE_NOT_DELETABLE: false,
  AUDIO_NOT_FOUND: false,
  AUDIO_TOO_LARGE: false,
  AUDIO_INVALID_FORMAT: false,
  TRANSCRIPTION_FAILED: true,
  STRUCTURE_FAILED: true,
  OPENAI_REFUSAL: false,
  NOTION_PERMISSION_DENIED: false,
  NOTION_RATE_LIMITED: true,
  NOTION_PUBLISH_FAILED: true,
  NOTION_ARCHIVE_FAILED: true,
  R2_UPLOAD_FAILED: true,
  R2_DELETE_FAILED: true,
  DATABASE_ERROR: true,
  INTERNAL_ERROR: false,
};

export interface AppErrorOptions {
  code: ErrorCode;
  message: string;
  stage?: ErrorStage;
  statusCode?: number;
  retryable?: boolean;
  /** 서버 로그에만 사용한다. 클라이언트 응답(toClientJSON)에는 절대 포함하지 않는다. */
  cause?: unknown;
}

/**
 * 파이프라인/HTTP 전체에서 공통으로 쓰는 오류 타입. 사용자에게 보여줄 code/message/stage/retryable과
 * 서버 로그 전용 cause를 분리한다.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly stage?: ErrorStage;
  readonly statusCode: number;
  readonly retryable: boolean;
  readonly cause?: unknown;

  constructor(options: AppErrorOptions) {
    super(options.message);
    this.name = "AppError";
    this.code = options.code;
    this.stage = options.stage;
    this.statusCode = options.statusCode ?? DEFAULT_STATUS_CODE[options.code];
    this.retryable = options.retryable ?? DEFAULT_RETRYABLE[options.code];
    this.cause = options.cause;
  }

  /** API 응답으로 내보낼 형태. cause(내부 예외, 스택 등)는 절대 포함하지 않는다. */
  toClientJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        stage: this.stage ?? null,
        retryable: this.retryable,
      },
    };
  }
}

/** 알 수 없는 예외를 AppError로 정규화한다. 이미 AppError면 그대로 반환한다. */
export function toAppError(
  err: unknown,
  fallbackCode: ErrorCode = "INTERNAL_ERROR",
  stage?: ErrorStage
): AppError {
  if (err instanceof AppError) return err;
  return new AppError({
    code: fallbackCode,
    message: err instanceof Error ? err.message : String(err),
    stage,
    cause: err,
  });
}
