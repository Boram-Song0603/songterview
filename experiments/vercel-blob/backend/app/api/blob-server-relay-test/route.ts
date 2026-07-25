import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { loadBlobEnv, loadDeviceAccessEnv } from "@/lib/env";

/**
 * Phase 0 전용 "방법 B" 테스트 라우트.
 * @vercel/blob/client를 Expo/Hermes에서 사용할 수 없을 때의 대안으로,
 * expo-file-system.uploadAsync가 원문 바이트를 이 라우트로 보내면
 * 서버가 대신 Vercel Blob에 업로드한다. Vercel 표준 함수 요청 본문 한도(4.5MB) 안에서만 쓸 수 있으므로
 * 장시간 녹음 파일 전체가 아니라 소규모 테스트 파일 검증용이다.
 */
const MAX_RELAY_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const deviceEnv = loadDeviceAccessEnv();
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${deviceEnv.DEVICE_ACCESS_TOKEN}`) {
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  const blobEnv = loadBlobEnv();
  const arrayBuffer = await request.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    return NextResponse.json({ error: "빈 요청 본문입니다." }, { status: 400 });
  }
  if (arrayBuffer.byteLength > MAX_RELAY_BYTES) {
    return NextResponse.json(
      { error: `릴레이 테스트 한도(${MAX_RELAY_BYTES}바이트)를 초과했습니다.` },
      { status: 413 }
    );
  }

  const pathname = `phase-0-lab/method-b-${Date.now()}.bin`;
  const result = await put(pathname, Buffer.from(arrayBuffer), {
    access: "private",
    token: blobEnv.BLOB_READ_WRITE_TOKEN,
    addRandomSuffix: false,
  });

  return NextResponse.json({ url: result.url, pathname: result.pathname });
}
