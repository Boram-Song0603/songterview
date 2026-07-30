import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { notes, type NewNote, type Note } from "../db/schema";
import { AppError } from "../lib/errors";
import type { ProcessingStage } from "../lib/processing-status";

export async function findById(id: string): Promise<Note | null> {
  const db = getDb();
  const [row] = await db.select().from(notes).where(eq(notes.id, id));
  return row ?? null;
}

export async function listRecent(limit: number): Promise<Note[]> {
  const db = getDb();
  return db.select().from(notes).orderBy(desc(notes.createdAt)).limit(limit);
}

export type CreateUploadedInput = {
  id: string;
  audioPathname: string;
  audioSizeBytes?: number;
  durationSeconds?: number;
  recordedAt?: Date;
};

export async function createUploaded(input: CreateUploadedInput): Promise<Note> {
  const db = getDb();
  const [row] = await db
    .insert(notes)
    .values({
      id: input.id,
      status: "uploaded",
      audioPathname: input.audioPathname,
      audioSizeBytes: input.audioSizeBytes,
      durationSeconds: input.durationSeconds,
      recordedAt: input.recordedAt,
      completedStages: [],
      processingAttempt: 1,
    })
    .returning();
  if (!row) {
    throw new AppError({ code: "DATABASE_ERROR", message: "노트 생성에 실패했습니다." });
  }
  return row;
}

/**
 * uploaded -> queued로 원자적(단일 UPDATE ... WHERE status='uploaded')으로 전환한다.
 * 이미 처리 중이거나 완료/오류 상태면 아무것도 바꾸지 않고 claimed=false와 현재 상태를 반환한다.
 * 동일 noteId로 동시에 여러 요청이 들어와도 이 WHERE 조건 덕분에 단 하나만 claimed=true가 된다.
 */
export async function claimForStart(id: string): Promise<{ claimed: boolean; note: Note }> {
  const db = getDb();
  const [row] = await db
    .update(notes)
    .set({ status: "queued", updatedAt: new Date() })
    .where(and(eq(notes.id, id), eq(notes.status, "uploaded")))
    .returning();
  if (row) return { claimed: true, note: row };

  const existing = await findById(id);
  if (!existing) {
    throw new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." });
  }
  return { claimed: false, note: existing };
}

/** error -> queued로 원자적으로 전환하고 시도 횟수를 늘리며 이전 오류 정보를 지운다. */
export async function claimForRetry(id: string): Promise<{ claimed: boolean; note: Note }> {
  const db = getDb();
  const [row] = await db
    .update(notes)
    .set({
      status: "queued",
      processingAttempt: sql`${notes.processingAttempt} + 1`,
      errorStage: null,
      errorCode: null,
      errorMessage: null,
      retryable: null,
      updatedAt: new Date(),
    })
    .where(and(eq(notes.id, id), eq(notes.status, "error")))
    .returning();
  if (row) return { claimed: true, note: row };

  const existing = await findById(id);
  if (!existing) {
    throw new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." });
  }
  return { claimed: false, note: existing };
}

export async function update(id: string, patch: Partial<NewNote>): Promise<Note> {
  const db = getDb();
  const [row] = await db
    .update(notes)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(notes.id, id))
    .returning();
  if (!row) {
    throw new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." });
  }
  return row;
}

/** completedStages에 stage를 추가한다 (이미 있으면 그대로 둔다). 단일 처리 흐름 안에서만 호출되므로
 * status 컬럼의 claim으로 확보한 배타적 실행 구간 안에서 read-modify-write해도 안전하다. */
export async function appendCompletedStage(id: string, stage: ProcessingStage): Promise<Note> {
  const current = await findById(id);
  if (!current) {
    throw new AppError({ code: "NOTE_NOT_FOUND", message: "노트를 찾을 수 없습니다." });
  }
  const stages = current.completedStages ?? [];
  if (stages.includes(stage)) return current;
  return update(id, { completedStages: [...stages, stage] });
}

export async function markError(id: string, err: AppError): Promise<Note> {
  return update(id, {
    status: "error",
    errorStage: err.stage ?? null,
    errorCode: err.code,
    errorMessage: err.message,
    retryable: err.retryable,
  });
}

export async function markDone(id: string, patch: Partial<NewNote> = {}): Promise<Note> {
  return update(id, { ...patch, status: "done", completedAt: new Date() });
}

/** Notion archive/R2 삭제가 모두 끝난 뒤에만 호출해야 한다(호출자 책임 — 이 함수 자체는 Neon
 * row 삭제만 담당). 이미 지워진 id를 다시 호출해도 영향 없이 조용히 끝난다(0 rows affected). */
export async function remove(id: string): Promise<void> {
  const db = getDb();
  await db.delete(notes).where(eq(notes.id, id));
}
