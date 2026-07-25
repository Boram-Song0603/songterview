import { ApiClientError } from "./api-client-error";

/** 실제 녹음→업로드→처리 흐름에서 실패할 수 있는 단계. */
export type RecordingFlowStage =
  | "permission"
  | "recording"
  | "file"
  | "presign"
  | "upload"
  | "process"
  | "polling";

/**
 * 녹음/업로드/처리 파이프라인 전용 오류. 화면에 그대로 보여줄 확정 문구(`message`)를 들고
 * 있어 화면에서 추가 매핑 없이 바로 표시할 수 있다. 비밀값이나 서버 응답 원문은 담지 않는다.
 */
export class RecordingFlowError extends Error {
  readonly stage: RecordingFlowStage;
  readonly retryable: boolean;

  constructor(stage: RecordingFlowStage, message: string, retryable = true) {
    super(message);
    this.name = "RecordingFlowError";
    this.stage = stage;
    this.retryable = retryable;
  }
}

/** ApiClientError(인증/네트워크/서버 등 공통 원인)를 특정 단계의 RecordingFlowError로 감싼다. */
export function wrapApiError(stage: RecordingFlowStage, err: unknown): RecordingFlowError {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case "TOKEN_NOT_READY":
        return new RecordingFlowError(stage, "설정을 불러오는 중이에요. 잠시 후 다시 시도해주세요.", true);
      case "AUTH_MISSING":
        return new RecordingFlowError(stage, "설정에서 개발용 인증값을 입력해주세요.", false);
      case "AUTH_INVALID":
        return new RecordingFlowError(stage, "앱 인증값이 올바르지 않습니다.", false);
      case "NETWORK":
      case "TIMEOUT":
        return new RecordingFlowError(stage, "서버에 연결할 수 없습니다.", true);
      case "SERVER":
        return new RecordingFlowError(stage, "서버 처리 중 오류가 발생했습니다.", true);
      case "INVALID_RESPONSE":
        return new RecordingFlowError(stage, "서버 응답 형식이 예상과 다릅니다.", false);
      case "NOT_FOUND":
        return new RecordingFlowError(stage, "요청한 항목을 찾을 수 없어요.", false);
      default:
        return new RecordingFlowError(stage, stageDefaultMessage(stage), true);
    }
  }
  return new RecordingFlowError(stage, stageDefaultMessage(stage), true);
}

function stageDefaultMessage(stage: RecordingFlowStage): string {
  switch (stage) {
    case "permission":
      return "마이크 권한이 필요해요.";
    case "recording":
      return "녹음을 시작하지 못했어요.";
    case "file":
      return "녹음 파일을 찾을 수 없어요.";
    case "presign":
      return "업로드 준비에 실패했어요.";
    case "upload":
      return "오디오 업로드에 실패했어요.";
    case "process":
      return "처리를 시작하지 못했어요.";
    case "polling":
      return "처리 상태를 확인하지 못했어요.";
    default:
      return "알 수 없는 오류가 발생했어요.";
  }
}
