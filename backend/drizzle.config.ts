import { defineConfig } from "drizzle-kit";

// `generate`는 스키마 파일만 읽어 SQL을 만들기 때문에 실제 DB 연결이 필요 없다.
// DATABASE_URL이 없어도 generate는 동작해야 하므로 여기서 강제로 막지 않는다.
// `migrate`/`studio`처럼 실제 연결이 필요한 명령은 URL이 비어 있으면 자연스럽게 연결 오류로 실패한다.
export default defineConfig({
  schema: "./db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL || "postgresql://placeholder:placeholder@localhost:5432/placeholder",
  },
  strict: true,
  verbose: true,
});
