import { Client, APIResponseError, type BlockObjectRequest, type CreatePageParameters } from "@notionhq/client";
import { loadNotionEnv } from "./env";

type PageProperties = NonNullable<CreatePageParameters["properties"]>;

let client: Client | null = null;

function getClient(): Client {
  const env = loadNotionEnv();
  if (!client) {
    client = new Client({
      auth: env.NOTION_API_KEY,
      notionVersion: env.NOTION_VERSION,
    });
  }
  return client;
}

export class NotionGuidanceError extends Error {
  constructor(
    message: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = "NotionGuidanceError";
  }
}

/** 403/404/401을 사용자가 해결 가능한 안내 메시지로 변환한다. 그 외(429/529 등)는 상태 코드를 그대로
 * 유지한 채(원본 APIResponseError) 던져서 호출자가 NOTION_RATE_LIMITED 등으로 분류할 수 있게 한다. */
function toGuidanceError(err: unknown): Error {
  if (err instanceof APIResponseError) {
    if (err.status === 404 || err.status === 403) {
      return new NotionGuidanceError(
        `Notion API 오류 (${err.status}): ${err.message}\n` +
          "가능한 원인: Integration이 데이터베이스에 연결되어 있지 않습니다.\n" +
          "해결 방법: Notion에서 대상 데이터베이스를 열고 우측 상단 '...' 메뉴 → 'Connections' → 사용 중인 Integration을 추가하세요.",
        err.status
      );
    }
    if (err.status === 401) {
      return new NotionGuidanceError(
        `Notion API 인증 실패 (401): NOTION_API_KEY가 올바른지 확인하세요. (${err.message})`,
        err.status
      );
    }
    return err;
  }
  return err instanceof Error ? err : new Error(String(err));
}

/**
 * NOTION_DATA_SOURCE_ID가 있으면 그대로 사용하고,
 * 없으면 NOTION_DATABASE_ID로 데이터베이스를 조회해 첫 번째 data source id를 반환한다.
 */
export async function resolveDataSourceId(): Promise<{
  dataSourceId: string;
  resolvedFrom: "env" | "database-lookup";
  warning?: string;
}> {
  const env = loadNotionEnv();
  if (env.NOTION_DATA_SOURCE_ID) {
    return { dataSourceId: env.NOTION_DATA_SOURCE_ID, resolvedFrom: "env" };
  }
  if (!env.NOTION_DATABASE_ID) {
    throw new Error("NOTION_DATABASE_ID 또는 NOTION_DATA_SOURCE_ID가 필요합니다.");
  }

  const notion = getClient();
  try {
    const database = await notion.databases.retrieve({
      database_id: env.NOTION_DATABASE_ID,
    });
    if (!("data_sources" in database) || database.data_sources.length === 0) {
      throw new Error("데이터베이스에서 data source를 찾을 수 없습니다.");
    }
    const [first, ...rest] = database.data_sources;
    if (!first) {
      throw new Error("데이터베이스에서 data source를 찾을 수 없습니다.");
    }
    return {
      dataSourceId: first.id,
      resolvedFrom: "database-lookup",
      warning:
        rest.length > 0
          ? `이 데이터베이스에는 data source가 ${database.data_sources.length}개 있습니다. 첫 번째(${first.name})를 사용합니다. 필요하면 NOTION_DATA_SOURCE_ID를 직접 지정하세요.`
          : undefined,
    };
  } catch (err) {
    throw toGuidanceError(err);
  }
}

type DataSourceProperties = Record<string, { type: string }>;

async function getDataSourceProperties(dataSourceId: string): Promise<DataSourceProperties> {
  const notion = getClient();
  try {
    const dataSource = await notion.dataSources.retrieve({
      data_source_id: dataSourceId,
    });
    if (!("properties" in dataSource)) {
      throw new Error("data source 속성 정보를 가져올 수 없습니다.");
    }
    return dataSource.properties;
  } catch (err) {
    throw toGuidanceError(err);
  }
}

function findTitlePropertyKey(properties: DataSourceProperties): string {
  const titleEntry = Object.entries(properties).find(([, config]) => config.type === "title");
  if (!titleEntry) {
    throw new Error("data source에 title 속성이 없습니다.");
  }
  return titleEntry[0];
}

/** 이름과 타입이 정확히 일치하는 속성만 찾는다. 없으면 null — 호출자가 그 속성만 건너뛰도록 한다.
 * 사용자의 실제 Notion 데이터베이스 속성명이 PROJECT_SPEC 권장안과 다를 수 있기 때문이다. */
function findPropertyKeyByName(
  properties: DataSourceProperties,
  name: string,
  expectedType: string
): string | null {
  const entry = properties[name];
  return entry && entry.type === expectedType ? name : null;
}

export type CreateTestPageResult = {
  pageId: string;
  url: string;
};

