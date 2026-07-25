/**
 * OpenAI Structured Outputs 검증 스크립트.
 *
 * 1) API를 호출하기 전에 zodTextFormat이 실제로 생성하는 JSON Schema를 로컬에서 점검한다
 *    (object 여부, required, additionalProperties, nullable 필드 표현 방식).
 * 2) 짧은 한국어 회의 전사문을 responses.parse()로 구조화하고 Zod로 재검증한다.
 *
 * Version 0.1부터 Anthropic 대신 이 경로로 회의록을 구조화한다 (experiments/anthropic/ 참고).
 * Responses API 호출에는 store: false가 적용되어 있다 (lib/openai.ts).
 *
 * 사용법: npm run verify:openai-summarize
 */
import "dotenv/config";
import { zodTextFormat } from "openai/helpers/zod";
import {
  structureMeetingNotes,
  meetingNotesResultSchema,
  SummarizationApiError,
} from "../lib/openai";
import { loadOpenAIEnv } from "../lib/env";

const SAMPLE_TRANSCRIPT = `
오늘 회의는 3분기 마케팅 캠페인 일정 조율입니다.
김민준: 지난주 논의한 대로 신규 캠페인은 8월 첫째 주에 시작하는 것으로 확정하겠습니다.
이서연: 배너 디자인 시안은 제가 이번 주 금요일까지 3개 만들어서 공유하겠습니다.
박지훈: 예산은 이미 승인이 났으니 그 부분은 걱정 안 하셔도 됩니다.
김민준: 그럼 서연님 시안 나오는 대로 다음 주 월요일에 다시 모여서 최종안을 정하죠.
이서연: 네, 알겠습니다.
박지훈: 저는 별도로 처리할 일은 없고, 그냥 진행 상황만 지켜보겠습니다.
`.trim();

type JsonSchemaObject = {
  type?: string;
  properties?: Record<string, JsonSchemaObject>;
  required?: string[];
  additionalProperties?: boolean;
  anyOf?: JsonSchemaObject[];
  items?: JsonSchemaObject;
};

/** API를 부르기 전에 로컬에서만 확인 가능한 JSON Schema 구조를 점검한다. 네트워크 호출 없음. */
function checkSchemaLocally(): boolean {
  console.log("[verify-openai-summarize] 0) zodTextFormat이 생성한 JSON Schema 로컬 점검 중...");

  const format = zodTextFormat(meetingNotesResultSchema, "meeting_notes") as unknown as {
    type: string;
    strict: boolean;
    schema: JsonSchemaObject;
  };
  const schema = format.schema;

  let ok = true;
  const check = (label: string, pass: boolean) => {
    console.log(`  ${pass ? "OK " : "FAIL"} ${label}`);
    if (!pass) ok = false;
  };

  check("최상위 type이 object", schema.type === "object");

  const propertyKeys = Object.keys(schema.properties ?? {});
  const requiredKeys = schema.required ?? [];
  check(
    "required가 모든 최상위 필드를 포함",
    propertyKeys.length > 0 &&
      propertyKeys.every((k) => requiredKeys.includes(k)) &&
      requiredKeys.length === propertyKeys.length
  );

  check("최상위 additionalProperties가 false", schema.additionalProperties === false);

  // actionItems.items(object) 안의 owner/dueDate가 nullable로 표현되는지 확인
  const actionItemsSchema = schema.properties?.actionItems?.items;
  const ownerSchema = actionItemsSchema?.properties?.owner;
  const isNullable = (s: JsonSchemaObject | undefined): boolean => {
    if (!s) return false;
    if (Array.isArray((s as unknown as { type?: string[] }).type)) {
      return ((s as unknown as { type: string[] }).type).includes("null");
    }
    return Boolean(s.anyOf?.some((sub) => sub.type === "null"));
  };
  check("actionItems.owner가 nullable(anyOf/type에 null 포함)로 표현됨", isNullable(ownerSchema));
  check(
    "actionItems 하위 객체의 additionalProperties도 false",
    actionItemsSchema?.additionalProperties === false
  );

  console.log(ok ? "[verify-openai-summarize] 로컬 스키마 점검 통과.\n" : "[verify-openai-summarize] 로컬 스키마 점검 실패.\n");
  return ok;
}

async function main() {
  const schemaOk = checkSchemaLocally();
  if (!schemaOk) {
    console.error("[verify-openai-summarize] 스키마 구조가 예상과 다릅니다. API 호출을 진행하지 않습니다.");
    process.exitCode = 1;
    return;
  }

  try {
    loadOpenAIEnv();
  } catch (err) {
    console.error("[verify-openai-summarize] blocked_by_user_setup: OPENAI_API_KEY가 설정되지 않았습니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  console.log("[verify-openai-summarize] 1) 테스트 전사문으로 Responses API 구조화 요청 중 (store: false)...\n");

  try {
    const result = await structureMeetingNotes(SAMPLE_TRANSCRIPT);

    // structureMeetingNotes 내부에서 이미 한 번 검증하지만, 검증 스크립트 목적상 별도로 다시 확인한다.
    const reValidated = meetingNotesResultSchema.parse(result);

    console.log("[verify-openai-summarize] 2) 구조화 결과 (Zod 재검증 통과):\n");
    console.log(`  title: ${reValidated.title}`);
    console.log(`  summary: ${reValidated.summary}`);
    console.log(`  keyPoints: ${JSON.stringify(reValidated.keyPoints, null, 2)}`);
    console.log(`  actionItems: ${JSON.stringify(reValidated.actionItems, null, 2)}`);
    console.log(`  contentType: ${reValidated.contentType}`);
    console.log("\n[verify-openai-summarize] 성공.");
  } catch (err) {
    if (err instanceof SummarizationApiError) {
      console.error(
        `[verify-openai-summarize] OpenAI API 오류 (status=${err.status}, code=${err.code}): ${err.message}`
      );
    } else {
      console.error("[verify-openai-summarize] 실패:", err instanceof Error ? err.message : err);
    }
    process.exitCode = 1;
  }
}

main();
