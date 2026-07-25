import { boolean, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { ERROR_STAGES, NOTE_STATUSES } from "../lib/processing-status";

export const noteStatusEnum = pgEnum("note_status", NOTE_STATUSES);
export const errorStageEnum = pgEnum("error_stage", ERROR_STAGES);

export const notes = pgTable("notes", {
  id: uuid("id").primaryKey(),
  status: noteStatusEnum("status").notNull().default("uploaded"),

  // 회의록 구조화 결과 (Structured Outputs)
  contentType: text("content_type"),
  title: text("title"),
  summary: text("summary"),
  keyPoints: jsonb("key_points").$type<string[]>(),
  actionItems: jsonb("action_items").$type<
    { task: string; owner: string | null; dueDate: string | null }[]
  >(),

  // 오디오/전사문 원본 위치와 메타데이터
  audioPathname: text("audio_pathname").notNull(),
  transcriptPathname: text("transcript_pathname"),
  audioSizeBytes: integer("audio_size_bytes"),
  durationSeconds: integer("duration_seconds"),
  recordedAt: timestamp("recorded_at", { withTimezone: true }),

  // 삼성 Android 3gp4 m4a 컨테이너 보정 (docs/DECISIONS.md 11번)
  originalContainerBrand: text("original_container_brand"),
  containerBrandFixed: boolean("container_brand_fixed").notNull().default(false),

  // Notion 게시 결과
  notionPageId: text("notion_page_id"),
  notionUrl: text("notion_url"),

  // 멱등성 / 재시도
  completedStages: jsonb("completed_stages").$type<string[]>().notNull().default([]),
  errorStage: errorStageEnum("error_stage"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  retryable: boolean("retryable"),
  processingAttempt: integer("processing_attempt").notNull().default(1),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export type Note = typeof notes.$inferSelect;
export type NewNote = typeof notes.$inferInsert;
