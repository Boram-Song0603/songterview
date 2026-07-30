import { useEffect, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, AppState, BackHandler, Linking, StyleSheet, Text, View } from "react-native";
import type { AppStateStatus } from "react-native";
import { EmptyState } from "../../src/components/EmptyState";
import { ErrorState } from "../../src/components/ErrorState";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { RecordButton } from "../../src/components/RecordButton";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { useAudioRecorder } from "../../src/hooks/useAudioRecorder";
import { ensureRecordingPermissions, prepareRecordingIfPermitted } from "../../src/services/audio-permissions";
import { triggerRecordingStartHaptic } from "../../src/services/haptics";
import { generateNoteId } from "../../src/services/note-id";
import { isQuickAutoStartRequest } from "../../src/services/quick-record";
import {
  createPendingQuickStart,
  runQuickRecordAutoStart,
  type PendingQuickStartController,
} from "../../src/services/quick-record-auto-start";
import { markRecordingSessionActive, markRecordingSessionEnded } from "../../src/state/recording-session";
import { useDevAuthState } from "../../src/state/dev-auth-store";
import { useThemeColors } from "../../src/theme/useThemeColors";
import type { RecordingType } from "../../src/types/note";
import { formatDuration, formatDurationLabel } from "../../src/utils/format";

const TYPE_LABEL: Record<RecordingType, string> = { meeting: "회의", lecture: "강의", other: "기타" };

type ScreenPhase =
  | "permission-check"
  | "permission-denied-microphone"
  | "permission-denied-notification"
  | "auth-missing"
  | "start-error"
  | "recording"
  | "reviewing";

