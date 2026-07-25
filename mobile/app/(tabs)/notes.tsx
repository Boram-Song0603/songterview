import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { EmptyState } from "../../src/components/EmptyState";
import { ErrorState } from "../../src/components/ErrorState";
import { OfflineBanner } from "../../src/components/OfflineBanner";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { StatusBadge } from "../../src/components/StatusBadge";
import { useActiveNotesRepository } from "../../src/services/active-notes-repository";
import { describeRepositoryError, type RepositoryErrorDescription } from "../../src/services/api-errors";
import { useDevAuthState } from "../../src/state/dev-auth-store";
import { useThemeColors } from "../../src/theme/useThemeColors";
import type { NoteSummary } from "../../src/types/note";
import { formatDurationLabel, formatRecordedAt } from "../../src/utils/format";

type LoadState =
  | { kind: "loading" }
  | { kind: "loaded"; notes: NoteSummary[] }
  | { kind: "error"; description: RepositoryErrorDescription }
  | { kind: "offline" };

const PREVIEW_ERROR_DESCRIPTION: RepositoryErrorDescription = {
  kind: "unknown",
  title: "목록을 불러오지 못했어요",
  description: "잠시 후 다시 시도해주세요.",
  showRetry: true,
};

/**
 * 개발자 설정 화면에서 ?empty=1 / ?error=1 / ?offline=1 로 각 상태를 바로 확인할 수 있다
 * (요청된 "loading/success/error/retry/empty/offline 상태를 모두 디자인" 항목을 스크린샷으로
 * 바로 확인하기 위한 목적). 이 쿼리 파라미터가 없으면 선택된 데이터 소스(Mock/Production)로
 * 실제 목록을 불러온다.
 */
export default function NotesListScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const params = useLocalSearchParams<{ empty?: string; error?: string; offline?: string }>();
  const notesRepository = useActiveNotesRepository();
  const { hydrated } = useDevAuthState();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (isRefresh = false) => {
      // setState를 effect 안에서 동기적으로 호출하지 않도록(react-hooks/set-state-in-effect) 다음
      // 태스크로 한 틱 미룬다.
      setTimeout(() => {
        // SecureStore 복원이 끝나기 전에는 조회하지 않는다(개발자 미리보기 쿼리 파라미터는
        // hydration과 무관하게 항상 즉시 동작해도 된다).
        if (!hydrated && !params.offline && !params.error && !params.empty) return;

        if (params.offline === "1") {
          setState({ kind: "offline" });
          return;
        }
        if (params.error === "1") {
          setState({ kind: "loading" });
          setTimeout(() => setState({ kind: "error", description: PREVIEW_ERROR_DESCRIPTION }), 400);
          return;
        }

        if (isRefresh) setRefreshing(true);
        else setState({ kind: "loading" });

        const notesPromise = params.empty === "1" ? Promise.resolve([]) : notesRepository.list();
        notesPromise
          .then((notes) => setState({ kind: "loaded", notes }))
          .catch((err) => setState({ kind: "error", description: describeRepositoryError(err) }))
          .finally(() => {
            if (isRefresh) setRefreshing(false);
          });
      }, 0);
    },
    [notesRepository, hydrated, params.empty, params.error, params.offline]
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScreenContainer>
      {state.kind === "loading" && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      )}

      {state.kind === "offline" && (
        <View style={styles.center}>
          <OfflineBanner onRetry={() => load()} />
        </View>
      )}

      {state.kind === "error" && (
        <View style={styles.center}>
          <ErrorState
            title={state.description.title}
            description={state.description.description}
            onRetry={state.description.showRetry ? () => load() : undefined}
          />
        </View>
      )}

      {state.kind === "loaded" && state.notes.length === 0 && (
        <EmptyState
          title="아직 기록된 회의록이 없어요"
          description="녹음을 시작하면 여기에서 확인할 수 있어요."
          actionLabel="새 녹음 시작"
          onAction={() => router.push("/record/type")}
        />
      )}

      {state.kind === "loaded" && state.notes.length > 0 && (
        <FlatList
          data={state.notes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/notes/${item.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${item.title} 회의록 열기`}
              style={({ pressed }) => [
                styles.card,
                { backgroundColor: colors.surface, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <View style={styles.cardTop}>
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <StatusBadge status={item.status} />
              </View>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                {formatRecordedAt(item.recordedAt)} · {formatDurationLabel(item.durationSeconds)}
              </Text>
            </Pressable>
          )}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center" },
  list: { gap: 10, paddingBottom: 20 },
  card: { borderRadius: 14, padding: 14, gap: 6 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { fontSize: 15, fontWeight: "600", flexShrink: 1 },
  meta: { fontSize: 12 },
});
