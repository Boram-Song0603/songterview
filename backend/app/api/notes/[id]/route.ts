import { NextRequest, NextResponse } from "next/server";
import { isValidDeviceRequest } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { toPublicNote } from "@/lib/note-view";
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
