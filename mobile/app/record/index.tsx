import { useEffect, useRef } from "react";
import { usePathname, useLocalSearchParams, useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { generateQuickStartRequestId } from "../../src/services/note-id";
import { parseAutoStart, QUICK_RECORD_DEFAULT_TYPE, shouldConsumeAutoStartRequest } from "../../src/services/quick-record";
import { isRecordingSessionActive } from "../../src/state/recording-session";

/**
 * 빠른 녹음(App Shortcut/딥링크) 전용 gateway route. `songterview://record`(+ `?autostart=...`)
 * 로 들어오는 모든 실행이 여기로 온다. 유형 선택 화면을 거치지 않고 곧바로 실제 녹음 화면
 * (record/active)으로 보낸다 — 이 화면 자체는 아무것도 그리지 않고 항상 즉시 다른 곳으로
 * 이동한다.
 *
 * 별도의 커스텀 Linking 리스너를 두지 않는다 — Expo Router의 파일 기반 라우팅이 cold start와
 * foreground 딥링크를 이미 처리하므로, 같은 URL이 다시 열릴 때마다 이 컴포넌트가 새로 mount되어
 * 아래 effect가 매번 새로 실행된다(감사 결과 참고).
 */
export default function RecordGatewayScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useLocalSearchParams<{ autostart?: string }>();
  const handledRef = useRef(false);

  useEffect(() => {
    // 이 마운트에서 이미 처리했다면 다시 처리하지 않는다(Fast Refresh 등으로 effect가 다시
    // 실행되는 경우를 대비한 방어 — 이 화면은 매 실행마다 새로 mount되므로 보통은 불필요하지만
    // 안전하게 둔다).
    if (handledRef.current) return;
    handledRef.current = true;

    // 잠금화면 해제 후 자동 녹음 실패 진단용 — initial URL "존재 여부"만 boolean으로 남긴다
    // (URL 문자열 자체에는 secret이 없지만, 요구사항에 따라 값 자체는 로그에 남기지 않는다).
    // Expo Router 자신도 내부적으로 같은 값을 읽어 라우팅하므로, 여기서 한 번 더 읽어도 그
    // 처리에 영향을 주지 않는다(소비되는 큐가 아니라 프로세스를 시작시킨 값의 단순 조회).
    if (__DEV__) {
      Linking.getInitialURL()
        .then((initialUrl) => {
          console.log("[quick-record] gateway 진입", {
            pathname,
            hasInitialUrl: initialUrl !== null,
            autostartParam: params.autostart ?? null,
          });
        })
        .catch(() => {
          // 진단 로그 실패가 실제 흐름에 영향을 주면 안 된다.
        });
    }

    const leaveWithoutDisturbing = () => {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/");
      }
    };

    // 이미 진행 중인 녹음 세션이 있으면 절대 건드리지 않는다(요구사항 7번) — noteId/파일 URI/
    // 녹음 상태 무엇도 새로 만들거나 덮어쓰지 않고, 그 화면이 계속 앞에 보이도록 그대로
    // 돌아간다.
    if (isRecordingSessionActive()) {
      if (__DEV__) console.log("[quick-record] 이미 진행 중인 세션 있음 — gateway 무시");
      leaveWithoutDisturbing();
      return;
    }

    const autostart = parseAutoStart(params.autostart);

    // autostart=true 요청만 중복 전달 여부를 확인한다(요구사항 8번). autostart=false/없음은
    // "녹음 화면만 열기"일 뿐이라 매번 그대로 처리해도 안전하다 — 동일 URL을 나중에 다시 열면
    // 새로운 정상 요청으로 허용한다(영구 차단 아님).
    if (autostart && !shouldConsumeAutoStartRequest()) {
      if (__DEV__) console.log("[quick-record] dedupe로 무시됨(중복 전달)");
      leaveWithoutDisturbing();
      return;
    }

    const quickStartRequestId = generateQuickStartRequestId();
    if (__DEV__) {
      console.log("[quick-record] active 화면으로 전달", { autostart, requestId: quickStartRequestId });
    }

    // 외부 URL의 autostart 외 파라미터(type, token, dataSource, noteId 등)는 절대 읽지 않는다
    // (요구사항 — 외부 입력을 신뢰하지 않음). 빠른 녹음 기본 유형은 항상 내부 상수를 쓴다.
    router.replace({
      pathname: "/record/active",
      params: {
        type: QUICK_RECORD_DEFAULT_TYPE,
        quickStartRequestId,
        autostart: autostart ? "true" : "false",
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathname은 진단 로그 전용이며 이 effect의 실제 분기 로직에 영향을 주지 않는다
  }, [params.autostart, router]);

  return null;
}