export default function RecordActiveScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const params = useLocalSearchParams<{ type: RecordingType; quickStartRequestId?: string; autostart?: string }>();
  const type: RecordingType = params.type ?? "other";
  const quickStartRequestId = params.quickStartRequestId ?? null;
  // 빠른 녹음 gateway route(app/record/index.tsx)를 거쳐 들어왔고 autostart=true인 경우에만
  // 새 자동 시작 경로를 탄다. quickStartRequestId만 있고 autostart=false/없음이면(바로
  // songterview://record 또는 ?autostart=false로 연 경우) 유형 선택만 생략하고 기존 일반 흐름과
  // 동일하게 동작한다 — 자동 시작 로직을 중복 구현하지 않는다.
  const isQuickAutoStart = isQuickAutoStartRequest({ quickStartRequestId, autostart: params.autostart });
  const { mode, token, hydrated } = useDevAuthState();

  const { status, elapsedSeconds, start, pause, resume, stop, getLastError } = useAudioRecorder();
  const [phase, setPhase] = useState<ScreenPhase>("permission-check");
  const [reviewedDuration, setReviewedDuration] = useState(0);
  const [reviewedFileUri, setReviewedFileUri] = useState<string | null>(null);
  const [isStopping, setIsStopping] = useState(false);
  const [isNavigatingToUpload, setIsNavigatingToUpload] = useState(false);
  const startedRef = useRef(false);
  const isMountedRef = useRef(true);
  const autoStartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteIdRef = useRef<string | null>(null);
  const recordedAtRef = useRef<string | null>(null);

  // 빠른 녹음 자동 시작이 "잠금화면 해제 후 실제 foreground"인 시점까지 안전하게 기다리기 위한
  // 최신값 ref들. 감사 결과 — 기존 코드는 hydration만 끝나면 AppState를 확인하지 않고 바로
  // 시도했고, 한 번 시도(quickStartHandledRef=true)한 뒤에는 실패해도 재시도하지 않았다. 이
  // ref들은 pendingQuickStartRef의 콜백이 effect 재실행 없이도 항상 최신 값을 읽게 해준다.
  const hydratedRef = useRef(hydrated);
  const statusRef = useRef(status);
  const modeRef = useRef(mode);
  const tokenRef = useRef(token);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const pendingQuickStartRef = useRef<PendingQuickStartController | null>(null);

  // 렌더 중에는 ref.current를 갱신하지 않는다(react-hooks/refs) — 매 렌더 이후 최신값으로
  // 동기화한다. 이 ref들은 pendingQuickStartRef의 콜백이 effect 재실행 없이도 항상 최신
  // hydrated/status/mode/token을 읽게 해준다.
  useEffect(() => {
    hydratedRef.current = hydrated;
    statusRef.current = status;
    modeRef.current = mode;
    tokenRef.current = token;
  });

  const beginRecording = async () => {
    noteIdRef.current = generateNoteId();
    recordedAtRef.current = new Date().toISOString();
    setPhase("recording");
    await start();
  };

  // 이 화면이 떠 있는 동안(preparing~stopping에 해당)에는 빠른 녹음 gateway가 새 요청으로
  // 건드리지 않도록 세션을 "진행 중"으로 표시한다(요구사항 7번). 정지가 끝나 검토(reviewing)
  // 단계로 넘어가면 더 이상 "진행 중인 녹음"이 아니므로 해제한다.
  useEffect(() => {
    isMountedRef.current = true;
    markRecordingSessionActive();
    return () => {
      isMountedRef.current = false;
      markRecordingSessionEnded();
    };
  }, []);

  useEffect(() => {
    if (phase === "reviewing") {
      markRecordingSessionEnded();
    }
  }, [phase]);

  // 일반 녹음 흐름(기존 그대로) — 빠른 자동 시작 경로에서는 아래 별도 effect가 전담하므로
  // 여기서는 건너뛴다.
  useEffect(() => {
    if (isQuickAutoStart) return;
    if (startedRef.current) return;
    startedRef.current = true;

    // setState를 effect 안에서 동기적으로 호출하지 않도록(react-hooks/set-state-in-effect) 다음
    // 태스크로 한 틱 미룬다.
    const timer = setTimeout(() => {
      (async () => {
        try {
          // Mock 데이터 소스는 실제 마이크를 쓰지 않으므로 권한 확인이 필요 없다.
          if (mode !== "production") {
            await beginRecording();
            return;
          }

          // 알림 권한(Android, 백그라운드 녹음에 필요) -> 마이크 권한 순서로 확인한다.
          // 하나라도 거부되면 beginRecording()(-> prepareToRecordAsync)을 호출하지 않는다.
          const permission = await prepareRecordingIfPermitted(beginRecording);
          if (permission.kind === "denied") {
            setPhase(
              permission.reason === "notification"
                ? "permission-denied-notification"
                : "permission-denied-microphone"
            );
          }
        } catch {
          setPhase("start-error");
        }
      })();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- beginRecording은 start 참조만 캡처하며 매 렌더 재생성돼도 무방
  }, [mode, start, isQuickAutoStart]);

  // 빠른 녹음 자동 시작(요구사항 5번) — 요청을 받자마자 "처리 완료"로 표시하지 않는다. 실제로
  // AppState가 active(잠금화면 해제 후 foreground)이고 hydration·recorder idle 상태가 모두
  // 준비됐을 때만 시도하며, 아직 준비되지 않았으면 pending을 유지하다가 아래 AppState 리스너가
  // active 전환 시 다시 시도한다(잠금화면 해제 후 자동 녹음이 시작되지 않던 문제 감사 결과 반영 —
  // 기존에는 hydration만 끝나면 AppState를 확인하지 않고 바로 시도했고, 한 번 시도한 뒤에는
  // 실패해도 재시도하지 않았다).
  useEffect(() => {
    if (!isQuickAutoStart) return;

    if (pendingQuickStartRef.current) {
      // 이미 만든 controller가 있다(hydrated가 나중에 true가 돼 이 effect가 다시 실행된 경우) —
      // 새로 만들지 않고 그대로 다시 시도한다.
      pendingQuickStartRef.current.attempt();
      return;
    }

    const requestIdAtStart = quickStartRequestId;
    if (__DEV__) {
      console.log("[quick-record] 요청 수신 — pending", { requestId: requestIdAtStart });
    }

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        autoStartTimerRef.current = setTimeout(() => {
          autoStartTimerRef.current = null;
          resolve();
        }, ms);
      });

    const controller = createPendingQuickStart({
      isReady: () =>
        isMountedRef.current &&
        hydratedRef.current &&
        appStateRef.current === "active" &&
        statusRef.current === "idle" &&
        quickStartRequestId === requestIdAtStart,
      run: () => {
        if (__DEV__) {
          console.log("[quick-record] 시도 시작", {
            requestId: requestIdAtStart,
            appState: appStateRef.current,
            hydrated: hydratedRef.current,
          });
        }
        return runQuickRecordAutoStart({
          mode: modeRef.current,
          token: tokenRef.current,
          wait,
          isStillValid: () =>
            isMountedRef.current &&
            quickStartRequestId === requestIdAtStart &&
            statusRef.current === "idle" &&
            appStateRef.current === "active",
          ensurePermissions: ensureRecordingPermissions,
          start: beginRecording,
          triggerHaptic: triggerRecordingStartHaptic,
        });
      },
      onOutcome: (outcome) => {
        if (!isMountedRef.current) return;
        if (outcome.kind === "completed") {
          // beginRecording()이 이미 phase를 "recording"으로 바꿨다 — 추가로 할 일 없음.
          if (__DEV__) console.log("[quick-record] 녹음 시작 완료(consumed)", { requestId: requestIdAtStart });
          return;
        }
        if (outcome.kind === "denied") {
          if (__DEV__) {
            console.log("[quick-record] 권한 거부로 종료", { requestId: requestIdAtStart, reason: outcome.reason });
          }
          setPhase(
            outcome.reason === "notification" ? "permission-denied-notification" : "permission-denied-microphone"
          );
          return;
        }
        if (outcome.kind === "auth-missing") {
          if (__DEV__) console.log("[quick-record] 인증값 없음으로 종료", { requestId: requestIdAtStart });
          setPhase("auth-missing");
          return;
        }
        if (__DEV__) console.log("[quick-record] 오류로 종료", { requestId: requestIdAtStart });
        setPhase("start-error");
      },
    });

    pendingQuickStartRef.current = controller;
    controller.attempt();

    return () => {
      if (autoStartTimerRef.current) {
        clearTimeout(autoStartTimerRef.current);
        autoStartTimerRef.current = null;
      }
    };
    // mode/token/status는 modeRef/tokenRef/statusRef로 항상 최신값을 읽으므로 의존성에 넣지
    // 않는다 — hydrated 변화만 재시도를 유도하면 된다(AppState 변화는 아래 별도 effect가 담당).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQuickAutoStart, hydrated]);

  // AppState가 active로 바뀌면(잠금화면 해제 등으로 실제 foreground가 됨) pending 중인 빠른
  // 녹음 요청을 다시 시도한다. 이미 completed/denied로 끝난 요청은 controller 내부에서 무시된다.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      const prev = appStateRef.current;
      appStateRef.current = next;
      if (__DEV__ && prev !== next) {
        console.log("[quick-record] AppState 변경", { prev, next });
      }
      if (prev !== "active" && next === "active") {
        pendingQuickStartRef.current?.attempt();
      }
    });
    return () => subscription.remove();
  }, []);

  const confirmStop = async () => {
    if (isStopping) return; // 연속 탭 방지
    setIsStopping(true);
    try {
      const result = await stop();
      setReviewedDuration(result.durationSeconds);
      setReviewedFileUri(result.fileUri);
      setPhase("reviewing");
    } finally {
      setIsStopping(false);
    }
  };

  const askExitConfirmation = () => {
    Alert.alert("녹음을 종료할까요?", "종료하면 녹음이 멈추고 업로드 여부를 확인해요.", [
      { text: "계속 녹음", style: "cancel" },
      { text: "종료", style: "destructive", onPress: confirmStop },
    ]);
  };

  // Android 하드웨어 뒤로가기 — 녹음 중에는 실수로 나가지 않도록 확인 절차를 거친다.
  useEffect(() => {
    if (phase !== "recording") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      askExitConfirmation();
      return true; // 기본 뒤로가기 동작(화면 이탈) 막음
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- askExitConfirmation은 stop 참조만 캡처하며 매 렌더 재생성돼도 무방
  }, [phase]);

  const handleUploadStart = () => {
    if (isNavigatingToUpload) return; // 연속 탭 방지
    const noteId = noteIdRef.current;
    const recordedAt = recordedAtRef.current;
    if (!noteId || !recordedAt) return;
    setIsNavigatingToUpload(true);
    router.replace({
      pathname: "/upload/[noteId]",
      params: {
        noteId,
        type,
        durationSeconds: String(reviewedDuration),
        recordedAt,
        fileUri: reviewedFileUri ?? "",
        scenario: "success",
      },
    });
  };

  const handleReRecord = () => {
    Alert.alert("다시 녹음할까요?", "현재 녹음은 삭제되고 새 녹음이 시작됩니다.", [
      { text: "취소", style: "cancel" },
      { text: "삭제하고 다시 녹음", style: "destructive", onPress: () => router.replace("/record/type") },
    ]);
  };

  if (phase === "permission-check") {
    return (
      <ScreenContainer>
        <View style={styles.centerNotice}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  if (phase === "permission-denied-microphone") {
    return (
      <ScreenContainer>
        <View style={styles.centerNotice}>
          <ErrorState
            title="마이크 권한이 필요해요"
            description="송터뷰가 녹음하려면 마이크 접근을 허용해야 해요. 기기 설정에서 권한을 허용한 뒤 다시 시도해주세요."
          />
          <PrimaryButton label="뒤로 가기" onPress={() => router.back()} variant="secondary" fullWidth={false} />
        </View>
      </ScreenContainer>
    );
  }

  if (phase === "permission-denied-notification") {
    return (
      <ScreenContainer>
        <View style={styles.centerNotice}>
          <ErrorState
            title="알림 권한이 필요해요"
            description={
              "백그라운드 녹음을 위해 알림 권한이 필요합니다.\n휴대폰 설정에서 송터뷰 알림을 허용해주세요."
            }
          />
          <PrimaryButton label="설정 열기" onPress={() => Linking.openSettings()} fullWidth={false} />
          <PrimaryButton label="뒤로 가기" onPress={() => router.back()} variant="secondary" fullWidth={false} />
        </View>
      </ScreenContainer>
    );
  }

  if (phase === "auth-missing") {
    return (
      <ScreenContainer>
        <EmptyState
          title="개발용 인증값이 필요해요"
          description="설정 > 개발자 도구에서 인증값을 입력한 뒤 다시 시도해주세요."
          actionLabel="설정으로 이동"
          onAction={() => router.push("/settings")}
        />
      </ScreenContainer>
    );
  }

  if (phase === "start-error") {
    return (
      <ScreenContainer>
        <View style={styles.centerNotice}>
          <ErrorState
            title="녹음을 시작하지 못했어요"
            description={getLastError() ?? "잠시 후 다시 시도해주세요."}
            onRetry={() => router.replace({ pathname: "/record/active", params: { type } })}
          />
        </View>
      </ScreenContainer>
    );
  }

  if (phase === "reviewing") {
    return (
      <ScreenContainer>
        <View style={styles.reviewContainer}>
          <Text style={[styles.reviewTitle, { color: colors.text }]}>녹음이 끝났어요</Text>
          <Text style={[styles.reviewMeta, { color: colors.textMuted }]}>
            {TYPE_LABEL[type]} · {formatDurationLabel(reviewedDuration)}
          </Text>
          <Text style={[styles.reviewHint, { color: colors.textMuted }]}>
            업로드를 시작하면 전사와 요약이 자동으로 진행돼요.
          </Text>

          <View style={styles.reviewActions}>
            <PrimaryButton label="업로드 시작" onPress={handleUploadStart} loading={isNavigatingToUpload} />
            <PrimaryButton label="다시 녹음" onPress={handleReRecord} variant="secondary" />
          </View>
        </View>
      </ScreenContainer>
    );
  }

  const isPaused = status === "paused";

  return (
    <ScreenContainer>
      <View style={styles.recordingContainer}>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.dot,
              { backgroundColor: isPaused ? colors.textMuted : colors.recordActive },
            ]}
            accessibilityElementsHidden
          />
          <Text style={[styles.statusText, { color: colors.text }]} accessibilityLiveRegion="polite">
            {isPaused ? "일시정지됨" : "녹음 중"} · {TYPE_LABEL[type]}
          </Text>
        </View>

        <Text style={[styles.timer, { color: colors.text }]} accessibilityLabel={`경과 시간 ${formatDuration(elapsedSeconds)}`}>
          {formatDuration(elapsedSeconds)}
        </Text>

        <RecordButton onPress={askExitConfirmation} label="녹음 종료" variant="stop" size={100} disabled={isStopping} />

        <View style={styles.controls}>
          <PrimaryButton
            label={isPaused ? "다시 녹음" : "일시정지"}
            onPress={() => (isPaused ? resume() : pause())}
            variant="secondary"
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centerNotice: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 20 },
  recordingContainer: { flex: 1, alignItems: "center", justifyContent: "center", gap: 28 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { fontSize: 16, fontWeight: "600" },
  timer: { fontSize: 56, fontWeight: "800", fontVariant: ["tabular-nums"] },
  controls: { width: "100%", gap: 12 },
  reviewContainer: { flex: 1, justifyContent: "center", gap: 8 },
  reviewTitle: { fontSize: 22, fontWeight: "800" },
  reviewMeta: { fontSize: 15 },
  reviewHint: { fontSize: 13, marginBottom: 16 },
  reviewActions: { gap: 12, marginTop: 8 },
});
