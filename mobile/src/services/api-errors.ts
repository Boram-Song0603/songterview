import { ApiClientError } from "./api-client-error";

export type RepositoryErrorKind =
  | "not-ready"
  | "auth-missing"
  | "auth-invalid"
  | "offline"
  | "not-found"
  | "server"
  | "unknown";

export type RepositoryErrorDescription = {
  kind: RepositoryErrorKind;
  title: string;
  description: string;
  /** true면 재시도 버튼을 보여준다(토큰이 아예 없는 경우처럼 재시도로 해결되지 않는 경우 false). */
  showRetry: boolean;
};

/**
 * 화면에서 공통으로 쓰는 오류 -> 사용자 문구 변환. 토큰/Authorization 값/응답 원문은 다루지
 * 않는다 — description은 항상 고정 문구이고 서버가 보낸 임의 문자열을 그대로 노출하지 않는다.
 *
 * 아래 문구는 사용자가 지정한 5가지를 그대로 따른다:
 * 401 / timeout·네트워크 실패 / zod 검증 실패 / 5xx / 토큰 없음.
 */
export function describeRepositoryError(error: unknown): RepositoryErrorDescription {
  if (error instanceof ApiClientError) {
    switch (error.code) {
      case "TOKEN_NOT_READY":
        // 정상적으로는 화면이 hydrated 상태를 먼저 확인하고 나서 조회를 시작하므로 거의 보일
        // 일이 없지만, 방어적으로 재시도 가능한 오류로 취급한다.
        return {
          kind: "not-ready",
          title: "잠시만 기다려주세요",
          description: "저장된 설정을 불러오는 중이에요.",
          showRetry: true,
        };
      case "AUTH_MISSING":
        return {
          kind: "auth-missing",
          title: "인증값 필요",
          description: "설정에서 개발용 인증값을 입력해주세요.",
          showRetry: false,
        };
      case "AUTH_INVALID":
        return {
          kind: "auth-invalid",
          title: "인증 실패",
          description: "앱 인증값이 올바르지 않습니다.",
          showRetry: false,
        };
      case "NETWORK":
      case "TIMEOUT":
        // 실제 네트워크 단절뿐 아니라, 헤더 값 문제 등으로 fetch() 자체가 실패한 경우도 이
        // 코드로 들어온다 — 두 경우 모두 서버에 도달하지 못했다는 점에서 사용자에게는 같은
        // 문구를 보여준다.
        return {
          kind: "offline",
          title: "연결 실패",
          description: "서버에 연결할 수 없습니다.",
          showRetry: true,
        };
      case "NOT_FOUND":
        return {
          kind: "not-found",
          title: "찾을 수 없어요",
          description: "삭제되었거나 잘못된 항목일 수 있어요.",
          showRetry: false,
        };
      case "CONFLICT":
        // 삭제 API가 처리 중인 노트를 409로 거부하는 경우 등. 상태가 바뀔 때까지 재시도해도
        // 소용없으므로 재시도 버튼은 보여주지 않는다.
        return {
          kind: "unknown",
          title: "지금은 처리할 수 없어요",
          description: "처리가 끝난 뒤 다시 시도해주세요.",
          showRetry: false,
        };
      case "SERVER":
        return {
          kind: "server",
          title: "서버 오류",
          description: "서버 처리 중 오류가 발생했습니다.",
          showRetry: true,
        };
      case "INVALID_RESPONSE":
        // zod .parse() 실패(응답 필드 누락/타입 불일치 등). 같은 요청을 반복해도 서버 응답
        // 형태가 바뀌지 않는 한 결과가 같으므로 재시도 버튼은 보여주지 않는다.
        return {
          kind: "unknown",
          title: "응답 형식 오류",
          description: "서버 응답 형식이 예상과 다릅니다.",
          showRetry: false,
        };
      default:
        return {
          kind: "unknown",
          title: "알 수 없는 오류",
          description: "잠시 후 다시 시도해주세요.",
          showRetry: true,
        };
    }
  }
  return {
    kind: "unknown",
    title: "알 수 없는 오류",
    description: "잠시 후 다시 시도해주세요.",
    showRetry: true,
  };
}
