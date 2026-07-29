/**
 * Backend URL은 비밀값이 아니므로 코드 기본값으로 둔다. EXPO_PUBLIC_API_BASE_URL 환경변수가
 * 있으면 그 값이 우선한다(빌드 시점에 번들에 포함되는 공개 값 — 여기에는 절대 비밀값(API 키,
 * 토큰)을 넣지 않는다).
 *
 * 개발용 인증값(Device Access Token)은 이 파일에도, 다른 어떤 모바일 코드/파일/AsyncStorage
 * 에도 저장하지 않는다 — `src/state/dev-auth-store.ts`가 SecureStore에만 저장/복원한다.
 * 데이터 소스(Mock/Production) 전환 UI는 항상 __DEV__ 빌드에서만 노출된다(__DEV__가 아닌
 * 빌드는 mode가 "production"으로 고정된다). 토큰 입력 UI는 __DEV__ 빌드이거나
 * EXPO_PUBLIC_ENABLE_TOKEN_SETTINGS 플래그가 켜진 빌드(예: Preview)에서 노출된다. 정식 배포
 * 전에는 이 토큰 방식 자체를 Firebase App Check / Play Integrity 같은 서버 검증 방식으로
 * 교체할 예정이다(docs/DECISIONS.md 참고).
 */
export const DEFAULT_API_BASE_URL = "https://songterview-backend.vercel.app";

export const API_BASE_URL: string = process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL;
