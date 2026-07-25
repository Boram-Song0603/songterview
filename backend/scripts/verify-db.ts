/**
 * Neon Postgres + Drizzle ORM 검증 스크립트.
 * notes 테이블에 대해 생성 -> 조회 -> 수정 -> 삭제를 순서대로 수행한다.
 *
 * 사전 준비 (DATABASE_URL이 설정된 이후):
 *   npm run db:generate   # 마이그레이션 파일 생성
 *   npm run db:migrate    # Neon에 적용
 *   npm run verify:db
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { notes } from "../db/schema";
import { loadDbEnv } from "../lib/env";

async function main() {
  try {
    loadDbEnv();
  } catch (err) {
    console.error("[verify-db] blocked_by_user_setup: DATABASE_URL이 설정되지 않았습니다.");
    console.error(err instanceof Error ? err.message : String(err));
    console.error("\n다음 순서로 준비하세요:");
    console.error("  1. Neon Postgres 프로젝트 생성 후 연결 문자열을 DATABASE_URL에 저장");
    console.error("  2. npm run db:generate");
    console.error("  3. npm run db:migrate");
    console.error("  4. npm run verify:db");
    process.exitCode = 1;
    return;
  }

  const db = getDb();

  try {
    console.log("[verify-db] 레코드 생성 중...");
    const [created] = await db
      .insert(notes)
      .values({
        id: randomUUID(),
        status: "uploaded",
        audioPathname: `phase-0-verify/${Date.now()}/original.m4a`,
      })
      .returning();
    if (!created) throw new Error("레코드 생성에 실패했습니다.");
    console.log(`[verify-db] 생성됨: id=${created.id}, status=${created.status}`);

    console.log("[verify-db] 조회 중...");
    const [fetched] = await db.select().from(notes).where(eq(notes.id, created.id));
    if (!fetched) throw new Error("방금 생성한 레코드를 조회하지 못했습니다.");
    console.log(`[verify-db] 조회됨: audioPathname=${fetched.audioPathname}`);

    console.log("[verify-db] 수정 중...");
    const [updated] = await db
      .update(notes)
      .set({ status: "done", title: "Phase 0 검증 노트", updatedAt: new Date() })
      .where(eq(notes.id, created.id))
      .returning();
    if (!updated) throw new Error("레코드 수정에 실패했습니다.");
    console.log(`[verify-db] 수정됨: status=${updated.status}, title=${updated.title}`);

    console.log("[verify-db] 삭제 중...");
    await db.delete(notes).where(eq(notes.id, created.id));

    const [afterDelete] = await db.select().from(notes).where(eq(notes.id, created.id));
    if (afterDelete) throw new Error("삭제 후에도 레코드가 남아 있습니다.");
    console.log("[verify-db] 삭제 확인됨.");

    console.log("\n[verify-db] 모든 단계 통과 (생성 -> 조회 -> 수정 -> 삭제).");
  } catch (err) {
    console.error("[verify-db] 실패:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

main();
