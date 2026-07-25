import { NextResponse } from "next/server";
import { allEnvGroups } from "@/lib/env";

/** 인증 없이 허용한다 — 실제 비밀값은 절대 반환하지 않고 그룹별 configured 여부만 반환한다. */
export async function GET() {
  const envStatus: Record<string, boolean> = {};
  for (const [key, group] of Object.entries(allEnvGroups)) {
    envStatus[key] = group.schema.safeParse(process.env).success;
  }

  return NextResponse.json({
    ok: true,
    phase: "phase-1",
    timestamp: new Date().toISOString(),
    configured: {
      openai: envStatus.openai ?? false,
      database: envStatus.db ?? false,
      r2: envStatus.r2 ?? false,
      notion: envStatus.notion ?? false,
      deviceAccess: envStatus.deviceAccess ?? false,
    },
  });
}
