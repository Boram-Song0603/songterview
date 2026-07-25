import { describe, expect, it } from "vitest";
import { ApiClientError } from "./api-client-error";
import { RecordingFlowError, wrapApiError } from "./recording-flow-error";

describe("wrapApiError", () => {
  it("AUTH_MISSING -> '설정에서 개발용 인증값을 입력해주세요.' (요구사항 4번 고정 문구)", () => {
    const err = wrapApiError("process", new ApiClientError("AUTH_MISSING", "무시됨"));
    expect(err.message).toBe("설정에서 개발용 인증값을 입력해주세요.");
    expect(err.retryable).toBe(false);
  });

  it("AUTH_INVALID -> '앱 인증값이 올바르지 않습니다.'", () => {
    const err = wrapApiError("process", new ApiClientError("AUTH_INVALID", "무시됨"));
    expect(err.message).toBe("앱 인증값이 올바르지 않습니다.");
    expect(err.retryable).toBe(false);
  });

  it("NETWORK/TIMEOUT -> '서버에 연결할 수 없습니다.'", () => {
    const network = wrapApiError("upload", new ApiClientError("NETWORK", "무시됨"));
    const timeout = wrapApiError("upload", new ApiClientError("TIMEOUT", "무시됨"));
    expect(network.message).toBe("서버에 연결할 수 없습니다.");
    expect(timeout.message).toBe("서버에 연결할 수 없습니다.");
    expect(network.retryable).toBe(true);
  });

  it("SERVER -> '서버 처리 중 오류가 발생했습니다.'", () => {
    const err = wrapApiError("process", new ApiClientError("SERVER", "무시됨"));
    expect(err.message).toBe("서버 처리 중 오류가 발생했습니다.");
    expect(err.retryable).toBe(true);
  });

  it("stage가 결과 RecordingFlowError에 그대로 보존된다", () => {
    const err = wrapApiError("presign", new ApiClientError("NETWORK", "무시됨"));
    expect(err.stage).toBe("presign");
  });

  it("ApiClientError가 아닌 값은 단계별 기본 문구로 대체한다", () => {
    const err = wrapApiError("upload", new Error("무언가 잘못됨"));
    expect(err.message).toBe("오디오 업로드에 실패했어요.");
  });

  it("RecordingFlowError 인스턴스임을 보장한다", () => {
    const err = wrapApiError("process", new ApiClientError("SERVER", "무시됨"));
    expect(err).toBeInstanceOf(RecordingFlowError);
  });
});
