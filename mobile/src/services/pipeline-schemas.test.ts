import { describe, expect, it } from "vitest";
import { parseProcessResponse } from "./pipeline-schemas";

/** backend/lib/note-view.ts의 PublicNote 형태를 흉내 낸 최소 픽스처. */
function fixturePublicNote(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    status: "done",
    title: "제목",
    summary: "요약",
    keyPoints: [],
    actionItems: [],
    contentType: "meeting",
    durationSeconds: 60,
    notionUrl: null,
    error: null,
    createdAt: "2026-07-25T00:00:00.000Z",
    updatedAt: "2026-07-25T00:00:00.000Z",
    completedAt: "2026-07-25T00:00:01.000Z",
    ...overrides,
  };
}

describe("parseProcessResponse", () => {
  it("status:'running' 형태는 accepted로 판별한다(202 응답)", () => {
    const result = parseProcessResponse({
      noteId: "11111111-1111-4111-8111-111111111111",
      status: "running",
      workflowRunId: "wrun_abc",
    });
    expect(result.kind).toBe("accepted");
    if (result.kind === "accepted") {
      expect(result.noteId).toBe("11111111-1111-4111-8111-111111111111");
      expect(result.workflowRunId).toBe("wrun_abc");
    }
  });

  it("workflowRunId가 없어도 accepted로 판별한다(선택 필드)", () => {
    const result = parseProcessResponse({ noteId: "id-1", status: "running" });
    expect(result.kind).toBe("accepted");
  });

  it("PublicNote 형태(status: done)는 note로 판별한다(200 응답)", () => {
    const result = parseProcessResponse(fixturePublicNote({ status: "done" }));
    expect(result.kind).toBe("note");
    if (result.kind === "note") {
      expect(result.note.status).toBe("done");
    }
  });

  it("PublicNote 형태(status: error)도 note로 판별한다", () => {
    const result = parseProcessResponse(
      fixturePublicNote({
        status: "error",
        error: { stage: "transcribing", code: "TRANSCRIPTION_FAILED", message: "실패", retryable: true },
      })
    );
    expect(result.kind).toBe("note");
  });

  it("PublicNote 형태(status: transcribing, 진행 중)도 note로 판별한다", () => {
    const result = parseProcessResponse(fixturePublicNote({ status: "transcribing", title: null, summary: null }));
    expect(result.kind).toBe("note");
  });

  it("어느 형태도 아니면 예외를 던진다(apiPost의 parse 래퍼가 INVALID_RESPONSE로 변환)", () => {
    expect(() => parseProcessResponse({ foo: "bar" })).toThrow();
  });
});
