import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ isValidDeviceRequest: vi.fn(() => true) }));
vi.mock("@/lib/storage", () => ({
  objectStorage: { getObjectMetadata: vi.fn() },
}));
vi.mock("@/lib/processing-engine", () => ({
  processingEngine: { start: vi.fn(), retry: vi.fn() },
}));
vi.mock("@/repositories/notes-repository", () => ({
  findById: vi.fn(),
  createUploaded: vi.fn(),
  claimForStart: vi.fn(),
  markError: vi.fn(),
}));

import { isValidDeviceRequest } from "@/lib/auth";
import { processingEngine } from "@/lib/processing-engine";
import { objectStorage } from "@/lib/storage";
import * as notesRepo from "@/repositories/notes-repository";
import { POST } from "../../app/api/process/route";

const NOTE_ID = "0d3f1a2b-4c5d-4e6f-8a9b-1234567890ab";
const AUDIO_PATHNAME = `audio/${NOTE_ID}/original.m4a`;

function buildRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/process", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

function fakeNote(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTE_ID,
    status: "uploaded",
    title: null,
    summary: null,
    keyPoints: [],
    actionItems: [],
    contentType: null,
    notionUrl: null,
    errorStage: null,
    errorCode: null,
    errorMessage: null,
    retryable: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    completedAt: null,
    completedStages: [],
    ...overrides,
  };
}

describe("POST /api/process — 인증", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 when the device token is invalid", async () => {
    vi.mocked(isValidDeviceRequest).mockReturnValueOnce(false);
    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error.code).toBe("AUTH_INVALID");
  });
});

describe("POST /api/process — noteId/pathname 연관성 검증", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects a pathname that does not belong to the given noteId", async () => {
    const otherId = "ffffffff-ffff-ffff-ffff-ffffffffffff";
    const res = await POST(
      buildRequest({ noteId: NOTE_ID, audioPathname: `audio/${otherId}/original.m4a` })
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error.code).toBe("VALIDATION_FAILED");
  });
});

describe("POST /api/process — 동일 noteId 중복 처리 방지", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.resetAllMocks());

  it("returns the existing note and does NOT start processing again when status is done", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ status: "done" }) as never);

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("done");
    expect(processingEngine.start).not.toHaveBeenCalled();
    expect(notesRepo.createUploaded).not.toHaveBeenCalled();
  });

  it("returns the existing note and does NOT start processing again when already in progress", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ status: "transcribing" }) as never);

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("transcribing");
    expect(processingEngine.start).not.toHaveBeenCalled();
  });

  it("returns the existing note (with error info) and does NOT auto-retry when status is error", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(
      fakeNote({
        status: "error",
        errorStage: "transcribing",
        errorCode: "TRANSCRIPTION_FAILED",
        errorMessage: "boom",
        retryable: true,
      }) as never
    );

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("error");
    expect(json.error.code).toBe("TRANSCRIPTION_FAILED");
    expect(processingEngine.start).not.toHaveBeenCalled();
  });

  it("creates, claims, and starts processing exactly once for a genuinely new noteId", async () => {
    vi.mocked(notesRepo.findById)
      .mockResolvedValueOnce(null as never) // 최초 존재 확인
      .mockResolvedValueOnce(fakeNote({ status: "done" }) as never); // 파이프라인 완료 후 최종 조회
    vi.mocked(objectStorage.getObjectMetadata).mockResolvedValueOnce({
      pathname: AUDIO_PATHNAME,
      contentType: "audio/mp4",
      contentLength: 172650,
    });
    vi.mocked(notesRepo.createUploaded).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(notesRepo.claimForStart).mockResolvedValueOnce({
      claimed: true,
      note: fakeNote({ status: "queued" }) as never,
    });
    vi.mocked(processingEngine.start).mockResolvedValueOnce("local-run-1");

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(res.status).toBe(200);
    expect(notesRepo.createUploaded).toHaveBeenCalledTimes(1);
    expect(notesRepo.claimForStart).toHaveBeenCalledTimes(1);
    expect(processingEngine.start).toHaveBeenCalledTimes(1);
    expect(processingEngine.start).toHaveBeenCalledWith(NOTE_ID);
  });

  it("does not start processing if claimForStart loses the race (already claimed elsewhere)", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(null as never);
    vi.mocked(objectStorage.getObjectMetadata).mockResolvedValueOnce({
      pathname: AUDIO_PATHNAME,
      contentType: "audio/mp4",
      contentLength: 172650,
    });
    vi.mocked(notesRepo.createUploaded).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(notesRepo.claimForStart).mockResolvedValueOnce({
      claimed: false,
      note: fakeNote({ status: "queued" }) as never,
    });

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(res.status).toBe(200);
    expect(processingEngine.start).not.toHaveBeenCalled();
  });
});

describe("POST /api/process — 비동기 엔진(VercelWorkflowEngine) 응답 형태", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.resetAllMocks());

  it("returns 202 with status=running and workflowRunId when the engine returns before completion", async () => {
    vi.mocked(notesRepo.findById)
      .mockResolvedValueOnce(null as never) // 최초 존재 확인
      .mockResolvedValueOnce(fakeNote({ status: "queued" }) as never); // 엔진 시작 직후 재조회 — 아직 진행 중
    vi.mocked(objectStorage.getObjectMetadata).mockResolvedValueOnce({
      pathname: AUDIO_PATHNAME,
      contentType: "audio/mp4",
      contentLength: 172650,
    });
    vi.mocked(notesRepo.createUploaded).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(notesRepo.claimForStart).mockResolvedValueOnce({
      claimed: true,
      note: fakeNote({ status: "queued" }) as never,
    });
    vi.mocked(processingEngine.start).mockResolvedValueOnce("wrun_abc123");

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(res.status).toBe(202);
    const json = await res.json();
    expect(json).toEqual({ noteId: NOTE_ID, status: "running", workflowRunId: "wrun_abc123" });
    expect(notesRepo.markError).not.toHaveBeenCalled();
  });

  it("marks the note as error when the engine itself fails to start (e.g. workflow enqueue failure)", async () => {
    vi.mocked(notesRepo.findById)
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce(fakeNote({ status: "error" }) as never);
    vi.mocked(objectStorage.getObjectMetadata).mockResolvedValueOnce({
      pathname: AUDIO_PATHNAME,
      contentType: "audio/mp4",
      contentLength: 172650,
    });
    vi.mocked(notesRepo.createUploaded).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(notesRepo.claimForStart).mockResolvedValueOnce({
      claimed: true,
      note: fakeNote({ status: "queued" }) as never,
    });
    vi.mocked(processingEngine.start).mockRejectedValueOnce(new Error("queue unavailable"));

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(notesRepo.markError).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("error");
  });
});

describe("POST /api/process — 오디오 미존재", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns AUDIO_NOT_FOUND when R2 has no matching object", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(null as never);
    vi.mocked(objectStorage.getObjectMetadata).mockResolvedValueOnce(null);

    const res = await POST(buildRequest({ noteId: NOTE_ID, audioPathname: AUDIO_PATHNAME }));

    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error.code).toBe("AUDIO_NOT_FOUND");
    expect(notesRepo.createUploaded).not.toHaveBeenCalled();
  });
});
