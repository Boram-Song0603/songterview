import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { loadAnthropicEnv } from "./env";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  const env = loadAnthropicEnv();
  if (!client) {
    client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  }
  return client;
}

export const actionItemSchema = z.object({
  task: z.string(),
  owner: z.string().nullable(),
  dueDate: z.string().nullable(),
});

export const meetingNotesResultSchema = z.object({
  title: z.string(),
  summary: z.string(),
  keyPoints: z.array(z.string()),
  actionItems: z.array(actionItemSchema),
  contentType: z.enum(["meeting", "lecture", "other"]),
});

export type MeetingNotesResult = z.infer<typeof meetingNotesResultSchema>;

const SUBMIT_MEETING_NOTES_TOOL: Anthropic.Tool = {
  name: "submit_meeting_notes",
  description: "회의 또는 강의 전사문을 구조화한다.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      title: { type: "string" },
      summary: { type: "string" },
      keyPoints: { type: "array", items: { type: "string" } },
      actionItems: {
        type: "array",
        items: {
          type: "object",
          properties: {
            task: { type: "string" },
            owner: { type: ["string", "null"] },
            dueDate: { type: ["string", "null"] },
          },
          required: ["task", "owner", "dueDate"],
          additionalProperties: false,
        },
      },
      contentType: {
        type: "string",
        enum: ["meeting", "lecture", "other"],
      },
    },
    required: ["title", "summary", "keyPoints", "actionItems", "contentType"],
    additionalProperties: false,
  },
};

const SUMMARY_PRINCIPLES = `
- 전사문에 없는 내용을 추측하지 않는다.
- 담당자나 기한이 명확하지 않으면 null로 표시한다.
- 단순 감사 내용을 억지로 액션아이템으로 작성하지 않는다.
- 한국어 전사문은 한국어로 정리한다.
- 불필요한 인사말과 반복 발언은 요약에서 제외한다.
- 의사결정, 숫자, 후속 과제를 우선적으로 추출한다.
`.trim();

export async function structureMeetingNotes(
  transcript: string
): Promise<MeetingNotesResult> {
  const env = loadAnthropicEnv();
  const anthropic = getClient();

  const message = await anthropic.messages.create({
    model: env.ANTHROPIC_MODEL,
    max_tokens: 4096,
    system: `당신은 회의/강의 전사문을 구조화하는 도우미입니다. 다음 원칙을 따르세요.\n${SUMMARY_PRINCIPLES}`,
    tools: [SUBMIT_MEETING_NOTES_TOOL],
    tool_choice: { type: "tool", name: "submit_meeting_notes" },
    messages: [{ role: "user", content: transcript }],
  });

  const toolUseBlock = message.content.find(
    (block) => block.type === "tool_use" && block.name === "submit_meeting_notes"
  );
  if (!toolUseBlock || toolUseBlock.type !== "tool_use") {
    throw new Error("모델이 submit_meeting_notes 도구를 호출하지 않았습니다.");
  }

  return meetingNotesResultSchema.parse(toolUseBlock.input);
}
