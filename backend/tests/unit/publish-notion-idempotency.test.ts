/**
 * publishNoteToNotion()이 이미 Notion 페이지가 만들어진 노트(notionPageId/notionUrl이 이미 있음)를
 * 다시 게시하지 않는지 확인한다 — Workflow 스텝이 재시도되거나 completedStages 기록 전에
 * 프로세스가 중단된 뒤 다시 실행돼도 Notion 페이지가 중복 생성되지 않아야 한다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/repositories/notes-repository", () => ({ update: vi.fn() }));
vi.mock("@/lib/notion", () => ({
  resolveDataSourceId: vi.fn(),
  createMeetingNotePage: vi.fn(),
  findExistingPageByNoteId: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({ objectStorage: { downloadObject: vi.fn() } }));

import { createMeetingNotePage, findExistingPageByNoteId, resolveDataSourceId } from "@/lib/notion";
import { objectStorage } from "@/lib/storage";
import * as notesRepo from "@/repositories/notes-repository";
import { publishNoteToNotion } from "../../services/publish-notion";

const NOTE_ID = "0d3f1a2b-4c5d-4e6f-8a9b-1234567890ab";

function fakeNote(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTE_ID,
    transcriptPathname: `transcripts/${NOTE_ID}/full.txt`,
    notionPageId: null,
    notionUrl: null,
    title: "제목",
    summary: "요약",
    keyPoints: [],
    actionItems: [],
    contentType: "meeting",
    recordedAt: null,
    durationSeconds: null,
    ...overrides,
  };
}

describe("publishNoteToNotion — Notion 페이지 중복 생성 방지", () => {
  beforeEach(() => vi.clearAllMocks());

  it("notionPageId/notionUrl이 이미 있으면 Notion API를 다시 호출하지 않고 노트를 그대로 반환한다", async () => {
    const note = fakeNote({ notionPageId: "page-123", notionUrl: "https://app.notion.com/page-123" });

    const result = await publishNoteToNotion(note as never);

    expect(result).toBe(note);
    expect(resolveDataSourceId).not.toHaveBeenCalled();
    expect(createMeetingNotePage).not.toHaveBeenCalled();
    expect(objectStorage.downloadObject).not.toHaveBeenCalled();
  });

  it("notionPageId가 없고 Notion에서도 기존 페이지를 못 찾으면 새로 생성한다", async () => {
    const note = fakeNote();
    vi.mocked(resolveDataSourceId).mockResolvedValue({ dataSourceId: "ds-1" } as never);
    vi.mocked(findExistingPageByNoteId).mockResolvedValue(null);
    vi.mocked(objectStorage.downloadObject).mockResolvedValue(new TextEncoder().encode("전사문"));
    vi.mocked(createMeetingNotePage).mockResolvedValue({
      pageId: "page-456",
      url: "https://app.notion.com/page-456",
    } as never);
    vi.mocked(notesRepo.update).mockResolvedValue({
      ...note,
      notionPageId: "page-456",
      notionUrl: "https://app.notion.com/page-456",
    } as never);

    const result = await publishNoteToNotion(note as never);

    expect(findExistingPageByNoteId).toHaveBeenCalledWith("ds-1", NOTE_ID);
    expect(createMeetingNotePage).toHaveBeenCalledTimes(1);
    expect(notesRepo.update).toHaveBeenCalledWith(NOTE_ID, {
      notionPageId: "page-456",
      notionUrl: "https://app.notion.com/page-456",
    });
    expect((result as { notionPageId: string }).notionPageId).toBe("page-456");
  });

  it("notionPageId는 없지만 Notion에 App Note ID가 일치하는 페이지가 이미 있으면 재사용하고 새로 만들지 않는다", async () => {
    const note = fakeNote();
    vi.mocked(resolveDataSourceId).mockResolvedValue({ dataSourceId: "ds-1" } as never);
    vi.mocked(findExistingPageByNoteId).mockResolvedValue({
      pageId: "page-existing",
      url: "https://app.notion.com/page-existing",
    });
    vi.mocked(notesRepo.update).mockResolvedValue({
      ...note,
      notionPageId: "page-existing",
      notionUrl: "https://app.notion.com/page-existing",
    } as never);

    const result = await publishNoteToNotion(note as never);

    expect(createMeetingNotePage).not.toHaveBeenCalled();
    expect(objectStorage.downloadObject).not.toHaveBeenCalled();
    expect(notesRepo.update).toHaveBeenCalledWith(NOTE_ID, {
      notionPageId: "page-existing",
      notionUrl: "https://app.notion.com/page-existing",
    });
    expect((result as { notionPageId: string }).notionPageId).toBe("page-existing");
  });
});
