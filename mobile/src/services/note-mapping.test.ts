import { describe, expect, it } from "vitest";
import { apiPublicNoteSchema, mapApiNoteToDetail, mapApiNoteToSummary } from "./note-mapping";

function fixturePublicNote(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    status: "done",
    title: "3분기 로드맵 점검 회의",
    summary: "요약 내용",
    keyPoints: ["포인트1"],
    actionItems: [{ task: "할 일", owner: null, dueDate: null }],
    contentType: "meeting",
    durationSeconds: 125,
    notionUrl: "https://notion.so/abc",
    error: null,
    createdAt: "2026-07-25T01:00:00.000Z",
    updatedAt: "2026-07-25T01:05:00.000Z",
    completedAt: "2026-07-25T01:05:00.000Z",
    ...overrides,
  };
}

describe("backend note_status -> mobile ProcessingStage 매핑", () => {
  const cases: [string, string][] = [
    ["uploaded", "uploading"],
    ["queued", "uploading"],
    ["validating", "validating"],
    ["transcribing", "transcribing"],
    ["summarizing", "structuring"],
    ["publishing", "publishing"],
    ["done", "done"],
    ["error", "error"],
  ];

  for (const [backendStatus, mobileStage] of cases) {
    it(`${backendStatus} -> ${mobileStage}`, () => {
      const note = apiPublicNoteSchema.parse(fixturePublicNote({ status: backendStatus }));
      expect(mapApiNoteToSummary(note).status).toBe(mobileStage);
    });
  }
});

describe("mapApiNoteToSummary", () => {
  it("정상 응답을 NoteSummary로 매핑한다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote());
    const summary = mapApiNoteToSummary(note);
    expect(summary.id).toBe(note.id);
    expect(summary.title).toBe("3분기 로드맵 점검 회의");
    expect(summary.contentType).toBe("meeting");
  });

  it("title이 null이고 아직 처리 중이면 '제목 정리 중…'으로 채운다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ title: null, status: "transcribing" }));
    expect(mapApiNoteToSummary(note).title).toBe("제목 정리 중…");
  });

  it("title이 null인데 done이면 '제목 없음'으로 채운다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ title: null, status: "done" }));
    expect(mapApiNoteToSummary(note).title).toBe("제목 없음");
  });

  it("contentType이 유효하지 않은 값이면 'other'로 안전하게 대체한다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ contentType: "unexpected-value" }));
    expect(mapApiNoteToSummary(note).contentType).toBe("other");
  });

  it("contentType이 null이면 'other'로 대체한다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ contentType: null }));
    expect(mapApiNoteToSummary(note).contentType).toBe("other");
  });

  it("알려진 한계: recordedAt은 createdAt으로 근사한다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ createdAt: "2026-07-25T01:00:00.000Z" }));
    const summary = mapApiNoteToSummary(note);
    expect(summary.recordedAt).toBe("2026-07-25T01:00:00.000Z");
  });

  it("durationSeconds를 API 응답값 그대로 전달한다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ durationSeconds: 342 }));
    expect(mapApiNoteToSummary(note).durationSeconds).toBe(342);
  });

  it("durationSeconds가 null이면 0으로 대체한다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ durationSeconds: null }));
    expect(mapApiNoteToSummary(note).durationSeconds).toBe(0);
  });
});

describe("mapApiNoteToDetail", () => {
  it("keyPoints/actionItems를 그대로 전달한다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote());
    const detail = mapApiNoteToDetail(note);
    expect(detail.keyPoints).toEqual(["포인트1"]);
    expect(detail.actionItems).toEqual([{ task: "할 일", owner: null, dueDate: null }]);
  });

  it("알려진 한계: decisions는 항상 빈 배열, transcript는 항상 빈 문자열, wikiExportStatus는 not_planned", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote());
    const detail = mapApiNoteToDetail(note);
    expect(detail.decisions).toEqual([]);
    expect(detail.transcript).toBe("");
    expect(detail.wikiExportStatus).toBe("not_planned");
  });

  it("summary가 null이면 빈 문자열로 채운다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ summary: null }));
    expect(mapApiNoteToDetail(note).summary).toBe("");
  });

  it("error가 있으면 code/message/retryable을 안전한 기본값과 함께 매핑한다", () => {
    const note = apiPublicNoteSchema.parse(
      fixturePublicNote({
        status: "error",
        error: { stage: "transcribing", code: "TRANSCRIPTION_FAILED", message: "실패했어요", retryable: true },
      })
    );
    const detail = mapApiNoteToDetail(note);
    expect(detail.error).toEqual({ code: "TRANSCRIPTION_FAILED", message: "실패했어요", retryable: true });
  });

  it("error.code/message가 null이면 안전한 기본 문구로 채운다", () => {
    const note = apiPublicNoteSchema.parse(
      fixturePublicNote({
        status: "error",
        error: { stage: "transcribing", code: null, message: null, retryable: null },
      })
    );
    const detail = mapApiNoteToDetail(note);
    expect(detail.error).toEqual({ code: "UNKNOWN", message: "처리 중 오류가 발생했습니다.", retryable: false });
  });

  it("error가 없으면 null이다", () => {
    const note = apiPublicNoteSchema.parse(fixturePublicNote({ error: null }));
    expect(mapApiNoteToDetail(note).error).toBeNull();
  });
});
