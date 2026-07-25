import { NextRequest, NextResponse } from "next/server";
import { isValidDeviceRequest } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { toPublicNote } from "@/lib/note-view";
import * as notesRepo from "@/repositories/notes-repository";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function GET(request: NextRequest) {
  if (!isValidDeviceRequest(request)) {
    const err = new AppError({ code: "AUTH_INVALID", message: "인증 실패" });
    return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
  }

  const limitParam = request.nextUrl.searchParams.get("limit");
  let limit = DEFAULT_LIMIT;
  if (limitParam) {
    const parsed = Number.parseInt(limitParam, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      limit = Math.min(parsed, MAX_LIMIT);
    }
  }

  const notes = await notesRepo.listRecent(limit);
  return NextResponse.json({ notes: notes.map(toPublicNote) });
}