export async function createTestPage(
  dataSourceId: string,
  titleText: string
): Promise<CreateTestPageResult> {
  const notion = getClient();
  const properties = await getDataSourceProperties(dataSourceId);
  const titlePropertyKey = findTitlePropertyKey(properties);

  try {
    const page = await notion.pages.create({
      parent: { type: "data_source_id", data_source_id: dataSourceId },
      properties: {
        [titlePropertyKey]: {
          title: [{ type: "text", text: { content: titleText } }],
        },
      },
    });
    if (!("url" in page)) {
      throw new Error("생성된 페이지의 url을 확인할 수 없습니다.");
    }
    return { pageId: page.id, url: page.url };
  } catch (err) {
    throw toGuidanceError(err);
  }
}

export type FindExistingPageResult = { pageId: string; url: string } | null;

/**
 * "App Note ID"(rich_text) 속성이 noteId와 정확히 일치하는 페이지를 찾는다 (Phase 2 2단계,
 * docs/DECISIONS.md 15번). notionPageId가 Neon에 저장되기 전에 프로세스가 중단된 경우 —
 * Notion에는 페이지가 이미 있지만 우리 쪽 기록만 없는 상태 — 재시도 시 이 함수로 기존 페이지를
 * 먼저 찾아 재사용하고, 새로 만들지 않는다.
 *
 * 이 속성이 사용자의 데이터베이스에 없으면(권장 속성명을 안 쓰는 경우) 검색 자체를 건너뛰고
 * null을 반환한다 — createMeetingNotePage()의 다른 optional 속성들과 동일한 방침이다. 이 경우
 * 중복 생성 위험은 여전히 남지만, 애초에 이 속성이 없으면 검색으로 찾아낼 방법도 없다.
 */
export async function findExistingPageByNoteId(
  dataSourceId: string,
  noteId: string
): Promise<FindExistingPageResult> {
  const notion = getClient();
  const properties = await getDataSourceProperties(dataSourceId);
  const appNoteIdKey = findPropertyKeyByName(properties, "App Note ID", "rich_text");
  if (!appNoteIdKey) return null;

  try {
    const result = await notion.dataSources.query({
      data_source_id: dataSourceId,
      filter: { property: appNoteIdKey, rich_text: { equals: noteId } },
      page_size: 1,
    });
    const page = result.results[0];
    if (!page || !("url" in page)) return null;
    return { pageId: page.id, url: page.url };
  } catch (err) {
    throw toGuidanceError(err);
  }
}

// ---- 회의록 페이지 생성 (Phase 1) ----

const CONTENT_TYPE_LABEL: Record<"meeting" | "lecture" | "other", string> = {
  meeting: "회의",
  lecture: "강의",
  other: "기타",
};

/** Notion rich text 필드는 항목당 최대 2,000자다. */
const RICH_TEXT_MAX_LENGTH = 2000;
/** 전체 전사문은 이 크기로 나눠 단락 블록을 만든다 (PROJECT_SPEC 9.3). */
const TRANSCRIPT_CHUNK_SIZE = 1800;
/** 한 번의 append 요청에 보낼 최대 블록 수. Notion 한도(100)보다 여유 있게 잡는다. */
const BLOCKS_PER_APPEND = 90;

function richText(content: string) {
  return [{ type: "text" as const, text: { content: content.slice(0, RICH_TEXT_MAX_LENGTH) } }];
}

export function chunkText(text: string, size: number): string[] {
  if (!text) return [];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += size) {
    chunks.push(text.slice(i, i + size));
  }
  return chunks;
}

export type MeetingNotePageInput = {
  noteId: string;
  title: string;
  summary: string;
  keyPoints: string[];
  actionItems: { task: string; owner: string | null; dueDate: string | null }[];
  contentType: "meeting" | "lecture" | "other";
  recordedAt: Date | null;
  durationSeconds: number | null;
  transcript: string;
};

export type CreateMeetingNotePageResult = {
  pageId: string;
  url: string;
};

/**
 * 회의록 요약/액션아이템/전체 전사문을 Notion 페이지로 만든다.
 * - 사용자의 실제 데이터베이스에 PROJECT_SPEC 권장 속성명(Recorded At/Type/Duration/Status/App Note ID)이
 *   없으면 해당 속성만 건너뛰고 계속 진행한다 (title만 필수).
 * - 전사문은 1,800자 단위로 나눠 토글 블록 안에 단락으로 넣고, 90개씩 배치로 append한다.
 * - 429/529(rate limit/overload) 재시도는 @notionhq/client의 Client가 기본으로 처리한다
 *   (Retry-After 반영, 기본 maxRetries=2) — 별도 재시도 로직을 추가하지 않는다.
 */
