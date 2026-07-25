import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { loadR2Env } from "@/lib/env";
import { isValidDeviceRequest } from "@/lib/auth";
import { buildAudioPathname, extensionFromFileName, type AllowedAudioExtension } from "@/lib/pathnames";
import { objectStorage } from "@/lib/storage";

const CONTENT_TYPE_ALLOWLIST: Record<AllowedAudioExtension, string[]> = {
  m4a: ["audio/mp4", "audio/m4a", "audio/x-m4a"],
  mp4: ["audio/mp4"],
  mp3: ["audio/mpeg", "audio/mp3"],
  wav: ["audio/wav", "audio/x-wav", "audio/wave"],
  webm: ["audio/webm"],
  ogg: ["audio/ogg", "application/ogg"],
  flac: ["audio/flac", "audio/x-flac"],
};
/** 일부 클라이언트가 정확한 MIME type을 못 채우는 경우를 위한 보수적인 예외 허용. */
const FALLBACK_CONTENT_TYPE = "application/octet-stream";

const requestSchema = z.object({
  noteId: z.string().uuid("noteId는 UUID 형식이어야 합니다."),
  fileName: z.string().min(1),
  contentType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
});

export async function POST(request: NextRequest) {
  if (!isValidDeviceRequest(request)) {
    return NextResponse.json(new AppError({ code: "AUTH_INVALID", message: "인증 실패" }).toClientJSON(), {
      status: 401,
    });
  }

  const r2Env = loadR2Env();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const err = new AppError({ code: "VALIDATION_FAILED", message: "잘못된 요청 본문입니다." });
    return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const err = new AppError({
      code: "VALIDATION_FAILED",
      message: parsed.error.issues.map((i) => i.message).join("; "),
    });
    return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
  }

  const { noteId, fileName, contentType, sizeBytes } = parsed.data;

  const extension = extensionFromFileName(fileName);
  if (!extension) {
    const err = new AppError({
      code: "AUDIO_INVALID_FORMAT",
      message: `지원하지 않는 파일 형식입니다: ${fileName}`,
    });
    return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
  }

  const allowedTypes = CONTENT_TYPE_ALLOWLIST[extension];
  if (!allowedTypes.includes(contentType) && contentType !== FALLBACK_CONTENT_TYPE) {
    const err = new AppError({
      code: "AUDIO_INVALID_FORMAT",
      message: `.${extension} 파일에는 허용되지 않는 content type입니다: ${contentType}`,
    });
    return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
  }

  if (sizeBytes > r2Env.R2_MAX_UPLOAD_BYTES) {
    const err = new AppError({
      code: "AUDIO_TOO_LARGE",
      message: `파일 크기가 허용 한도(${r2Env.R2_MAX_UPLOAD_BYTES}바이트)를 초과했습니다.`,
    });
    return NextResponse.json(err.toClientJSON(), { status: err.statusCode });
  }

  const audioPathname = buildAudioPathname(noteId, extension);

  try {
    const { uploadUrl } = await objectStorage.createUploadUrl({
      pathname: audioPathname,
      contentType,
      contentLength: sizeBytes,
    });

    // uploadUrl(서명된 자격 증명 포함)은 로그에 남기지 않는다.
    console.log(`[uploads/presign] noteId=${noteId} audioPathname=${audioPathname} bytes=${sizeBytes}`);

    return NextResponse.json({
      noteId,
      audioPathname,
      uploadUrl,
      expiresIn: r2Env.R2_PRESIGNED_URL_EXPIRES_SECONDS,
    });
  } catch (err) {
    console.error("[uploads/presign] presigned URL 생성 실패:", err instanceof Error ? err.message : err);
    const appError = new AppError({
      code: "R2_UPLOAD_FAILED",
      message: "업로드 URL 생성 중 오류가 발생했습니다.",
      cause: err,
    });
    return NextResponse.json(appError.toClientJSON(), { status: appError.statusCode });
  }
}
