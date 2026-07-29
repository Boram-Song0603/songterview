import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";

/**
 * "송터뷰" 데이터 소스 선택 + 개발용 인증값(Device Access Token) 상태.
 *
 * 이 값은 expo-secure-store(Android Keystore로 암호화)에 영구 저장한다 — 매번 다시 입력하지
 * 않아도 되는 사용 편의를 위한 것이다. 여전히 **개발용** 인증 방식이며, 정식 출시 전에는 이
 * 방식 자체를 Firebase App Check / Play Integrity 같은 서버 검증 방식으로 교체할 예정이다
 * (docs/DECISIONS.md 참고).
 *
 * - 코드, .env, AsyncStorage, 로그 어디에도 이 값을 두지 않는다 — SecureStore에만 저장한다.
 * - `requireAuthentication`은 의도적으로 false로 둔다(앱을 열 때마다 생체 인증을 요구하지
 *   않기 위함 — 사용자 지시).
 * - 이 값을 console에 출력하는 코드를 추가하지 않는다.
 */
export type DataSourceMode = "mock" | "production";

type DevAuthState = {
  mode: DataSourceMode;
  token: string;
  /** SecureStore에서 복원이 끝났는지. false인 동안은 Production API를 호출하지 않는다. */
  hydrated: boolean;
  /** 최근 SecureStore 읽기/쓰기 실패 사유(사용자에게 보여줄 짧은 문구). 토큰 값 자체는 없다. */
  persistError: string | null;
};

const TOKEN_KEY = "songterview.devAccessToken";
const MODE_KEY = "songterview.dataSource";
const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = { requireAuthentication: false };

/**
 * __DEV__가 아닌 빌드(Preview/Production release JS)에서는 데이터 소스 전환 UI 자체가
 * settings.tsx에서 렌더링되지 않으므로(요구사항: 데이터 소스 전환은 __DEV__ 전용), mode를
 * 처음부터 "production"으로 고정한다 — 그 결과 이 상태를 읽는 모든 화면/훅(recording, upload,
 * quick-record, notes repository 등)이 별도 수정 없이 항상 Production을 사용하게 된다.
 */
let state: DevAuthState = { mode: __DEV__ ? "mock" : "production", token: "", hydrated: false, persistError: null };
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function setState(patch: Partial<DevAuthState>): void {
  state = { ...state, ...patch };
  emit();
}

export function getDevAuthState(): DevAuthState {
  return state;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 화면에서 현재 모드/토큰/hydration 상태가 바뀔 때마다 다시 렌더링하기 위한 훅. */
export function useDevAuthState(): DevAuthState {
  return useSyncExternalStore(subscribe, getDevAuthState, getDevAuthState);
}

function isDataSourceMode(value: string | null): value is DataSourceMode {
  return value === "mock" || value === "production";
}

/**
 * Device Access Token은 항상 공백 문자가 없는 hex 문자열이다(`openssl rand -hex 32`). 클립보드
 * 붙여넣기 등으로 앞뒤 공백/개행이 섞여 들어오면 Authorization 헤더 값이 깨지므로 저장 시점에
 * 모든 공백 문자를 제거한다.
 */
function sanitizeToken(token: string): string {
  return token.replace(/\s+/g, "");
}

let hydrationStarted = false;

/** 앱 시작 시 한 번만 SecureStore에서 복원한다(`app/_layout.tsx`에서 이 모듈을 import해 즉시 시작). */
export async function hydrateDevAuthState(): Promise<void> {
  if (hydrationStarted) return;
  hydrationStarted = true;

  try {
    const [storedToken, storedMode] = await Promise.all([
      SecureStore.getItemAsync(TOKEN_KEY, SECURE_STORE_OPTIONS),
      SecureStore.getItemAsync(MODE_KEY, SECURE_STORE_OPTIONS),
    ]);
    setState({
      token: storedToken ? sanitizeToken(storedToken) : "",
      // __DEV__가 아니면 저장된 값과 무관하게 항상 production — 위 초기 state와 동일한 이유.
      mode: __DEV__ ? (isDataSourceMode(storedMode) ? storedMode : "mock") : "production",
      hydrated: true,
      persistError: null,
    });
  } catch {
    // 복원 실패해도 앱이 죽지 않는다 — Mock으로 계속 쓸 수 있고, 사용자에게는 짧은 안내만 남긴다.
    setState({
      hydrated: true,
      persistError: "저장된 설정을 불러오지 못했어요. 다시 입력해주세요.",
    });
  }
}

export function setDataSourceMode(mode: DataSourceMode): void {
  // 데이터 소스 전환 UI는 __DEV__ 빌드에서만 렌더링되지만, 상태 계층에서도 한 번 더 막아
  // Preview/Production 빌드에서는 어떤 경로로도 Mock으로 전환될 수 없게 한다.
  if (!__DEV__) return;
  setState({ mode, persistError: null });
  SecureStore.setItemAsync(MODE_KEY, mode, SECURE_STORE_OPTIONS).catch(() => {
    setState({ persistError: "데이터 소스 설정을 기기에 저장하지 못했어요." });
  });
}

/**
 * 빈 문자열을 저장하면 SecureStore 항목 자체를 삭제한다. 저장/삭제가 실패해도 이번 세션에서는
 * 방금 입력한 값을 계속 쓸 수 있도록 메모리 상태는 낙관적으로 먼저 갱신하고, 실패 사실만 별도로
 * 알린다("저장 실패 시 앱이 죽지 않고 사용자에게 오류 표시").
 */
export function setDevAccessToken(rawToken: string): void {
  const token = sanitizeToken(rawToken);
  setState({ token, persistError: null });

  const persist = token
    ? SecureStore.setItemAsync(TOKEN_KEY, token, SECURE_STORE_OPTIONS)
    : SecureStore.deleteItemAsync(TOKEN_KEY, SECURE_STORE_OPTIONS);

  persist.catch(() => {
    setState({
      persistError: "인증값을 기기에 저장하지 못했어요. 앱을 다시 열면 사라질 수 있어요.",
    });
  });
}

/** 설정 화면의 "저장된 인증값 삭제" 버튼에서 사용한다. */
export function clearDevAccessToken(): void {
  setDevAccessToken("");
}
