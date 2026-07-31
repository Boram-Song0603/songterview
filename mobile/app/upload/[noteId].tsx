import { useMemo, useState } from "react";
import { MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { ErrorState } from "../../src/components/ErrorState";
import { OfflineBanner } from "../../src/components/OfflineBanner";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { useMockProcessingRun } from "../../src/hooks/useMockProcessingRun";
import { useRealProcessingRun } from "../../src/hooks/useRealProcessingRun";
import { addMockNote, pickPlaceholderTitle } from "../../src/mocks/mock-notes-data";
import { useDevAuthState } from "../../src/state/dev-auth-store";
import { useThemeColors } from "../../src/theme/useThemeColors";
import type { NoteDetail, ProcessingError, ProcessingStage, RecordingType } from "../../src/types/note";
import {
  PROCESSING_STAGE_DESCRIPTION,
  PROCESSING_STAGE_DONE_LABEL,
  PROCESSING_STAGE_FAIL_LABEL,
  PROCESSING_STAGE_IN_PROGRESS_LABEL,
  PROCESSING_STAGE_ORDER,
  PROCESSING_STAGE_PENDING_LABEL,
  type ProcessingScenario,
} from "../../src/types/processing";
import { formatDurationLabel } from "../../src/utils/format";

const TYPE_LABEL: Record<RecordingType, string> = { meeting: "회의", lecture: "강의", other: "기타" };

function buildPlaceholderNote(noteId: string, type: RecordingType, durationSeconds: number): NoteDetail {
  return {
    id: noteId,
    title: pickPlaceholderTitle(type),
    recordedAt: new Date().toISOString(),
    contentType: type,
    durationSeconds,
    status: "done",
    // 실제 연동 전이라 요약/핵심 포인트가 진짜로 없다 — 개발 빌드에서만 그 사정을 설명하고,
    // 정식 빌드에서는 화면의 일반 빈 상태 문구("핵심 포인트가 없어요" 등)가 대신 보이게 둔다.
    summary: __DEV__
      ? "이 회의록은 UI 프로토타입 흐름에서 만들어진 예시입니다. 실제 전사·요약 내용은 백엔드 연동 후 채워집니다."
      : "요약을 준비하고 있어요.",
    keyPoints: __DEV__ ? ["실제 연동 전이라 예시 데이터입니다."] : [],
    decisions: [],
    actionItems: [],
    transcript: "",
    notionUrl: "https://app.notion.com/mock/" + noteId,
    wikiExportStatus: "pending",
    error: null,
  };
}

type RowStatus = "pending" | "current" | "done" | "failed";

function rowIndicatorColor(status: RowStatus, colors: ReturnType<typeof useThemeColors>): string {
  if (status === "done") return colors.success;
  if (status === "failed") return colors.danger;
  if (status === "current") return colors.primary;
  return colors.border;
}

type TimelineProps = {
  type: RecordingType;
  durationSeconds: number;
  stage: ProcessingStage;
  error: ProcessingError | null;
  isOffline: boolean;
  /** 서버 처리 실패가 아니라, 상태 조회(GET /api/notes/:id)만 일시적으로 안 되는 상태다.
   * stage는 마지막으로 확인된 값을 그대로 보여주고, 이 값이 true인 동안 별도 안내를 덧붙인다. */
  connectionIssue: boolean;
  completedStages: ProcessingStage[];
  onRetry: () => void;
  /** "다시 확인" 버튼 — GET /api/notes/:id 조회만 즉시 다시 시도한다(재처리 아님). */
  onCheckNow: () => void;
  onViewNote: () => void;
  isRetrying: boolean;
};

/** 홈/목록/상세와 마찬가지로 실제(useRealProcessingRun)/목(useMockProcessingRun) 두 훅의 결과를
 * 공통 UI로 그린다 — 두 훅을 한 컴포넌트에서 동시에 호출하지 않도록(Mock 모드에서 실제 API를
 * 부르지 않기 위해) 상위에서 완전히 다른 컴포넌트로 분기하고, 이 컴포넌트는 순수 표시만 한다. */
function ProcessingTimelineView({
  type,
  durationSeconds,
  stage,
  error,
  isOffline,
  connectionIssue,
  completedStages,
  onRetry,
  onCheckNow,
  onViewNote,
  isRetrying,
}: TimelineProps) {
  const colors = useThemeColors();

  const visibleStages = useMemo(() => PROCESSING_STAGE_ORDER.filter((s) => s !== "done"), []);
  const failedStage = useMemo(
    () => (stage === "error" ? visibleStages.find((s) => !completedStages.includes(s)) : undefined),
    [stage, completedStages, visibleStages]
  );

  const heading = stage === "done" ? "회의록 준비 완료" : stage === "error" ? "처리 중 문제가 발생했어요" : "회의록 준비 중";

  return (
    <ScreenContainer scroll>
      <Text style={[styles.heading, { color: colors.text }]}>{heading}</Text>
      <Text style={[styles.subheading, { color: colors.textMuted }]}>
        {TYPE_LABEL[type]} · {formatDurationLabel(durationSeconds)} 녹음
      </Text>

      {isOffline ? (
        <View style={styles.section}>
          <OfflineBanner onRetry={onRetry} />
        </View>
      ) : (
        <View style={styles.timeline}>
          {visibleStages.map((s) => {
            const rowStatus: RowStatus = completedStages.includes(s)
              ? "done"
              : s === failedStage
                ? "failed"
                : stage === s
                  ? "current"
                  : "pending";

            const label =
              rowStatus === "done"
                ? PROCESSING_STAGE_DONE_LABEL[s]
                : rowStatus === "failed"
                  ? PROCESSING_STAGE_FAIL_LABEL[s]
                  : rowStatus === "current"
                    ? PROCESSING_STAGE_IN_PROGRESS_LABEL[s]
                    : PROCESSING_STAGE_PENDING_LABEL;

            return (
              <View key={s} style={styles.timelineRow}>
                <View style={styles.timelineIndicator}>
                  {rowStatus === "current" ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : rowStatus === "done" ? (
                    <MaterialIcons name="check-circle" size={22} color={colors.success} />
                  ) : rowStatus === "failed" ? (
                    <MaterialIcons name="cancel" size={22} color={colors.danger} />
                  ) : (
                    <View style={[styles.pendingDot, { backgroundColor: rowIndicatorColor(rowStatus, colors) }]} />
                  )}
                </View>
                <View style={styles.timelineText}>
                  <Text
                    style={[
                      styles.timelineLabel,
                      {
                        color:
                          rowStatus === "pending" ? colors.textMuted : rowStatus === "failed" ? colors.danger : colors.text,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                  {rowStatus === "current" ? (
                    <Text style={[styles.timelineDescription, { color: colors.textMuted }]}>
                      {PROCESSING_STAGE_DESCRIPTION[s]}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {stage !== "error" && connectionIssue ? (
        <View style={styles.section}>
          <View
            style={[styles.connectionBanner, { backgroundColor: colors.warningSurface }]}
            accessibilityRole="alert"
            accessibilityLabel="처리 상태를 다시 확인하고 있어요"
          >
            <Text style={[styles.connectionTitle, { color: colors.warning }]}>처리 상태를 다시 확인하고 있어요</Text>
            <Text style={[styles.connectionDescription, { color: colors.text }]}>
              서버의 전사·요약 작업은 계속 진행될 수 있습니다.{"\n"}네트워크가 연결되면 자동으로 다시 확인합니다.
            </Text>
            <View style={styles.action}>
              <PrimaryButton label="다시 확인" onPress={onCheckNow} variant="secondary" fullWidth={false} />
            </View>
          </View>
        </View>
      ) : null}

      {stage === "error" && error ? (
        <View style={styles.section}>
          <ErrorState
            title="처리 중 문제가 발생했어요"
            description={`${error.message}\n(오류 코드: ${error.code})`}
            onRetry={error.retryable ? onRetry : undefined}
            retryLabel={isRetrying ? "재시도 중…" : "다시 시도"}
          />
        </View>
      ) : null}

      {stage === "done" ? (
        <View style={styles.section}>
          <PrimaryButton label="회의록 보기" onPress={onViewNote} />
        </View>
      ) : null}
    </ScreenContainer>
  );
}

/** Production 데이터 소스 — 실제 업로드/처리/폴링 흐름. */
function RealUploadStatusView({
  noteId,
  type,
  durationSeconds,
  fileUri,
  recordedAt,
}: {
  noteId: string;
  type: RecordingType;
  durationSeconds: number;
  fileUri: string | null;
  recordedAt: string;
}) {
  const router = useRouter();
  const [isRetrying, setIsRetrying] = useState(false);
  const { state, retry, checkNow } = useRealProcessingRun({ noteId, fileUri, recordedAt, durationSeconds });

  const handleRetry = async () => {
    if (isRetrying) return; // 연속 탭 방지
    setIsRetrying(true);
    try {
      await retry();
    } finally {
      setIsRetrying(false);
    }
  };

  const handleViewNote = () => {
    router.replace(`/notes/${noteId}`);
  };

  return (
    <ProcessingTimelineView
      type={type}
      durationSeconds={durationSeconds}
      stage={state.stage}
      error={state.error}
      isOffline={state.isOffline}
      connectionIssue={state.connectionIssue}
      completedStages={state.completedStages}
      onRetry={handleRetry}
      onCheckNow={checkNow}
      onViewNote={handleViewNote}
      isRetrying={isRetrying}
    />
  );
}

/** Mock 데이터 소스 — 기존 목업 처리 흐름을 그대로 유지한다. */
function MockUploadStatusView({
  noteId,
  type,
  durationSeconds,
  scenario,
}: {
  noteId: string;
  type: RecordingType;
  durationSeconds: number;
  scenario: ProcessingScenario;
}) {
  const router = useRouter();
  const { state, retry, advanceForTesting } = useMockProcessingRun(scenario);
  const colors = useThemeColors();

  const handleViewNote = () => {
    addMockNote(buildPlaceholderNote(noteId, type, durationSeconds));
    router.replace(`/notes/${noteId}`);
  };

  return (
    <View style={{ flex: 1 }}>
      <ProcessingTimelineView
        type={type}
        durationSeconds={durationSeconds}
        stage={state.stage}
        error={state.error}
        isOffline={state.isOffline}
        connectionIssue={false}
        completedStages={state.completedStages}
        onRetry={retry}
        onCheckNow={() => {}}
        onViewNote={handleViewNote}
        isRetrying={false}
      />
      {__DEV__ ? (
        <View style={[styles.devPanel, { borderColor: colors.border }]}>
          <Text style={[styles.devLabel, { color: colors.textMuted }]}>테스트용 컨트롤</Text>
          <View style={styles.devButtons}>
            <PrimaryButton
              label="다음 단계로"
              onPress={advanceForTesting}
              variant="secondary"
              fullWidth={false}
              disabled={state.stage === "done" || state.stage === "error"}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default function UploadStatusScreen() {
  const { mode } = useDevAuthState();
  const params = useLocalSearchParams<{
    noteId: string;
    type?: RecordingType;
    durationSeconds?: string;
    scenario?: ProcessingScenario;
    recordedAt?: string;
    fileUri?: string;
  }>();

  const noteId = params.noteId;
  const type: RecordingType = params.type ?? "meeting";
  const durationSeconds = Number(params.durationSeconds ?? 0);

  if (mode === "production") {
    return (
      <RealUploadStatusView
        noteId={noteId}
        type={type}
        durationSeconds={durationSeconds}
        fileUri={params.fileUri || null}
        recordedAt={params.recordedAt ?? new Date().toISOString()}
      />
    );
  }

  return (
    <MockUploadStatusView
      noteId={noteId}
      type={type}
      durationSeconds={durationSeconds}
      scenario={params.scenario ?? "success"}
    />
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 20, fontWeight: "800", marginBottom: 4 },
  subheading: { fontSize: 14, marginBottom: 24 },
  timeline: { gap: 18, marginBottom: 8 },
  timelineRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  timelineIndicator: { width: 22, height: 22, alignItems: "center", justifyContent: "center", marginTop: 1 },
  pendingDot: { width: 12, height: 12, borderRadius: 6 },
  timelineText: { flex: 1, gap: 2 },
  timelineLabel: { fontSize: 15, fontWeight: "600" },
  timelineDescription: { fontSize: 12, lineHeight: 16 },
  section: { marginTop: 24, gap: 12 },
  connectionBanner: { borderRadius: 14, padding: 20, alignItems: "center", gap: 8 },
  connectionTitle: { fontSize: 15, fontWeight: "700", textAlign: "center" },
  connectionDescription: { fontSize: 13, textAlign: "center", lineHeight: 18 },
  action: { marginTop: 8 },
  devPanel: { marginTop: 32, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, gap: 8 },
  devLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  devButtons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
