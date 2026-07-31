import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "./api-client-error";
import type { ApiPublicNote } from "./note-mapping";
import { createPollEngine } from "./poll-engine";
import { POLL_INTERVAL_MS } from "./poll-policy";

function makeNote(status: ApiPublicNote["status"], overrides: Partial<ApiPublicNote> = {}): ApiPublicNote {
  return {
    id: "note-1",
    status,
    title: "회의 제목",
    summary: null,
    keyPoints: [],
    actionItems: [],
    contentType: "meeting",
    durationSeconds: 120,
    notionUrl: null,
    error:
      status === "error"
        ? { stage: "transcribing", code: "TRANSCRIPTION_FAILED", message: "전사에 실패했습니다.", retryable: true }
        : null,
    createdAt: "2026-07-31T00:00:00.000Z",
    updatedAt: "2026-07-31T00:00:00.000Z",
    completedAt: status === "done" ? "2026-07-31T00:05:00.000Z" : null,
    ...overrides,
  };
}

const networkError = () => new ApiClientError("NETWORK", "네트워크 연결을 확인해주세요.");

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("1. 서버가 status:error를 반환하는 경우", () => {
  it("실제 note-error로 처리한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockResolvedValue(
      makeNote("error", {
        error: { stage: "publishing", code: "NOTION_PUBLISH_FAILED", message: "Notion 게시에 실패했습니다.", retryable: true },
      })
    );
    const engine = createPollEngine({ fetchNote, onState });

    engine.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(onState).toHaveBeenCalledWith({
      kind: "note-error",
      note: expect.objectContaining({
        status: "error",
        error: { code: "NOTION_PUBLISH_FAILED", message: "Notion 게시에 실패했습니다.", retryable: true },
      }),
    });
  });
});

describe("2. GET 요청이 한 번만 실패하는 경우", () => {
  it("최종 오류로 처리하지 않고 폴링을 계속한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockRejectedValueOnce(networkError()).mockResolvedValueOnce(makeNote("transcribing"));
    const engine = createPollEngine({ fetchNote, onState });

    engine.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(onState).not.toHaveBeenCalled(); // 1회 실패로는 화면 표시를 바꾸지 않는다

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(fetchNote).toHaveBeenCalledTimes(2);
    expect(onState).toHaveBeenCalledWith({
      kind: "polling",
      note: expect.objectContaining({ status: "transcribing" }),
    });
  });
});

describe("3. GET 요청이 5회 이상 연속 실패하는 경우(연결 오류 종류)", () => {
  it("note-error로 바꾸지 않고 connection-error로 표시하며, 재시도를 계속한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockRejectedValue(new ApiClientError("TIMEOUT", "서버 응답이 지연되고 있어요."));
    const engine = createPollEngine({ fetchNote, onState });

    engine.start();
    await vi.advanceTimersByTimeAsync(0); // 1차 실패
    await vi.advanceTimersByTimeAsync(2000); // 2차
    await vi.advanceTimersByTimeAsync(2000); // 3차
    await vi.advanceTimersByTimeAsync(5000); // 4차
    await vi.advanceTimersByTimeAsync(5000); // 5차 — 여기서 connection-error로 전환

    expect(fetchNote).toHaveBeenCalledTimes(5);
    expect(onState).toHaveBeenCalledTimes(1);
    expect(onState).toHaveBeenLastCalledWith({ kind: "connection-error", note: null });
    expect(onState.mock.calls.some(([state]) => state.kind === "note-error" || state.kind === "failed")).toBe(false);

    // 재시도가 계속된다(멈추지 않는다) — 10초 backoff 후 6번째 시도가 일어난다.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchNote).toHaveBeenCalledTimes(6);
  });
});

describe("4. 실패 후 GET 요청이 성공하는 경우", () => {
  it("실패 카운터를 초기화하고 서버 status에 맞는 상태로 복귀한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi
      .fn()
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce(makeNote("summarizing"));
    const engine = createPollEngine({ fetchNote, onState });

    engine.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000); // 5번째 실패 → connection-error
    expect(onState).toHaveBeenLastCalledWith({ kind: "connection-error", note: null });

    await vi.advanceTimersByTimeAsync(10_000); // 6번째 시도 — 성공
    expect(fetchNote).toHaveBeenCalledTimes(6);
    // mapApiNoteToDetail이 backend status("summarizing")를 mobile ProcessingStage("structuring")로
    // 매핑한다(note-mapping.ts의 STATUS_MAP) — NoteDetail.status는 매핑된 값이다.
    expect(onState).toHaveBeenLastCalledWith({
      kind: "polling",
      note: expect.objectContaining({ status: "structuring" }),
    });

    // 카운터가 0으로 초기화됐다면, 이후 실패 1번만으로는 다시 connection-error가 되지 않아야 한다.
    fetchNote.mockRejectedValue(networkError());
    onState.mockClear();
    await vi.advanceTimersByTimeAsync(2000);
    expect(onState).not.toHaveBeenCalled();
  });
});

