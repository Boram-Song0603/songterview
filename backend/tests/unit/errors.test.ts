import { describe, expect, it } from "vitest";
import { AppError, toAppError } from "../../lib/errors";

describe("AppError — 오류 매핑", () => {
  it("applies default statusCode/retryable for a known code", () => {
    const err = new AppError({ code: "AUDIO_NOT_FOUND", message: "no audio" });
    expect(err.statusCode).toBe(404);
    expect(err.retryable).toBe(false);
  });

  it("maps retryable error codes correctly", () => {
    expect(new AppError({ code: "TRANSCRIPTION_FAILED", message: "x" }).retryable).toBe(true);
    expect(new AppError({ code: "NOTION_RATE_LIMITED", message: "x" }).retryable).toBe(true);
    expect(new AppError({ code: "DATABASE_ERROR", message: "x" }).retryable).toBe(true);
  });

  it("maps non-retryable error codes correctly", () => {
    expect(new AppError({ code: "AUDIO_TOO_LARGE", message: "x" }).retryable).toBe(false);
    expect(new AppError({ code: "OPENAI_REFUSAL", message: "x" }).retryable).toBe(false);
    expect(new AppError({ code: "AUTH_INVALID", message: "x" }).retryable).toBe(false);
  });

  it("allows explicit overrides of statusCode/retryable", () => {
    const err = new AppError({
      code: "INTERNAL_ERROR",
      message: "x",
      statusCode: 418,
      retryable: true,
    });
    expect(err.statusCode).toBe(418);
    expect(err.retryable).toBe(true);
  });

  it("toClientJSON never exposes cause", () => {
    const sensitiveCause = new Error("db connection string: postgres://user:pass@host/db");
    const err = new AppError({ code: "DATABASE_ERROR", message: "저장 실패", cause: sensitiveCause });
    const json = JSON.stringify(err.toClientJSON());
    expect(json).not.toContain("postgres://");
    expect(err.toClientJSON()).toEqual({
      error: { code: "DATABASE_ERROR", message: "저장 실패", stage: null, retryable: true },
    });
  });

  it("toClientJSON includes stage when set", () => {
    const err = new AppError({ code: "TRANSCRIPTION_FAILED", message: "x", stage: "transcribing" });
    expect(err.toClientJSON().error.stage).toBe("transcribing");
  });
});

describe("toAppError — 알 수 없는 예외 정규화", () => {
  it("returns the same instance if already an AppError", () => {
    const original = new AppError({ code: "NOTE_NOT_FOUND", message: "x" });
    expect(toAppError(original)).toBe(original);
  });

  it("wraps a plain Error with the fallback code", () => {
    const wrapped = toAppError(new Error("boom"), "INTERNAL_ERROR", "publishing");
    expect(wrapped).toBeInstanceOf(AppError);
    expect(wrapped.code).toBe("INTERNAL_ERROR");
    expect(wrapped.stage).toBe("publishing");
    expect(wrapped.message).toBe("boom");
  });

  it("wraps a non-Error thrown value", () => {
    const wrapped = toAppError("some string error");
    expect(wrapped.message).toBe("some string error");
    expect(wrapped.code).toBe("INTERNAL_ERROR");
  });
});
