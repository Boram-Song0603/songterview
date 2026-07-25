/**
 * 전체 환경변수 현황을 그룹별로 점검한다.
 * 한 그룹이 실패해도 나머지 그룹은 계속 보고한다 (하나가 실패했다고 전체가 실패로 처리되지 않는다).
 */
import "dotenv/config";
import { allEnvGroups } from "../lib/env";

console.log("[verify-env] 그룹별 환경변수 상태\n");

let anyOk = false;
for (const [key, group] of Object.entries(allEnvGroups)) {
  const result = group.schema.safeParse(process.env);
  if (result.success) {
    anyOk = true;
    console.log(`✅ ${group.label} (${key}) — 정상`);
  } else {
    console.log(`⬜ ${group.label} (${key}) — blocked_by_user_setup`);
    for (const issue of result.error.issues) {
      console.log(`     - ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    }
  }
}

console.log("");
if (!anyOk) {
  console.log("[verify-env] 아직 설정된 그룹이 없습니다. .env.local을 backend/에 만들고 값을 채우세요.");
} else {
  console.log("[verify-env] 위에서 blocked_by_user_setup으로 표시된 그룹만 추가로 채우면 됩니다.");
}
