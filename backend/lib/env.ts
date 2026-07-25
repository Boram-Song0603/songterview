import { z } from "zod";

export class EnvValidationError extends Error {
  constructor(label: string, issues: string[]) {
    super(`[${label}] 환경변수 검증 실패:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "EnvValidationError";
  }
}

function loadEnv<T extends z.ZodType>(schema: T, label: string): z.infer<T> {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`
    );
    throw new EnvValidationError(label, issues);
  }
  return result.data;
}

// 각 서비스가 필요로 하는 변수만 검증한다. 다른 서비스 키가 없어도 실패하지 않는다.

/**
 * Version 0.1부터는 OpenAI 하나로 전사(Speech-to-Text)와 회의록 구조화(Structured Outputs)를
 * 모두 처리한다. Anthropic은 더 이상 필수 환경변수가 아니다 (experiments/anthropic/ 참고).
 *
 * 두 모델명 모두 기본값을 두지 않는다. 실제로 이 API 키에서 사용 가능한지 검증되지 않은 모델 ID를
 * 코드에 하드코딩하면 조용히 잘못된 모델을 호출하거나 계정별 접근 권한 문제를 감출 수 있기 때문이다.
 * 값이 없으면 명확한 설정 오류로 실패한다. 사용 가능한 모델 목록은
 * `npm run verify:openai-models`(scripts/list-openai-models.ts)로 직접 조회한다.
 */
export const openaiEnvSchema = z.object({
  OPENAI_API_KEY: z.string().min(1, "값이 비어 있습니다."),
  OPENAI_TRANSCRIBE_MODEL: z
    .string()
    .min(1, "값이 비어 있습니다. `npm run verify:openai-models`으로 사용 가능한 모델을 확인한 뒤 지정하세요."),
  OPENAI_SUMMARY_MODEL: z
    .string()
    .min(1, "값이 비어 있습니다. `npm run verify:openai-models`으로 사용 가능한 모델을 확인한 뒤 지정하세요."),
});
export type OpenAIEnv = z.infer<typeof openaiEnvSchema>;
export const loadOpenAIEnv = () => loadEnv(openaiEnvSchema, "OpenAI");

export const notionEnvSchema = z
  .object({
    NOTION_API_KEY: z.string().min(1, "값이 비어 있습니다."),
    NOTION_DATABASE_ID: z.string().min(1).optional(),
    NOTION_DATA_SOURCE_ID: z.string().min(1).optional(),
    NOTION_VERSION: z.string().min(1).default("2026-03-11"),
  })
  .refine((v) => v.NOTION_DATABASE_ID ?? v.NOTION_DATA_SOURCE_ID, {
    message: "NOTION_DATABASE_ID 또는 NOTION_DATA_SOURCE_ID 중 하나는 반드시 있어야 합니다.",
    path: ["NOTION_DATABASE_ID"],
  });
export type NotionEnv = z.infer<typeof notionEnvSchema>;
export const loadNotionEnv = () => loadEnv(notionEnvSchema, "Notion");

/**
 * Cloudflare R2 (S3 호환). Vercel Blob은 Phase 0에서 Expo/Hermes 번들링 실패 +
 * 서버 릴레이의 4.5MB 요청 본문 한도 문제로 폐기했다 (docs/DECISIONS.md 참고).
 * BLOB_READ_WRITE_TOKEN은 더 이상 사용하지 않는다.
 */
export const r2EnvSchema = z.object({
  R2_ACCOUNT_ID: z.string().min(1, "값이 비어 있습니다."),
  R2_ACCESS_KEY_ID: z.string().min(1, "값이 비어 있습니다."),
  R2_SECRET_ACCESS_KEY: z.string().min(1, "값이 비어 있습니다."),
  R2_BUCKET_NAME: z.string().min(1, "값이 비어 있습니다."),
  R2_MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(31_457_280),
  R2_PRESIGNED_URL_EXPIRES_SECONDS: z.coerce.number().int().positive().default(300),
});
export type R2Env = z.infer<typeof r2EnvSchema>;
export const loadR2Env = () => loadEnv(r2EnvSchema, "Cloudflare R2");

export const dbEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "값이 비어 있습니다.")
    .refine(
      (v) => v.startsWith("postgres://") || v.startsWith("postgresql://"),
      "postgres:// 또는 postgresql://로 시작하는 연결 문자열이어야 합니다."
    ),
});
export type DbEnv = z.infer<typeof dbEnvSchema>;
export const loadDbEnv = () => loadEnv(dbEnvSchema, "Postgres");

export const deviceAccessEnvSchema = z.object({
  DEVICE_ACCESS_TOKEN: z
    .string()
    .min(32, "32바이트(64자 hex 권장) 이상의 랜덤 토큰이어야 합니다."),
});
export type DeviceAccessEnv = z.infer<typeof deviceAccessEnvSchema>;
export const loadDeviceAccessEnv = () => loadEnv(deviceAccessEnvSchema, "Device Access Token");

/** verify-env.ts 등 전체 현황 점검용 — 그룹별로 optional 처리해 하나가 없어도 나머지를 계속 보고한다. */
export const allEnvGroups = {
  openai: { schema: openaiEnvSchema, label: "OpenAI" },
  notion: { schema: notionEnvSchema, label: "Notion" },
  r2: { schema: r2EnvSchema, label: "Cloudflare R2" },
  db: { schema: dbEnvSchema, label: "Postgres" },
  deviceAccess: { schema: deviceAccessEnvSchema, label: "Device Access Token" },
} as const;
