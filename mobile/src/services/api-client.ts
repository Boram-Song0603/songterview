import { API_BASE_URL } from "../config/env";
import { getDevAuthState } from "../state/dev-auth-store";
import { ApiClientError } from "./api-client-error";

export type { ApiClientErrorCode } from "./api-client-error";
export { ApiClientError } from "./api-client-error";

/**
 * 공통 API 클라이언트(GET/POST). Device Access Token을 매 요청마다 dev-auth-store에서 새로
 * 읽어 Authorization 헤더에 싣는다.
 *
 * 절대 하지 않는 것: Authorization 헤더나 토큰 값, presigned URL을 console에 출력하는 것. 아래
 * 함수들은 오류 상황에서도 code/status/message만 다루고 헤더·토큰·URL 문자열 자체를 다루지
 * 않는다.
 */
const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Device Access Token이 메모리에 없으면 fetch 자체를 시도하지 않고 즉시 실패한다("토큰이
 * 없으면 요청하지 말 것" 요구사항).
 */
function requireDevToken(): string {
  const { hydrated, token } = getDevAuthState();
  // SecureStore 복원이 끝나기 전에는 Production 요청 자체를 시도하지 않는다 — 복원 전 state는
  // 항상 token: ""이라 AUTH_MISSING과 구분이 안 되므로, hydration 여부를 먼저 확인해 명확한
  // 내부 오류(TOKEN_NOT_READY)로 구분한다.
  if (!hydrated) {
    throw new ApiClientError("TOKEN_NOT_READY", "저장된 인증값을 불러오는 중이에요.", { retryable: true });
  }
  // dev-auth-store가 저장/복원 시점에 이미 공백을 제거하지만, Authorization 헤더를 만드는
  // 경계에서 한 번 더 방어적으로 trim한다 — 헤더 값에 개행/공백이 섞이면 RN의 fetch가
  // reject되면서 진짜 원인과 무관하게 "네트워크 오류"로 보이는 문제가 있었다.
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    throw new ApiClientError("AUTH_MISSING", "개발용 인증값이 설정되지 않았어요.", { retryable: false });
  }
  return trimmedToken;
}

async function parseErrorBody(response: Response): Promise<string | null> {
  try {
    const json = (await response.json()) as { error?: { message?: string } };
    return json?.error?.message ?? null;
  } catch {
    return null;
  }
}

/** GET/POST 공통 처리. `parse`로 응답 JSON을 검증/변환한다(zod 스키마 사용 — note-mapping.ts,
 * pipeline-schemas.ts 참고). 응답 형식이 기대와 다르면 INVALID_RESPONSE로 통일해서 던진다. */
async function apiRequest<T>(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
  parse: (json: unknown) => T,
  externalSignal?: AbortSignal
): Promise<T> {
  const token = requireDevToken();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  // 폴링 훅처럼 화면이 unmount될 때 진행 중인 요청 자체를 취소하고 싶은 호출부를 위한 경로.
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort);
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  let requestBody: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    requestBody = JSON.stringify(init.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: init.method,
      headers,
      body: requestBody,
      signal: controller.signal,
    });
  } catch (err) {
    if (externalSignal?.aborted) {
      // 화면 unmount 등으로 호출부가 의도적으로 취소한 경우 — 오류로 취급하지 않는다.
      throw new ApiClientError("NETWORK", "요청이 취소됐어요.", { retryable: false });
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiClientError("TIMEOUT", "서버 응답이 지연되고 있어요.");
    }
    throw new ApiClientError("NETWORK", "네트워크 연결을 확인해주세요.");
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }

  if (!response.ok) {
    const serverMessage = await parseErrorBody(response);
    if (response.status === 401) {
      throw new ApiClientError("AUTH_INVALID", serverMessage ?? "인증에 실패했어요.", {
        status: 401,
        retryable: false,
      });
    }
    if (response.status === 404) {
      throw new ApiClientError("NOT_FOUND", serverMessage ?? "요청한 항목을 찾을 수 없어요.", {
        status: 404,
        retryable: false,
      });
    }
    if (response.status >= 500) {
      throw new ApiClientError("SERVER", serverMessage ?? "서버에 문제가 발생했어요.", {
        status: response.status,
      });
    }
    throw new ApiClientError("UNKNOWN", serverMessage ?? `요청이 실패했어요. (${response.status})`, {
      status: response.status,
    });
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ApiClientError("INVALID_RESPONSE", "서버 응답을 해석하지 못했어요.");
  }

  try {
    return parse(json);
  } catch {
    throw new ApiClientError("INVALID_RESPONSE", "서버 응답 형식이 올바르지 않아요.");
  }
}

export async function apiGet<T>(path: string, parse: (json: unknown) => T, signal?: AbortSignal): Promise<T> {
  return apiRequest(path, { method: "GET" }, parse, signal);
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  parse: (json: unknown) => T,
  signal?: AbortSignal
): Promise<T> {
  return apiRequest(path, { method: "POST", body }, parse, signal);
}

/** DELETE 전용 — 성공 응답에 body가 없다(204). apiRequest는 성공 시 항상 JSON 파싱을
 * 시도하므로 재사용하지 않고, 인증/타임아웃/오류 매핑만 동일하게 따로 둔다. */
export async function apiDelete(path: string, signal?: AbortSignal): Promise<void> {
  const token = requireDevToken();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onExternalAbort);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: controller.signal,
    });
  } catch (err) {
    if (signal?.aborted) {
      throw new ApiClientError("NETWORK", "요청이 취소됐어요.", { retryable: false });
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiClientError("TIMEOUT", "서버 응답이 지연되고 있어요.");
    }
    throw new ApiClientError("NETWORK", "네트워크 연결을 확인해주세요.");
  } finally {
    clearTimeout(timeoutId);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }

  if (response.ok) return;

  const serverMessage = await parseErrorBody(response);
  if (response.status === 401) {
    throw new ApiClientError("AUTH_INVALID", serverMessage ?? "인증에 실패했어요.", { status: 401, retryable: false });
  }
  if (response.status === 404) {
    throw new ApiClientError("NOT_FOUND", serverMessage ?? "요청한 항목을 찾을 수 없어요.", {
      status: 404,
      retryable: false,
    });
  }
  if (response.status === 409) {
    throw new ApiClientError("CONFLICT", serverMessage ?? "지금은 삭제할 수 없어요.", { status: 409, retryable: false });
  }
  if (response.status >= 500) {
    throw new ApiClientError("SERVER", serverMessage ?? "서버에 문제가 발생했어요.", { status: response.status });
  }
  throw new ApiClientError("UNKNOWN", serverMessage ?? `요청이 실패했어요. (${response.status})`, {
    status: response.status,
  });
}
