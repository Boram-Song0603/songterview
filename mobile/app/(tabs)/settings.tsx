import { useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { API_BASE_URL } from "../../src/config/env";
import { MOCK_NOTES } from "../../src/mocks/mock-notes-data";
import { apiGet } from "../../src/services/api-client";
import { describeRepositoryError } from "../../src/services/api-errors";
import { checkBackendHealth, type HealthCheckResult } from "../../src/services/health-check";
import { apiNotesListResponseSchema } from "../../src/services/note-mapping";
import {
  clearDevAccessToken,
  setDataSourceMode,
  setDevAccessToken,
  useDevAuthState,
  type DataSourceMode,
} from "../../src/state/dev-auth-store";
import { useThemeColors } from "../../src/theme/useThemeColors";

type ConnectionCheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok"; message: string }
  | { status: "failed"; message: string };

/** /api/health 자체 실패 사유를 화면 문구로 변환한다 — 응답 상세(configured 여부 등)는 노출하지 않는다. */
function describeHealthFailure(reason: Exclude<HealthCheckResult, { ok: true }>["reason"]): string {
  switch (reason) {
    case "network":
    case "timeout":
      return "서버에 연결할 수 없습니다.";
    case "server":
      return "서버 처리 중 오류가 발생했습니다.";
    default:
      return "서버 연결 상태를 확인할 수 없습니다.";
  }
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const colors = useThemeColors();
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

function DevLink({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        styles.devLink,
        { backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text style={[styles.devLinkText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function ModeChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`데이터 소스: ${label}`}
      accessibilityState={{ selected: active }}
      hitSlop={8}
      style={[
        styles.modeChip,
        {
          backgroundColor: active ? colors.primarySurface : colors.surface,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <Text style={[styles.modeChipText, { color: active ? colors.primary : colors.textMuted }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * 개발용 인증값 입력/표시 블록. 이미 저장된 값이 있으면 실제 값은 절대 다시 보여주지 않고
 * "인증값 저장됨" 상태만 보여준다("변경"을 눌러야 새 입력 필드가 열린다).
 */
function TokenSection({ hasToken }: { hasToken: boolean }) {
  const colors = useThemeColors();
  const [isEditing, setIsEditing] = useState(!hasToken);
  const [draft, setDraft] = useState("");

  const handleSave = () => {
    if (!draft.trim()) return;
    setDevAccessToken(draft);
    setDraft("");
    setIsEditing(false);
  };

  const handleCancel = () => {
    setDraft("");
    setIsEditing(false);
  };

  const handleClear = () => {
    clearDevAccessToken();
    setDraft("");
    setIsEditing(true);
  };

  if (!isEditing) {
    return (
      <View style={styles.tokenBlock}>
        <Text style={[styles.tokenLabel, { color: colors.text }]}>개발용 인증값 (Device Access Token)</Text>
        <Text style={[styles.hint, { color: colors.success }]}>인증값 저장됨</Text>
        <View style={styles.tokenActionRow}>
          <PrimaryButton label="변경" onPress={() => setIsEditing(true)} variant="secondary" fullWidth={false} />
          <PrimaryButton label="삭제" onPress={handleClear} variant="danger" fullWidth={false} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.tokenBlock}>
      <Text style={[styles.tokenLabel, { color: colors.text }]}>개발용 인증값 (Device Access Token)</Text>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder="인증값 입력"
        placeholderTextColor={colors.textMuted}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        textContentType="none"
        style={[styles.tokenInput, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
      />
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        이 값은 기기에 암호화되어 저장돼요(Android Keystore, expo-secure-store). 코드·로그·다른
        저장소 어디에도 남지 않아요. 정식 배포 전에는 Firebase App Check / Play Integrity 같은
        서버 검증 방식으로 교체할 예정이에요.
      </Text>
      <View style={styles.tokenActionRow}>
        <PrimaryButton label="저장" onPress={handleSave} variant="primary" fullWidth={false} disabled={!draft.trim()} />
        {hasToken ? <PrimaryButton label="취소" onPress={handleCancel} variant="secondary" fullWidth={false} /> : null}
      </View>
      {!hasToken ? (
        <Text style={[styles.hint, { color: colors.warning }]}>
          인증값이 없어서 Production 데이터를 불러올 수 없어요. 값을 입력하고 저장해주세요.
        </Text>
      ) : null}
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const firstNoteId = MOCK_NOTES[0]?.id ?? "note-1";
  const { mode, token, hydrated, persistError } = useDevAuthState();
  const [connectionCheck, setConnectionCheck] = useState<ConnectionCheckState>({ status: "idle" });

  /**
   * 2단계 연결 확인: (1) GET /api/health(무인증) → 서버 자체가 떠 있는지. (2) Production
   * 모드이고 토큰이 있으면 GET /api/notes?limit=1까지 호출해 인증과 응답 매핑이 실제로
   * 동작하는지 확인한다. 토큰/Authorization 헤더/응답 원문은 어디에도 출력하지 않는다.
   */
  const runConnectionCheck = async () => {
    setConnectionCheck({ status: "checking" });

    const health = await checkBackendHealth();
    if (!health.ok) {
      setConnectionCheck({ status: "failed", message: describeHealthFailure(health.reason) });
      return;
    }

    if (mode !== "production" || !token) {
      setConnectionCheck({ status: "ok", message: "서버 연결 정상" });
      return;
    }

    try {
      await apiGet("/api/notes?limit=1", (json) => apiNotesListResponseSchema.parse(json));
      setConnectionCheck({ status: "ok", message: "서버 및 인증 연결 정상" });
    } catch (err) {
      setConnectionCheck({ status: "failed", message: describeRepositoryError(err).description });
    }
  };

  const handleModeChange = (next: DataSourceMode) => {
    setDataSourceMode(next);
  };

  return (
    <ScreenContainer scroll>
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>백엔드 연결</Text>
        <InfoRow label="서버 주소" value={API_BASE_URL} />
        <InfoRow label="앱 인증" value="개발 모드 — 실제 배포 시 보안 인증 연결 예정" />
        <View style={styles.healthRow}>
          <PrimaryButton
            label={connectionCheck.status === "checking" ? "확인 중…" : "서버 연결 확인"}
            onPress={runConnectionCheck}
            variant="secondary"
            loading={connectionCheck.status === "checking"}
            fullWidth={false}
          />
          {connectionCheck.status === "ok" ? (
            <Text style={[styles.healthText, { color: colors.success }]}>{connectionCheck.message}</Text>
          ) : connectionCheck.status === "failed" ? (
            <Text style={[styles.healthText, { color: colors.danger }]}>{connectionCheck.message}</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>앱 정보</Text>
        <InfoRow label="이름" value="송터뷰" />
        <InfoRow label="버전" value="0.1.0 (프로토타입)" />
      </View>

      {/* 데이터 소스 전환과 개발용 인증값 입력은 __DEV__ 빌드에서만 노출한다(요구사항). */}
      {__DEV__ ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>개발자 도구 — 데이터 소스</Text>

          {!hydrated ? (
            <View style={styles.hydratingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={[styles.hint, { color: colors.textMuted }]}>저장된 설정을 불러오는 중…</Text>
            </View>
          ) : (
            <>
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                아래에서 고른 데이터 소스로 홈·회의록 목록·상세 화면이 조회돼요. 기본값은 Mock이에요.
              </Text>
              <View style={styles.modeRow}>
                <ModeChip label="Mock" active={mode === "mock"} onPress={() => handleModeChange("mock")} />
                <ModeChip
                  label="Production"
                  active={mode === "production"}
                  onPress={() => handleModeChange("production")}
                />
              </View>

              {mode === "production" ? <TokenSection hasToken={Boolean(token)} /> : null}

              {persistError ? (
                <Text style={[styles.hint, { color: colors.danger, marginTop: 4 }]}>{persistError}</Text>
              ) : null}
            </>
          )}
        </View>
      ) : null}

      {/*
       * 기기 접근 토큰 입력·저장·삭제 UI는 데이터 소스 전환 UI와 별개 조건으로 노출한다.
       * __DEV__ 빌드는 위 "개발자 도구 — 데이터 소스" 블록에 이미 TokenSection이 포함돼
       * 있으므로 여기서는 렌더링하지 않는다(중복 방지). __DEV__가 아닌 빌드(Preview 등)에서는
       * EXPO_PUBLIC_ENABLE_TOKEN_SETTINGS 플래그가 켜져 있을 때만 노출한다 — 이 빌드들은 mode가
       * 항상 "production"으로 고정돼 있으므로(dev-auth-store.ts) 토큰 입력이 유일한 설정 항목이다.
       */}
      {!__DEV__ && process.env.EXPO_PUBLIC_ENABLE_TOKEN_SETTINGS === "true" ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>백엔드 인증 — 기기 접근 토큰</Text>
          {!hydrated ? (
            <View style={styles.hydratingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={[styles.hint, { color: colors.textMuted }]}>저장된 인증값을 불러오는 중…</Text>
            </View>
          ) : (
            <>
              <TokenSection hasToken={Boolean(token)} />
              {persistError ? (
                <Text style={[styles.hint, { color: colors.danger, marginTop: 4 }]}>{persistError}</Text>
              ) : null}
            </>
          )}
        </View>
      ) : null}

      {/* 개발자 도구는 실제 배포 빌드에서는 노출되지 않아야 하므로 __DEV__일 때만 렌더링한다. */}
      {__DEV__ ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>개발자 도구 — 화면 상태 미리보기</Text>
          <Text style={[styles.hint, { color: colors.textMuted, marginBottom: 8 }]}>
            아래 버튼으로 각 화면의 불러오는 중/완료/오류/표시할 내용 없음/오프라인 상태를 바로
            확인할 수 있어요.
          </Text>

          <DevLink label="회의록 목록 — 빈 상태 보기" onPress={() => router.push("/notes?empty=1")} />
          <DevLink label="회의록 목록 — 오류 상태 보기" onPress={() => router.push("/notes?error=1")} />
          <DevLink label="회의록 목록 — 오프라인 상태 보기" onPress={() => router.push("/notes?offline=1")} />
          <DevLink label="회의록 상세 화면 보기" onPress={() => router.push(`/notes/${firstNoteId}`)} />
          <DevLink
            label="처리 흐름 — 성공 시나리오"
            onPress={() =>
              router.push({
                pathname: "/upload/[noteId]",
                params: { noteId: "demo-success", type: "meeting", durationSeconds: "125", scenario: "success" },
              })
            }
          />
          <DevLink
            label="처리 흐름 — 전사 실패 시나리오"
            onPress={() =>
              router.push({
                pathname: "/upload/[noteId]",
                params: {
                  noteId: "demo-error-transcribe",
                  type: "meeting",
                  durationSeconds: "125",
                  scenario: "error-transcribe",
                },
              })
            }
          />
          <DevLink
            label="처리 흐름 — Notion 등록 실패 시나리오"
            onPress={() =>
              router.push({
                pathname: "/upload/[noteId]",
                params: {
                  noteId: "demo-error-notion",
                  type: "lecture",
                  durationSeconds: "300",
                  scenario: "error-notion",
                },
              })
            }
          />
          <DevLink
            label="처리 흐름 — 오프라인 시나리오"
            onPress={() =>
              router.push({
                pathname: "/upload/[noteId]",
                params: {
                  noteId: "demo-error-network",
                  type: "other",
                  durationSeconds: "60",
                  scenario: "error-network",
                },
              })
            }
          />
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 28, gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: "700", marginBottom: 4 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 13, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  hint: { fontSize: 12, lineHeight: 16 },
  devLink: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14 },
  devLinkText: { fontSize: 14, fontWeight: "600" },
  healthRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
  healthText: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
  hydratingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  modeRow: { flexDirection: "row", gap: 10 },
  modeChip: { borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 8 },
  modeChipText: { fontSize: 13, fontWeight: "700" },
  tokenBlock: { gap: 8, marginTop: 4 },
  tokenLabel: { fontSize: 13, fontWeight: "600" },
  tokenInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  tokenActionRow: { flexDirection: "row", gap: 10 },
});
