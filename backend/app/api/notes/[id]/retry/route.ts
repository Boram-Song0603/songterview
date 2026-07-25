import { NextRequest, NextResponse } from "next/server";
import { isValidDeviceRequest } from "@/lib/auth";
import { AppError, toAppError } from "@/lib/errors";
import { toProcessResult, toPublicNote } from "@/lib/note-view";
import { processingEngine } from "@/lib/processing-engine";
import { ERROR_STAGE_TO_RESUME_STAGE, type ErrorStage } from "@/lib/processing-status";
import * as notesRepo from "@/repositories/notes-repository";

function errorResponse(err: AppError) {
  return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
}

/** error 상태인 노트만 재시도한다. completedStages를 신뢰 소스로 삼아 이미 끝난 단계는 반복하지 않는다. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isValidDeviceRequest(request)) {
    return errorResponse(new AppError({ code: "AUTH_INVALID", message: "인증 실패" }));
  }

  const { id } = await params;

  const { claimed, note } = await notesRepo.claimForRetry(id);
  if (!claimed) {
    if (note.status !== "error") {
      return errorResponse(
        new AppError({
          code: "NOTE_NOT_RETRYABLE",
          message: `현재 상태(${note.status})는 재시도할 수 없습니다. error 상태만 재시도할 수 있습니다.`,
        })
      );
    }
    return NextResponse.json(toPublicNote(note));
  }

  const fromStage = note.errorStage ? ERROR_STAGE_TO_RESUME_STAGE[note.errorStage as ErrorStage] : "start";

  let runId: string | null = null;
  try {
    runId = await processingEngine.retry(id, fromStage);
  } catch (err) {
    // process/route.ts와 동일한 이유로, 엔진 자체가 재실행을 시작조차 못한 경우를 대비해 여기서
    // 직접 오류를 기록한다 (VercelWorkflowEngine에서 큐잉 자체가 실패하는 경우).
    console.error("[retry] 파이프라인 재실행 중 오류:", err instanceof Error ? err.message : err);
    await notesRepo.markError(id, toAppError(err, "INTERNAL_ERROR"));
  }

  const finalNote = await notesRepo.findById(id);
  if (!finalNote) {
    return errorResponse(new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." }));
  }
  const { body, status } = toProcessResult(finalNote, runId);
  return NextResponse.json(body, { status });
}
