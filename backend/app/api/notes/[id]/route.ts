import { NextRequest, NextResponse } from "next/server";
import { isValidDeviceRequest } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { toPublicNote } from "@/lib/note-view";
import { archiveMeetingNotePage } from "@/lib/notion";
import { buildDiarizedJsonPathname, buildTranscriptPathname } from "@/lib/pathnames";
import { objectStorage } from "@/lib/storage";
import * as notesRepo from "@/repositories/notes-repository";

function errorResponse(err: AppError) {
  return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isValidDeviceRequest(request)) {
    return errorResponse(new AppError({ code: "AUTH_INVALID", message: "인증 실패" }));
  }

  const { id } = await params;
  const note = await notesRepo.findById(id);
  if (!note) {
    return errorResponse(new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." }));
  }

  return NextResponse.json(toPublicNote(note));
}

/**
 * 회의록을 삭제한다. 순서: Notion archive -> R2(전사문 2개 + 음성) 삭제 -> Neon row 삭제.
 * 앞 단계가 실패하면 그 뒤 단계로 진행하지 않고 Neon row도 그대로 남긴다(부분 삭제 상태 방지 —
 * 재시도 시 다시 이 순서대로 시도할 수 있게 한다). R2 pathname은 클라이언트 입력이 아니라
 * note.audioPathname(서버가 애초에 만든 값)과 buildTranscriptPathname/buildDiarizedJsonPathname
 * (noteId로부터 결정적으로 계산)로만 만든다.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isValidDeviceRequest(request)) {
    return errorResponse(new AppError({ code: "AUTH_INVALID", message: "인증 실패" }));
  }

  const { id } = await params;
  const note = await notesRepo.findById(id);
  if (!note) {
    return errorResponse(new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." }));
  }

  if (note.status !== "done" && note.status !== "error") {
    return errorResponse(
      new AppError({
        code: "NOTE_NOT_DELETABLE",
        message: "처리 중인 노트는 삭제할 수 없습니다.",
      })
    );
  }

  if (note.notionPageId) {
    try {
      await archiveMeetingNotePage(note.notionPageId);
    } catch (err) {
      console.error(`[notes:delete] Notion archive 실패 (noteId=${id}, stage=notion):`, err instanceof Error ? err.message : err);
      return errorResponse(
        new AppError({
          code: "NOTION_ARCHIVE_FAILED",
          message: "Notion 페이지를 정리하지 못해 삭제를 중단했습니다.",
          cause: err,
        })
      );
    }
  }

  // objectStorage.deleteObject()는 R2 DeleteObjectCommand를 그대로 쓰는데, S3 호환 DELETE는
  // 이미 없는 키를 지워도 오류 없이 성공한다(idempotent) — 별도의 "이미 없음" 처리가 필요 없다.
  try {
    await objectStorage.deleteObject(note.audioPathname);
    await objectStorage.deleteObject(buildTranscriptPathname(id));
    await objectStorage.deleteObject(buildDiarizedJsonPathname(id));
  } catch (err) {
    console.error(`[notes:delete] R2 삭제 실패 (noteId=${id}, stage=r2):`, err instanceof Error ? err.message : err);
    return errorResponse(
      new AppError({
        code: "R2_DELETE_FAILED",
        message: "음성/전사문 삭제에 실패해 노트를 유지합니다.",
        cause: err,
      })
    );
  }

  await notesRepo.remove(id);

  return new NextResponse(null, { status: 204 });
}
