import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ isValidDeviceRequest: vi.fn(() => true) }));
vi.mock("@/lib/processing-engine", () => ({
  processingEngine: { start: vi.fn(), retry: vi.fn() },
}));
vi.mock("@/repositories/notes-repository", () => ({
  findById: vi.fn(),
  claimForRetry: vi.fn(),
  markError: vi.fn(),
}));

import { isValidDeviceRequest } from "@/lib/auth";
import { processingEngine } from "@/lib/processing-engine";
import * as notesRepo from "@/repositories/notes-repository";
import { POST } from "../../app/api/notes/[id]/retry/route";

const NOTE_ID = "0d3f1a2b-4c5d-4e6f-8a9b-1234567890ab";

function buildRequest(): NextRequest {
  return new NextRequest(`http://localhost/api/notes/${NOTE_ID}/retry`, { method: "POST" });
}

function callRoute() {
  return POST(buildRequest(), { params: Promise.resolve({ id: NOTE_ID }) });
}

function fakeNote(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTE_ID,
    status: "error",
    title: null,
    summary: null,
    keyPoints: [],
    actionItems: [],
    contentType: null,
    notionUrl: null,
    errorStage: "transcribing",
    errorCode: "TRANSCRIPTION_FAILED",
    errorMessage: "boom",
    retryable: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    completedAt: null,
    completedStages: ["validated"],
    ...overrides,
  };
}

describe("POST /api/notes/:id/retry", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.resetAllMocks());

  it("returns 401 when the device token is invalid", async () => {
    vi.mocked(isValidDeviceRequest).mockReturnValueOnce(false);
    const res = await callRoute();
    expect(res.status).toBe(401);
  });

  it("rejects retrying a note that is not in error status", async () => {
    vi.mocked(notesRepo.claimForRetry).mockResolvedValueOnce({
      claimed: false,
      note: fakeNote({ status: "transcribing" }) as never,
    });
    const res = await callRoute();
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error.code).toBe("NOTE_NOT_RETRYABLE");
    expect(processingEngine.retry).not.toHaveBeenCalled();
  });

  it("returns 200 with the full note when the engine finishes synchronously (Local engine)", async () => {
    vi.mocked(notesRepo.claimForRetry).mockResolvedValueOnce({
      claimed: true,
      note: fakeNote({ status: "queued", errorStage: "transcribing" }) as never,
    });
    vi.mocked(processingEngine.retry).mockResolvedValueOnce("local-retry-1");
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ status: "done" }) as never);

    const res = await callRoute();

    expect(processingEngine.retry).toHaveBeenCalledWith(NOTE_ID, "validated");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("done");
  });

  it("returns 202 with status=running and workflowRunId when the engine returns before completion (Vercel engine)", async () => {
    vi.mocked(notesRepo.claimForRetry).mockResolvedValueOnce({
      claimed: true,
      note: fakeNote({ status: "queued", errorStage: "transcribing" }) as never,
    });
    vi.mocked(processingEngine.retry).mockResolvedValueOnce("wrun_abc123");
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ status: "queued" }) as never);

    const res = await callRoute();

    expect(res.status).toBe(202);
    const json = await res.json();
    expect(json).toEqual({ noteId: NOTE_ID, status: "running", workflowRunId: "wrun_abc123" });
  });

  it("marks the note as error when the engine itself fails to start (e.g. workflow enqueue failure)", async () => {
    vi.mocked(notesRepo.claimForRetry).mockResolvedValueOnce({
      claimed: true,
      note: fakeNote({ status: "queued", errorStage: "transcribing" }) as never,
    });
    vi.mocked(processingEngine.retry).mockRejectedValueOnce(new Error("queue unavailable"));
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ status: "error" }) as never);

    const res = await callRoute();

    expect(notesRepo.markError).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("error");
  });
});
