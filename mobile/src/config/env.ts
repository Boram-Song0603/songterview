/**
 * Backend URL은 비밀값이 아니므로 코드 기본값으로 둔다. EXPO_PUBLIC_API_BASE_URL 환경변수가
 * 있으면 그 값이 우선한다(빌드 시점에 번들에 포함되는 공개 값 — 여기에는 절대 비밀값(API 키,
 * 토큰)을 넣지 않는다).
 *
 * 개발용 인증값(Device Access Token)은 이 파일에도, 다른 어떤 모바일 코드/파일/AsyncStorage
 * 에도 저장하지 않는다. 개발 조회 검증(이번 단계에서 연결한 Mock/Production 데이터 소스 전환)은
 * 설정 화면(__DEV__ 전용 개발자 도구)에서 입력한 값을 `src/state/dev-auth-store.ts`의 메모리
 * 상태로만 보관하며, 앱 재시작·개발 서버 재연결 시 사라진다. 정식 배포 전에는 이 메모리 토큰
 * 방식 자체를 Firebase App Check / Play Integrity 같은 서버 검증 방식으로 교체할 예정이다
 * (docs/DECISIONS.md 참고).
 */
export const DEFAULT_API_BASE_URL = "https://songterview-backend.vercel.app";

export const API_BASE_URL: string = process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL;