export async function createMeetingNotePage(
  dataSourceId: string,
  input: MeetingNotePageInput
): Promise<CreateMeetingNotePageResult> {
  const notion = getClient();
  const properties = await getDataSourceProperties(dataSourceId);
  const titleKey = findTitlePropertyKey(properties);

  const pageProperties: PageProperties = {
    [titleKey]: { title: richText(input.title || "(제목 없음)") },
  };

  const recordedAtKey = findPropertyKeyByName(properties, "Recorded At", "date");
  if (recordedAtKey && input.recordedAt) {
    pageProperties[recordedAtKey] = { date: { start: input.recordedAt.toISOString() } };
  }
  const typeKey = findPropertyKeyByName(properties, "Type", "select");
  if (typeKey) {
    pageProperties[typeKey] = { select: { name: CONTENT_TYPE_LABEL[input.contentType] } };
  }
  const durationKey = findPropertyKeyByName(properties, "Duration", "number");
  if (durationKey && input.durationSeconds != null) {
    pageProperties[durationKey] = { number: Math.round(input.durationSeconds / 60) };
  }
  const statusKey = findPropertyKeyByName(properties, "Status", "select");
  if (statusKey) {
    pageProperties[statusKey] = { select: { name: "완료" } };
  }
  const appNoteIdKey = findPropertyKeyByName(properties, "App Note ID", "rich_text");
  if (appNoteIdKey) {
    pageProperties[appNoteIdKey] = { rich_text: richText(input.noteId) };
  }

  const summaryBlocks: BlockObjectRequest[] = [
    { type: "heading_2", heading_2: { rich_text: richText("한눈에 보는 요약") } },
    { type: "paragraph", paragraph: { rich_text: richText(input.summary || "요약 없음") } },
    { type: "heading_2", heading_2: { rich_text: richText("핵심 포인트") } },
    ...(input.keyPoints.length > 0
      ? input.keyPoints.map(
          (point): BlockObjectRequest => ({
            type: "bulleted_list_item",
            bulleted_list_item: { rich_text: richText(point) },
          })
        )
      : [{ type: "paragraph" as const, paragraph: { rich_text: richText("핵심 포인트 없음") } }]),
    { type: "heading_2", heading_2: { rich_text: richText("액션아이템") } },
    ...(input.actionItems.length > 0
      ? input.actionItems.map((item): BlockObjectRequest => {
          const suffix = [
            item.owner ? `담당: ${item.owner}` : null,
            item.dueDate ? `기한: ${item.dueDate}` : null,
          ]
            .filter(Boolean)
            .join(", ");
          return {
            type: "to_do",
            to_do: {
              rich_text: richText(suffix ? `${item.task} (${suffix})` : item.task),
              checked: false,
            },
          };
        })
      : [{ type: "paragraph" as const, paragraph: { rich_text: richText("액션아이템 없음") } }]),
  ];

  try {
    const page = await notion.pages.create({
      parent: { type: "data_source_id", data_source_id: dataSourceId },
      properties: pageProperties,
      children: summaryBlocks,
    });
    if (!("url" in page)) {
      throw new Error("생성된 페이지의 url을 확인할 수 없습니다.");
    }

    await appendTranscriptToggle(page.id, input.transcript);

    return { pageId: page.id, url: page.url };
  } catch (err) {
    throw toGuidanceError(err);
  }
}

/**
 * 노트 삭제 시 Notion 페이지를 완전 삭제하지 않고 archive(휴지통)한다 — 실수로 지운 회의록도
 * Notion 쪽에서 복구할 여지를 남겨둔다. 이미 archived된 페이지에 다시 호출해도(재시도) Notion
 * API가 그대로 성공을 반환하므로 별도 확인 없이 안전하게 반복 호출할 수 있다.
 */
export async function archiveMeetingNotePage(pageId: string): Promise<void> {
  const notion = getClient();
  try {
    await notion.pages.update({ page_id: pageId, archived: true });
  } catch (err) {
    throw toGuidanceError(err);
  }
}

/** 전체 전사문을 토글 블록으로 만들어 페이지에 붙인다. 청크가 많으면 배치로 나눠 append한다. */
async function appendTranscriptToggle(pageId: string, transcript: string): Promise<void> {
  const notion = getClient();
  const chunks = chunkText(transcript, TRANSCRIPT_CHUNK_SIZE);
  // 의도적으로 BlockObjectRequest[]로 넓혀 타입 지정하지 않는다 — 아래 toggle.children은
  // 한 단계만 중첩 가능한 좁은 타입(BlockObjectWithSingleLevelOfChildrenRequest[], 비공개 타입)을
  // 요구하는데, children 필드가 없는 이 리터럴들은 추론된 타입 그대로 두면 두 타입 모두를 구조적으로
  // 만족한다.
  const paragraphs =
    chunks.length > 0
      ? chunks.map((chunk) => ({ type: "paragraph" as const, paragraph: { rich_text: richText(chunk) } }))
      : [{ type: "paragraph" as const, paragraph: { rich_text: richText("(전사문 없음)") } }];

  const firstBatch = paragraphs.slice(0, BLOCKS_PER_APPEND);
  const remaining = paragraphs.slice(BLOCKS_PER_APPEND);

  const toggleResult = await notion.blocks.children.append({
    block_id: pageId,
    children: [
      {
        type: "toggle",
        toggle: { rich_text: richText("전체 전사문"), children: firstBatch },
      },
    ],
  });

  const toggleBlockId = toggleResult.results[0]?.id;
  if (!toggleBlockId) {
    throw new Error("전사문 토글 블록 생성 결과를 확인할 수 없습니다.");
  }

  for (let i = 0; i < remaining.length; i += BLOCKS_PER_APPEND) {
    const batch = remaining.slice(i, i + BLOCKS_PER_APPEND);
    await notion.blocks.children.append({ block_id: toggleBlockId, children: batch });
  }
}
