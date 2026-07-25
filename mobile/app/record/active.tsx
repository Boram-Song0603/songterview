import { useEffect, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, BackHandler, Linking, StyleSheet, Text, View } from "react-native";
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
import { runQuickRecordAutoStart } from "../../src/services/quick-record-auto-start";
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
  const quickStartHandledRef = useRef(false);
  const isMountedRef = useRef(true);
  const autoStartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteIdRef = useRef<string | null>(null);
  const recordedAtRef = useRef<string | null>(null);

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

  // 빠른 녹음 자동 시작(요구사항 5번) — hydration이 끝날 때까지는 시도하지 않고, 끝나면 이
  // effect가 다시 실행되어 이어간다(quickStartHandledRef로 이 마운트에서 실제 시도는 한 번만).
  useEffect(() => {
    if (!isQuickAutoStart) return;
    if (!hydrated) return;
    if (quickStartHandledRef.current) return;
    quickStartHandledRef.current = true;

    const requestIdAtStart = quickStartRequestId;
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        autoStartTimerRef.current = setTimeout(() => {
          autoStartTimerRef.current = null;
          resolve();
        }, ms);
      });

    runQuickRecordAutoStart({
      mode,
      token,
      wait,
      isStillValid: () =>
        isMountedRef.current && quickStartRequestId === requestIdAtStart && status === "idle",
      ensurePermissions: ensureRecordingPermissions,
      start: beginRecording,
      triggerHaptic: triggerRecordingStartHaptic,
    })
      .then((outcome) => {
        if (!isMountedRef.current) return;
        if (outcome.kind === "denied") {
          setPhase(
            outcome.reason === "notification" ? "permission-denied-notification" : "permission-denied-microphone"
          );
        } else if (outcome.kind === "auth-missing") {
          setPhase("auth-missing");
        }
        // "started"는 beginRecording()이 이미 phase를 "recording"으로 바꿨고, "cancelled"는
        // 화면을 벗어났거나 상태가 바뀐 경우라 추가로 할 일이 없다.
      })
      .catch(() => {
        if (isMountedRef.current) setPhase("start-error");
      });

    return () => {
      if (autoStartTimerRef.current) {
        clearTimeout(autoStartTimerRef.current);
        autoStartTimerRef.current = null;
      }
    };
    // mode/token/status/quickStartRequestId/beginRecording은 quickStartHandledRef 가드로 이
    // 마운트에서 최초 1회만 실제로 쓰인다 — hydrated 변화만 재시도를 유도해야 하므로 의도적으로 뺐다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQuickAutoStart, hydrated]);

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
