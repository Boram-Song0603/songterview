import { zodTextFormat } from "openai/helpers/zod";
import { describe, expect, it } from "vitest";
import { actionItemSchema, meetingNotesResultSchema } from "../../lib/openai";

describe("meetingNotesResultSchema — OpenAI 구조화 결과 스키마", () => {
  it("accepts a fully valid structured result", () => {
    const result = meetingNotesResultSchema.safeParse({
      title: "3분기 마케팅 캠페인 일정 조율",
      summary: "요약문",
      keyPoints: ["포인트 1", "포인트 2"],
      actionItems: [{ task: "시안 제작", owner: "이서연", dueDate: "금요일" }],
      contentType: "meeting",
    });
    expect(result.success).toBe(true);
  });

  it("allows an empty actionItems array (지침 8: 없으면 빈 배열 허용)", () => {
    const result = meetingNotesResultSchema.safeParse({
      title: "제목",
      summary: "요약",
      keyPoints: [],
      actionItems: [],
      contentType: "other",
    });
    expect(result.success).toBe(true);
  });

  it("only accepts meeting/lecture/other for contentType", () => {
    const bad = meetingNotesResultSchema.safeParse({
      title: "t",
      summary: "s",
      keyPoints: [],
      actionItems: [],
      contentType: "webinar",
    });
    expect(bad.success).toBe(false);
  });

  it("rejects a result missing a required field", () => {
    const bad = meetingNotesResultSchema.safeParse({
      summary: "s",
      keyPoints: [],
      actionItems: [],
      contentType: "meeting",
    });
    expect(bad.success).toBe(false);
  });

  it("actionItemSchema allows owner/dueDate to be null (담당자/기한 불명 -> null)", () => {
    const result = actionItemSchema.safeParse({ task: "task", owner: null, dueDate: null });
    expect(result.success).toBe(true);
  });

  it("actionItemSchema rejects owner/dueDate being omitted entirely (must be null, not absent)", () => {
    const result = actionItemSchema.safeParse({ task: "task" });
    expect(result.success).toBe(false);
  });
});

describe("zodTextFormat(meetingNotesResultSchema) — Structured Outputs strict JSON Schema", () => {
  const format = zodTextFormat(meetingNotesResultSchema, "meeting_notes") as unknown as {
    type: string;
    strict: boolean;
    schema: {
      type: string;
      properties: Record<string, unknown>;
      required: string[];
      additionalProperties: boolean;
    };
  };

  it("is a strict json_schema format", () => {
    expect(format.type).toBe("json_schema");
    expect(format.strict).toBe(true);
  });

  it("top-level schema type is object", () => {
    expect(format.schema.type).toBe("object");
  });

  it("required includes every top-level property (strict mode requirement)", () => {
    const propertyKeys = Object.keys(format.schema.properties).sort();
    expect(format.schema.required.slice().sort()).toEqual(propertyKeys);
  });

  it("top-level additionalProperties is false", () => {
    expect(format.schema.additionalProperties).toBe(false);
  });
});
