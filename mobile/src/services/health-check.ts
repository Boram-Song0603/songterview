import { API_BASE_URL } from "../config/env";

/**
 * GET /api/health 연결 확인. 이 라우트는 backend에서 인증 없이 공개되어 있고, 응답에는
 * 서비스별 configured 여부(boolean)만 있을 뿐 실제 환경변수 값은 없다 — 그래도 일반 사용자
 * 에게는 그 상세를 보여주지 않고 "연결됨/실패"만 표시한다(요구사항 6번).
 */
export type HealthCheckResult = { ok: true } | { ok: false; reason: "network" | "timeout" | "server" | "unknown" };

const HEALTH_CHECK_TIMEOUT_MS = 8_000;

export async function checkBackendHealth(): Promise<HealthCheckResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE_URL}/api/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, reason: response.status >= 500 ? "server" : "unknown" };
    }
    const json = (await response.json().catch(() => null)) as { ok?: boolean } | null;
    return json?.ok === true ? { ok: true } : { ok: false, reason: "unknown" };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, reason: "timeout" };
    }
    return { ok: false, reason: "network" };
  } finally {
    clearTimeout(timeoutId);
  }
}