describe("5. background 상태", () => {
  it("새 polling 요청을 시작하지 않고, 실패로도 집계하지 않는다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn();
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: false });

    engine.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchNote).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    expect(fetchNote).not.toHaveBeenCalled();
    expect(onState).not.toHaveBeenCalled();
  });
});

describe("6. background → active 전환", () => {
  it("즉시 GET을 재조회한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockResolvedValue(makeNote("transcribing"));
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: false });

    engine.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchNote).not.toHaveBeenCalled();

    engine.notifyActive();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchNote).toHaveBeenCalledTimes(1);
    expect(onState).toHaveBeenCalledWith({
      kind: "polling",
      note: expect.objectContaining({ status: "transcribing" }),
    });
  });
});

describe("7. active 복귀 직후 첫 요청이 실패하는 경우", () => {
  it("실제 오류 화면으로 확정하지 않고 backoff 후 재시도한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockRejectedValueOnce(networkError()).mockResolvedValueOnce(makeNote("transcribing"));
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: false });

    engine.start();
    engine.notifyActive();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchNote).toHaveBeenCalledTimes(1);
    expect(onState).not.toHaveBeenCalled(); // 1회 실패로 오류 화면을 확정하지 않는다

    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchNote).toHaveBeenCalledTimes(2);
    expect(onState).toHaveBeenCalledWith({
      kind: "polling",
      note: expect.objectContaining({ status: "transcribing" }),
    });
  });
});

describe("8. active 복귀 후 서버 status:done", () => {
  it("완료 처리한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockResolvedValue(makeNote("done"));
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: false });

    engine.start();
    engine.notifyActive();
    await vi.advanceTimersByTimeAsync(0);

    expect(onState).toHaveBeenCalledWith({ kind: "done", note: expect.objectContaining({ status: "done" }) });
  });
});

describe("9. active 복귀 후 서버 status:processing(예: transcribing)", () => {
  it("정상 polling을 재개한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockResolvedValue(makeNote("validating"));
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: false });

    engine.start();
    engine.notifyActive();
    await vi.advanceTimersByTimeAsync(0);

    expect(onState).toHaveBeenCalledWith({
      kind: "polling",
      note: expect.objectContaining({ status: "validating" }),
    });

    // 폴링이 계속 재개됨(2초 뒤 다음 조회)도 함께 확인한다.
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(fetchNote).toHaveBeenCalledTimes(2);
  });
});

describe("10. active 복귀 후 서버 status:error", () => {
  it("실제 오류 화면(note-error)을 표시한다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockResolvedValue(makeNote("error"));
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: false });

    engine.start();
    engine.notifyActive();
    await vi.advanceTimersByTimeAsync(0);

    expect(onState).toHaveBeenCalledWith({
      kind: "note-error",
      note: expect.objectContaining({ status: "error" }),
    });
  });
});

describe("11. AppState 변경 때문에 진행 중이던 요청이 Abort된 경우", () => {
  it("네트워크 실패 횟수로 계산하지 않는다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockImplementation(
      (signal: AbortSignal) =>
        new Promise<ApiPublicNote>((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        })
    );
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: true });

    engine.start();
    expect(fetchNote).toHaveBeenCalledTimes(1);

    engine.notifyBackground(); // 진행 중이던 요청을 취소
    await vi.advanceTimersByTimeAsync(0);

    // 실패로 집계되지 않았다 — background 대기 루프로 돌아가 새 조회를 시도하지 않는다.
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2);
    expect(fetchNote).toHaveBeenCalledTimes(1);
    expect(onState).not.toHaveBeenCalled(); // note-error/connection-error/failed 어디로도 바뀌지 않음

    engine.notifyActive();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchNote).toHaveBeenCalledTimes(2); // active 복귀 시 즉시 재조회(취소가 없었던 것처럼)
  });
});

describe("12. 사용자가 '다시 확인'(pollNow)을 선택하는 경우", () => {
  it("GET 상태 조회만 실행하고 다른 어떤 함수도 호출하지 않는다", async () => {
    const onState = vi.fn();
    const fetchNote = vi.fn().mockResolvedValue(makeNote("transcribing"));
    const engine = createPollEngine({ fetchNote, onState, initiallyActive: true });

    engine.start();
    await vi.advanceTimersByTimeAsync(0);
    fetchNote.mockClear();

    // 엔진에 주입된 의존성은 fetchNote 하나뿐이다 — pollNow()가 다른 무언가를 호출할 방법 자체가
    // 없다(예: /api/process, /retry 같은 다른 API는 이 엔진에 주입되지 않는다).
    engine.pollNow();
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchNote).toHaveBeenCalledTimes(1);
  });
});
