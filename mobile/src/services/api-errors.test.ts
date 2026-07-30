import { describe, expect, it } from "vitest";
import { ApiClientError } from "./api-client-error";
import { describeRepositoryError } from "./api-errors";

describe("describeRepositoryError", () => {
  it("AUTH_MISSING -> 재시도 불가, 설정 안내", () => {
    const result = describeRepositoryError(new ApiClientError("AUTH_MISSING", "무시됨"));
    expect(result.showRetry).toBe(false);
    expect(result.kind).toBe("auth-missing");
  });

  it("AUTH_INVALID -> 재시도 불가", () => {
    const result = describeRepositoryError(new ApiClientError("AUTH_INVALID", "무시됨"));
    expect(result.showRetry).toBe(false);
    expect(result.kind).toBe("auth-invalid");
  });

  it("NETWORK와 TIMEOUT은 같은 사용자 문구를 쓴다(둘 다 서버에 도달하지 못한 경우)", () => {
    const network = describeRepositoryError(new ApiClientError("NETWORK", "무시됨"));
    const timeout = describeRepositoryError(new ApiClientError("TIMEOUT", "무시됨"));
    expect(network.description).toBe(timeout.description);
    expect(network.showRetry).toBe(true);
  });

  it("SERVER -> 재시도 가능", () => {
    const result = describeRepositoryError(new ApiClientError("SERVER", "무시됨"));
    expect(result.showRetry).toBe(true);
    expect(result.kind).toBe("server");
  });

  it("INVALID_RESPONSE -> 재시도 불가(같은 요청을 반복해도 응답 형태가 안 바뀜)", () => {
    const result = describeRepositoryError(new ApiClientError("INVALID_RESPONSE", "무시됨"));
    expect(result.showRetry).toBe(false);
  });

  it("NOT_FOUND -> 재시도 불가", () => {
    const result = describeRepositoryError(new ApiClientError("NOT_FOUND", "무시됨"));
    expect(result.showRetry).toBe(false);
    expect(result.kind).toBe("not-found");
  });

  it("CONFLICT -> 재시도 불가(예: 처리 중인 노트 삭제 시도)", () => {
    const result = describeRepositoryError(new ApiClientError("CONFLICT", "무시됨"));
    expect(result.showRetry).toBe(false);
  });

  it("ApiClientError가 아닌 값은 기본 오류로 처리한다", () => {
    const result = describeRepositoryError(new Error("일반 오류"));
    expect(result.kind).toBe("unknown");
  });

  it("응답 원문/토큰 등 서버가 준 임의 문자열을 description에 그대로 노출하지 않는다(고정 문구만 사용)", () => {
    const secret = "Bearer abcdef1234567890";
    const result = describeRepositoryError(new ApiClientError("SERVER", secret));
    expect(result.description).not.toContain(secret);
  });
});
