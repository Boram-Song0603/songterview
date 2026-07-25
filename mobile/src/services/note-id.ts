import { randomUUID } from "expo-crypto";

/**
 * noteId 생성 — backend가 UUID 형식을 요구한다(zod `.uuid()`, `backend/app/api/uploads/presign/route.ts`,
 * `backend/app/api/process/route.ts`). expo-crypto의 암호학적으로 안전한 구현만 쓰고, Math.random
 * 기반 UUID는 쓰지 않는다(요구사항).
 */
export function generateNoteId(): string {
  return randomUUID();
}

/**
 * 빠른 녹음 gateway route가 매 실행마다 생성하는 일회성 실행 식별자. noteId와는 별개 개념이다
 * (URL 문자열이나 특정 녹음을 영구적으로 식별/차단하는 값이 아니라, "이번 자동 시작 시도"를
 * 식별해 취소/유효성 검사에만 쓴다). noteId와 같은 방식(`Crypto.randomUUID()`)을 재사용한다 —
 * `Math.random()` 기반 UUID는 쓰지 않는다(요구사항).
 */
export function generateQuickStartRequestId(): string {
  return randomUUID();
}
