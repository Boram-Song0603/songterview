import { sleep } from "workflow";

export type VerifyWorkflowResult = {
  label: string;
  startedAt: string;
  pingedAt: string;
  finishedAt: string;
};

async function recordStart(label: string): Promise<{ label: string; startedAt: string }> {
  "use step";
  return { label, startedAt: new Date().toISOString() };
}

async function pingStep(startedAt: string): Promise<{ pingedAt: string; receivedStartedAt: string }> {
  "use step";
  return { pingedAt: new Date().toISOString(), receivedStartedAt: startedAt };
}

/**
 * Phase 0 최소 워크플로: 시작 상태 기록 -> 짧은 sleep(중단/재개 확인용) -> step 실행 -> 완료 상태 반환.
 * 실제 회의 처리 파이프라인이 아니라 Vercel Workflow SDK가 이 프로젝트에서 동작하는지 확인하는 용도다.
 *
 * Production 보안 정리(docs/DECISIONS.md 17번)로 이 워크플로를 인증 없이 트리거/조회할 수 있던
 * `app/api/verify-workflow/route.ts`를 삭제했다 — 이제 이 함수를 시작시키는 HTTP 경로는
 * 어디에도 없다(`start(runPhase0Verification, ...)`를 호출하는 코드가 없음). 이 파일 자체는
 * Phase 0 검증 이력의 참고 코드로만 남겨둔다.
 */
export async function runPhase0Verification(label: string): Promise<VerifyWorkflowResult> {
  "use workflow";
  const start = await recordStart(label);
  await sleep("2s");
  const ping = await pingStep(start.startedAt);
  return {
    label,
    startedAt: start.startedAt,
    pingedAt: ping.pingedAt,
    finishedAt: new Date().toISOString(),
  };
}
