import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { loadDeviceAccessEnv } from "@/lib/env";

/**
 * Phase 0 전용 테스트 라우트. mobile-lab에서 @vercel/blob/client의 upload()가
 * Expo/Hermes 환경에서 실제로 동작하는지 확인하기 위한 handleUploadUrl 대상이다.
 * PROJECT_SPEC.md의 최종 /api/upload(Phase 1)를 대체하지 않는다.
 */
export async function POST(request: NextRequest) {
  const env = loadDeviceAccessEnv();
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${env.DEVICE_ACCESS_TOKEN}`) {
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  const body = (await request.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ["audio/mp4", "audio/m4a", "audio/x-m4a"],
        addRandomSuffix: true,
        maximumSizeInBytes: 25 * 1024 * 1024,
      }),
      onUploadCompleted: async ({ blob }) => {
        console.log("[blob-client-upload-test] 업로드 완료:", blob.pathname);
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "업로드 처리 중 오류" },
      { status: 400 }
    );
  }
}
