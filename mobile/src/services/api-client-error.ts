/**
 * ApiClientError를 api-client.ts에서 분리한 이유: api-client.ts는 dev-auth-store.ts(→
 * expo-secure-store)를 import하기 때문에 순수 Node 테스트 환경(vitest)에서 그대로 로드하면
 * 네이티브 모듈 바인딩이 없어 실패한다. 이 오류 타입 자체는 RN/expo에 전혀 의존하지 않으므로
 * 별도 파일로 두면 api-errors.ts/recording-flow-error.ts와 그 테스트가 이 의존성 없이 동작한다.
 */
export type ApiClientErrorCode =
  | "TOKEN_NOT_READY"
  | "AUTH_MISSING"
  | "AUTH_INVALID"
  | "NOT_FOUND"
  | "CONFLICT"
  | "NETWORK"
  | "TIMEOUT"
  | "SERVER"
  | "INVALID_RESPONSE"
  | "UNKNOWN";

export class ApiClientError extends Error {
  readonly code: ApiClientErrorCode;
  readonly status?: number;
  readonly retryable: boolean;

  constructor(code: ApiClientErrorCode, message: string, options?: { status?: number; retryable?: boolean }) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = options?.status;
    this.retryable = options?.retryable ?? true;
  }
}
