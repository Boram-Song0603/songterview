import { APIResponseError } from "@notionhq/client";
import type { Note } from "../db/schema";
import { AppError } from "../lib/errors";
import {
  NotionGuidanceError,
  createMeetingNotePage,
  findExistingPageByNoteId,
  resolveDataSourceId,
} from "../lib/notion";
import { objectStorage } from "../lib/storage";
import * as notesRepo from "../repositories/notes-repository";

/**
 * 구조화된 회의록을 Notion 페이지로 게시한다. 429(rate limit)/529(overload) 재시도는
 * @notionhq/client의 Client가 기본으로 처리하므로(Retry-After 반영) 여기서는 재시도하지 않는다.
 *
 * 중복 생성 방지는 두 단계다 (docs/DECISIONS.md 15번).
 * 1) notionPageId가 이미 Neon에 있으면 즉시 반환 — 가장 흔한 경우(정상 완료 또는 completedStages
 *    기록 전 중단 후 재시도).
 * 2) notionPageId가 없어도, Notion에 "App Note ID"가 이 noteId와 일치하는 페이지가 이미 있는지
 *    먼저 검색한다 — 1)의 가드로도 못 막는 좁은 창(Notion 페이지 생성은 성공했지만 그 직후
 *    notesRepo.update()가 실패해 notionPageId 자체가 Neon에 기록되지 못한 경우)을 막기 위함이다.
 *    찾으면 새로 만들지 않고 그 페이지를 재사용한다.
 */
export async function publishNoteToNotion(note: Note): Promise<Note> {
  if (note.notionPageId && note.notionUrl) {
    return note;
  }

  try {
    const { dataSourceId } = await resolveDataSourceId();

    const existingPage = await findExistingPageByNoteId(dataSourceId, note.id);
    if (existingPage) {
      return notesRepo.update(note.id, {
        notionPageId: existingPage.pageId,
        notionUrl: existingPage.url,
      });
    }

    if (!note.transcriptPathname) {
      throw new AppError({
        code: "NOTION_PUBLISH_FAILED",
        message: "전사문 경로가 없어 게시할 수 없습니다.",
        stage: "publishing",
      });
    }

    let transcript = "";
    try {
      const bytes = await objectStorage.downloadObject(note.transcriptPathname);
      transcript = Buffer.from(bytes).toString("utf-8");
    } catch (err) {
      throw new AppError({
        code: "NOTION_PUBLISH_FAILED",
        message: "R2에서 전사문을 내려받지 못해 게시할 수 없습니다.",
        stage: "publishing",
        cause: err,
      });
    }

    const page = await createMeetingNotePage(dataSourceId, {
      noteId: note.id,
      title: note.title ?? "(제목 없음)",
      summary: note.summary ?? "",
      keyPoints: note.keyPoints ?? [],
      actionItems: note.actionItems ?? [],
      contentType: (note.contentType as "meeting" | "lecture" | "other") ?? "other",
      recordedAt: note.recordedAt ?? null,
      durationSeconds: note.durationSeconds ?? null,
      transcript,
    });

    return notesRepo.update(note.id, {
      notionPageId: page.pageId,
      notionUrl: page.url,
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof NotionGuidanceError && (err.status === 403 || err.status === 404)) {
      throw new AppError({
        code: "NOTION_PERMISSION_DENIED",
        message: err.message,
        stage: "publishing",
        retryable: false,
        cause: err,
      });
    }
    if (err instanceof APIResponseError && (err.status === 429 || err.status === 529)) {
      throw new AppError({
        code: "NOTION_RATE_LIMITED",
        message: err.message,
        stage: "publishing",
        cause: err,
      });
    }
    throw new AppError({
      code: "NOTION_PUBLISH_FAILED",
      message: err instanceof Error ? err.message : "Notion 게시 중 알 수 없는 오류가 발생했습니다.",
      stage: "publishing",
      cause: err,
    });
  }
}
