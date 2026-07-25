/**
 * Notion 연동 검증 스크립트.
 * NOTION_DATA_SOURCE_ID가 있으면 그대로 쓰고, NOTION_DATABASE_ID만 있으면 조회해서 알려준다.
 * 이후 테스트 페이지를 하나 생성한다.
 *
 * 사용법: npm run verify:notion
 */
import "dotenv/config";
import { resolveDataSourceId, createTestPage, NotionGuidanceError } from "../lib/notion";
import { loadNotionEnv } from "../lib/env";

async function main() {
  try {
    loadNotionEnv();
  } catch (err) {
    console.error("[verify-notion] blocked_by_user_setup: Notion 환경변수가 부족합니다.");
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  try {
    const { dataSourceId, resolvedFrom, warning } = await resolveDataSourceId();
    console.log(`[verify-notion] data source id 확인 완료 (${resolvedFrom}): ${dataSourceId}`);
    if (warning) console.log(`[verify-notion] 참고: ${warning}`);

    if (resolvedFrom === "database-lookup") {
      console.log(
        `[verify-notion] .env.local에 다음을 추가하면 다음부터 조회를 건너뜁니다:\n  NOTION_DATA_SOURCE_ID=${dataSourceId}`
      );
    }

    const testTitle = `[Phase 0 검증] ${new Date().toISOString()}`;
    const page = await createTestPage(dataSourceId, testTitle);
    console.log(`\n[verify-notion] 테스트 페이지 생성 완료`);
    console.log(`  id: ${page.pageId}`);
    console.log(`  url: ${page.url}`);
  } catch (err) {
    if (err instanceof NotionGuidanceError) {
      console.error(`[verify-notion] ${err.message}`);
    } else {
      console.error("[verify-notion] 알 수 없는 오류:", err instanceof Error ? err.message : err);
    }
    process.exitCode = 1;
  }
}

main();
