import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

let db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL이 설정되지 않았습니다. Neon Postgres 연결 문자열을 .env.local에 입력하세요."
    );
  }
  if (!db) {
    const sql = neon(databaseUrl);
    db = drizzle(sql, { schema });
  }
  return db;
}
