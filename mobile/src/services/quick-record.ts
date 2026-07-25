import type { RecordingType } from "../types/note";

/**
 * 빠른 녹음(App Shortcut/딥링크)의 기본 유형. 기존 `RecordingType` enum("meeting"|"lecture"|
 * "other")을 그대로 쓴다 — 새 유형 문자열을 만들지 않는다. 사용자 표시 기준 "기타"에 대응하는
 * 실제 enum 값은 "other"다(`TYPE_LABEL` 매핑 — record/type.tsx, record/active.tsx 등에서 이미
 * `other: "기타"`로 확인됨).
 */
export const QUICK_RECORD_DEFAULT_TYPE: RecordingType = "other";

/**
 * `autostart` query parameter를 순수 함수로 파싱한다(요구사항 — 단위 테스트 가능하게 분리).
 * 정확히 문자열 `"true"`일 때만 true를 반환한다. `"True"`/`"TRUE"`/`"1"`/`"yes"`/배열/undefined/
 * 그 외 어떤 값도 false — 대소문자나 별칭을 관대하게 처리하지 않는다(요구사항).
 *
 * `useLocalSearchParams()`가 돌려주는 값은 `string | string[] | undefined`일 수 있어(URL에
 * 파라미터가 여러 번 나타나면 배열) `unknown`을 받아 엄격한 문자열 동등 비교만 한다 — 배열은
 * `===` 비교에서 자동으로 false가 되므로 별도 분기 없이 안전하다.
 */
export function parseAutoStart(value: unknown): boolean {
  return value === "true";
}

/**
 * record/active.tsx가 "빠른 녹음 자동 시작 경로"를 탈지 판단하는 조건을 한 곳에 모은다 —
 * `quickStartRequestId`가 있고(=gateway route를 거쳐 들어왔고) `autostart`가 정확히 `"true"`일
 * 때만 true. `quickStartRequestId`만 있고 autostart가 그 외 값이면(바로 songterview://record
 * 또는 ?autostart=false로 연 경우) 유형 선택만 생략하고 기존 일반 흐름을 그대로 재사용한다.
 */
export function isQuickAutoStartRequest(params: {
  quickStartRequestId?: string | null;
  autostart?: unknown;
}): boolean {
  return Boolean(params.quickStartRequestId) && parseAutoStart(params.autostart);
}

/**
 * 동일 launch event가 cold start 처리 경로와 foreground 이벤트 경로 양쪽에서 극히 짧은 시간
 * 안에 중복 전달되는 경우를 걸러내기 위한 창(요구사항 8번 — "같은 launch event 또는 짧은
 * deduplication window 기준"). 사람이 의도적으로 같은 shortcut을 두 번 눌러 각각 새 녹음을
 * 시작하려는 경우는 현실적으로 이 창보다 훨씬 길게 떨어져 있으므로, 1.5초는 "같은 이벤트의
 * 중복 전달"과 "정말로 다시 실행한 것"을 구분하기에 충분히 짧으면서도 안전한 값이다. 이 창을
 * 지나면 동일 URL이라도 새로운 정상 요청으로 허용한다(요구사항 — URL 문자열 자체를 영구
 * 차단하지 않음).
 */
export const QUICK_RECORD_DEDUPE_WINDOW_MS = 1500;

// null = "아직 한 번도 소비한 적 없음" — 최초 호출은 `now` 값과 무관하게 항상 소비돼야 하므로
// 0 같은 숫자 기본값 대신 명시적으로 "없음"을 나타낸다(0을 쓰면 now가 작은 값일 때 오탐 가능).
let lastConsumedAt: number | null = null;

/**
 * `autostart=true` 요청 하나를 "소비"할지 판단한다. 직전 소비 시각으로부터
 * `QUICK_RECORD_DEDUPE_WINDOW_MS` 이내면 중복 전달로 보고 소비하지 않는다(false). 그 외에는
 * 정상 요청으로 소비하고(내부 시각 갱신) true를 반환한다.
 */
export function shouldConsumeAutoStartRequest(now: number = Date.now()): boolean {
  if (lastConsumedAt !== null && now - lastConsumedAt < QUICK_RECORD_DEDUPE_WINDOW_MS) {
    return false;
  }
  lastConsumedAt = now;
  return true;
}
