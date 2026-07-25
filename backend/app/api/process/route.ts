import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isValidDeviceRequest } from "@/lib/auth";
import { AppError, toAppError } from "@/lib/errors";
import { toProcessResult, toPublicNote } from "@/lib/note-view";
import { isValidAudioPathname } from "@/lib/pathnames";
import { processingEngine } from "@/lib/processing-engine";
import { objectStorage } from "@/lib/storage";
import * as notesRepo from "@/repositories/notes-repository";

const requestSchema = z.object({
  noteId: z.string().uuid("noteId는 UUID 형식이어야 합니다."),
  audioPathname: z.string().min(1),
  recordedAt: z.string().datetime().optional(),
  durationSeconds: z.number().int().positive().optional(),
});

function errorResponse(err: AppError) {
  return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
}

export async function POST(request: NextRequest) {
  if (!isValidDeviceRequest(request)) {
    return errorResponse(new AppError({ code: "AUTH_INVALID", message: "인증 실패" }));
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(new AppError({ code: "VALIDATION_FAILED", message: "잘못된 요청 본문입니다." }));
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      new AppError({
        code: "VALIDATION_FAILED",
        message: parsed.error.issues.map((i) => i.message).join("; "),
      })
    );
  }

  const { noteId, audioPathname, recordedAt, durationSeconds } = parsed.data;

  // noteId와 pathname 연관성 검증 — 서버가 만든 규칙(audio/{noteId}/original.{ext})과 정확히
  // 일치해야 한다. 클라이언트가 임의의 noteId 소유가 아닌 오디오를 가리키지 못하게 막는다.
  if (!isValidAudioPathname(noteId, audioPathname)) {
    return errorResponse(
      new AppError({
        code: "VALIDATION_FAILED",
        message: "audioPathname이 noteId와 일치하지 않거나 형식이 올바르지 않습니다.",
      })
    );
  }

  // 이미 존재하는 노트면 상태와 무관하게 새로 처리하지 않고 현재 상태만 반환한다.
  // (done -> 기존 결과, 처리 중 -> 현재 상태, error -> /retry를 쓰라는 의미로 현재 상태를 그대로 반환)
  const existing = await notesRepo.findById(noteId);
  if (existing) {
    return NextResponse.json(toPublicNote(existing));
  }

  const metadata = await objectStorage.getObjectMetadata(audioPathname);
  if (!metadata) {
    return errorResponse(
      new AppError({
        code: "AUDIO_NOT_FOUND",
        message: `R2에서 오디오 파일을 찾을 수 없습니다: ${audioPathname}`,
      })
    );
  }

  let note;
  try {
    note = await notesRepo.createUploaded({
      id: noteId,
      audioPathname,
      audioSizeBytes: metadata.contentLength,
      durationSeconds,
      recordedAt: recordedAt ? new Date(recordedAt) : undefined,
    });
  } catch {
    // 동시 요청으로 인한 경합: 다른 요청이 먼저 같은 noteId로 생성했다면 그 상태를 그대로 반환한다.
    const raceWinner = await notesRepo.findById(noteId);
    if (raceWinner) {
      return NextResponse.json(toPublicNote(raceWinner));
    }
    return errorResponse(new AppError({ code: "DATABASE_ERROR", message: "노트 생성에 실패했습니다." }));
  }

  const { claimed, note: claimedNote } = await notesRepo.claimForStart(note.id);
  if (!claimed) {
    return NextResponse.json(toPublicNote(claimedNote));
  }

  let runId: string | null = null;
  try {
    runId = await processingEngine.start(noteId);
  } catch (err) {
    // LocalDirectProcessingEngine은 runProcessMeetingPipeline 내부에서 이미 오류를 기록하므로
    // 아래 markError는 사실상 동일한 값으로 한 번 더 쓰는 것뿐이라 안전하다. 반면
    // VercelWorkflowEngine은 start()가 워크플로를 큐에 넣는 것 자체가 실패한 경우(스텝이 한 번도
    // 실행되지 못함) 이 catch가 유일하게 오류를 기록하는 지점이다 — 그렇지 않으면 노트가
    // 영원히 queued 상태로 멈춘다.
    console.error("[process] 엔진 시작 중 오류:", err instanceof Error ? err.message : err);
    await notesRepo.markError(noteId, toAppError(err, "INTERNAL_ERROR"));
  }

  const finalNote = await notesRepo.findById(noteId);
  if (!finalNote) {
    return errorResponse(new AppError({ code: "DATABASE_ERROR", message: "처리 후 노트를 다시 조회하지 못했습니다." }));
  }
  const result = toProcessResult(finalNote, runId);
  return NextResponse.json(result.body, { status: result.status });
}
