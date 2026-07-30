import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ isValidDeviceRequest: vi.fn(() => true) }));
vi.mock("@/lib/notion", () => ({ archiveMeetingNotePage: vi.fn() }));
vi.mock("@/lib/storage", () => ({ objectStorage: { deleteObject: vi.fn() } }));
vi.mock("@/repositories/notes-repository", () => ({
  findById: vi.fn(),
  remove: vi.fn(),
}));

import { isValidDeviceRequest } from "@/lib/auth";
import { archiveMeetingNotePage } from "@/lib/notion";
import { objectStorage } from "@/lib/storage";
import * as notesRepo from "@/repositories/notes-repository";
import { DELETE } from "../../app/api/notes/[id]/route";

const NOTE_ID = "0d3f1a2b-4c5d-4e6f-8a9b-1234567890ab";

function buildRequest(): NextRequest {
  return new NextRequest(`http://localhost/api/notes/${NOTE_ID}`, { method: "DELETE" });
}

function callRoute() {
  return DELETE(buildRequest(), { params: Promise.resolve({ id: NOTE_ID }) });
}

function fakeNote(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTE_ID,
    status: "done",
    audioPathname: `audio/${NOTE_ID}/original.m4a`,
    notionPageId: "notion-page-1",
    notionUrl: "https://notion.so/notion-page-1",
    ...overrides,
  };
}

describe("DELETE /api/notes/:id", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.resetAllMocks());

  it("returns 401 when the device token is invalid", async () => {
    vi.mocked(isValidDeviceRequest).mockReturnValueOnce(false);
    const res = await callRoute();
    expect(res.status).toBe(401);
    expect(notesRepo.findById).not.toHaveBeenCalled();
  });

  it("returns 404 when the note does not exist", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(null);
    const res = await callRoute();
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error.code).toBe("NOTE_NOT_FOUND");
  });

  it("blocks deleting a note that is still processing", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ status: "transcribing" }) as never);
    const res = await callRoute();
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error.code).toBe("NOTE_NOT_DELETABLE");
    expect(archiveMeetingNotePage).not.toHaveBeenCalled();
    expect(objectStorage.deleteObject).not.toHaveBeenCalled();
    expect(notesRepo.remove).not.toHaveBeenCalled();
  });

  it("allows deleting a note in error status", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ status: "error" }) as never);
    vi.mocked(archiveMeetingNotePage).mockResolvedValueOnce(undefined);
    vi.mocked(objectStorage.deleteObject).mockResolvedValue(undefined);
    vi.mocked(notesRepo.remove).mockResolvedValueOnce(undefined);

    const res = await callRoute();
    expect(res.status).toBe(204);
  });

  it("deletes normally: archives Notion, deletes 3 R2 objects, then removes the Neon row", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(archiveMeetingNotePage).mockResolvedValueOnce(undefined);
    vi.mocked(objectStorage.deleteObject).mockResolvedValue(undefined);
    vi.mocked(notesRepo.remove).mockResolvedValueOnce(undefined);

    const res = await callRoute();

    expect(res.status).toBe(204);
    expect(archiveMeetingNotePage).toHaveBeenCalledWith("notion-page-1");
    expect(objectStorage.deleteObject).toHaveBeenCalledTimes(3);
    expect(objectStorage.deleteObject).toHaveBeenCalledWith(`audio/${NOTE_ID}/original.m4a`);
    expect(objectStorage.deleteObject).toHaveBeenCalledWith(`transcripts/${NOTE_ID}/full.txt`);
    expect(objectStorage.deleteObject).toHaveBeenCalledWith(`transcripts/${NOTE_ID}/diarized.json`);
    expect(notesRepo.remove).toHaveBeenCalledWith(NOTE_ID);
  });

  it("skips Notion archive when the note has no notionPageId, and still deletes the rest", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote({ notionPageId: null, notionUrl: null }) as never);
    vi.mocked(objectStorage.deleteObject).mockResolvedValue(undefined);
    vi.mocked(notesRepo.remove).mockResolvedValueOnce(undefined);

    const res = await callRoute();

    expect(res.status).toBe(204);
    expect(archiveMeetingNotePage).not.toHaveBeenCalled();
    expect(notesRepo.remove).toHaveBeenCalledWith(NOTE_ID);
  });

  it("stops and keeps the Neon row when Notion archive fails", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(archiveMeetingNotePage).mockRejectedValueOnce(new Error("Notion API error"));

    const res = await callRoute();

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error.code).toBe("NOTION_ARCHIVE_FAILED");
    expect(objectStorage.deleteObject).not.toHaveBeenCalled();
    expect(notesRepo.remove).not.toHaveBeenCalled();
  });

  it("treats an already-missing R2 object as success and continues (R2 DeleteObject is idempotent)", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(archiveMeetingNotePage).mockResolvedValueOnce(undefined);
    // 이미 지워진 객체를 다시 지워도 R2/S3 DeleteObject는 오류를 던지지 않는다 — 셋 다 성공으로 처리.
    vi.mocked(objectStorage.deleteObject).mockResolvedValue(undefined);
    vi.mocked(notesRepo.remove).mockResolvedValueOnce(undefined);

    const res = await callRoute();

    expect(res.status).toBe(204);
    expect(notesRepo.remove).toHaveBeenCalledWith(NOTE_ID);
  });

  it("keeps the Neon row when R2 deletion fails", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote() as never);
    vi.mocked(archiveMeetingNotePage).mockResolvedValueOnce(undefined);
    vi.mocked(objectStorage.deleteObject).mockRejectedValueOnce(new Error("R2 network error"));

    const res = await callRoute();

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error.code).toBe("R2_DELETE_FAILED");
    expect(notesRepo.remove).not.toHaveBeenCalled();
  });

  it("is safe to call twice: the second call returns 404 instead of duplicating side effects", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValueOnce(fakeNote() as never).mockResolvedValueOnce(null);
    vi.mocked(archiveMeetingNotePage).mockResolvedValueOnce(undefined);
    vi.mocked(objectStorage.deleteObject).mockResolvedValue(undefined);
    vi.mocked(notesRepo.remove).mockResolvedValueOnce(undefined);

    const first = await callRoute();
    expect(first.status).toBe(204);

    const second = await callRoute();
    expect(second.status).toBe(404);
    // 두 번째 호출에서는 note가 없으므로 archive/delete/remove가 다시 호출되지 않는다.
    expect(archiveMeetingNotePage).toHaveBeenCalledTimes(1);
    expect(notesRepo.remove).toHaveBeenCalledTimes(1);
  });
});
