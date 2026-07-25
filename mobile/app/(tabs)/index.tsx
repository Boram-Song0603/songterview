import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { RecordButton } from "../../src/components/RecordButton";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { StatusBadge } from "../../src/components/StatusBadge";
import { useActiveNotesRepository } from "../../src/services/active-notes-repository";
import { describeRepositoryError } from "../../src/services/api-errors";
import { useDevAuthState } from "../../src/state/dev-auth-store";
import { useThemeColors } from "../../src/theme/useThemeColors";
import type { NoteSummary } from "../../src/types/note";
import { formatDurationLabel, formatRecordedAt } from "../../src/utils/format";

type RecentState =
  | { kind: "loading" }
  | { kind: "loaded"; notes: NoteSummary[] }
  | { kind: "error"; title: string; description: string; showRetry: boolean };

export default function HomeScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const notesRepository = useActiveNotesRepository();
  const { hydrated } = useDevAuthState();
  const [state, setState] = useState<RecentState>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setState({ kind: "loading" });

      notesRepository
        .list()
        .then((notes) => setState({ kind: "loaded", notes: notes.slice(0, 2) }))
        .catch((err) => {
          const { title, description, showRetry } = describeRepositoryError(err);
          setState({ kind: "error", title, description, showRetry });
        })
        .finally(() => {
          if (isRefresh) setRefreshing(false);
        });
    },
    [notesRepository]
  );

  useFocusEffect(
    useCallback(() => {
      // SecureStore 복원(hydration)이 끝나기 전에는 조회하지 않는다 — 복원 결과에 따라
      // Production으로 바뀔 수도 있으므로, 끝날 때까지는 로딩 상태를 유지한다.
      if (!hydrated) return;
      load();
    }, [load, hydrated])
  );

  return (
    <ScreenContainer scroll refreshing={refreshing} onRefresh={() => load(true)}>
      <View style={styles.header}>
        <Text style={[styles.tagline, { color: colors.textMuted }]}>
          녹음하면 자동으로 전사·요약해 Notion과 나의 지식에 정리해요.
        </Text>
      </View>

      <View style={styles.recordSection}>
        <RecordButton onPress={() => router.push("/record/type")} />
      </View>

      <View style={styles.recentSection}>
        <View style={styles.recentHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>최근 회의록</Text>
          <Pressable
            onPress={() => router.push("/notes")}
            accessibilityRole="button"
            accessibilityLabel="회의록 전체 보기"
            hitSlop={8}
          >
            <Text style={[styles.link, { color: colors.primary }]}>전체 보기</Text>
          </Pressable>
        </View>

        {state.kind === "loading" ? (
          <ActivityIndicator color={colors.primary} />
        ) : state.kind === "error" ? (
          <View>
            <Text style={[styles.empty, { color: colors.textMuted }]}>{state.title}</Text>
            <Text style={[styles.empty, { color: colors.textMuted }]}>{state.description}</Text>
            {state.showRetry ? (
              <Pressable onPress={() => load()} accessibilityRole="button" accessibilityLabel="다시 시도" hitSlop={8}>
                <Text style={[styles.link, { color: colors.primary, marginTop: 6 }]}>다시 시도</Text>
              </Pressable>
            ) : null}
          </View>
        ) : state.notes.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            아직 기록된 회의록이 없어요. 위 버튼으로 첫 녹음을 시작해보세요.
          </Text>
        ) : (
          state.notes.map((note) => (
            <Pressable
              key={note.id}
              onPress={() => router.push(`/notes/${note.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${note.title} 회의록 열기`}
              style={({ pressed }) => [
                styles.noteCard,
                { backgroundColor: colors.surface, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <View style={styles.noteCardTop}>
                <Text style={[styles.noteTitle, { color: colors.text }]} numberOfLines={1}>
                  {note.title}
                </Text>
                <StatusBadge status={note.status} />
              </View>
              <Text style={[styles.noteMeta, { color: colors.textMuted }]}>
                {formatRecordedAt(note.recordedAt)} · {formatDurationLabel(note.durationSeconds)}
              </Text>
            </Pressable>
          ))
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { marginBottom: 32, gap: 4 },
  tagline: { fontSize: 14, lineHeight: 20 },
  recordSection: { alignItems: "center", marginBottom: 40 },
  recentSection: { gap: 12 },
  recentHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 16, fontWeight: "700" },
  link: { fontSize: 14, fontWeight: "600" },
  empty: { fontSize: 13, lineHeight: 18 },
  noteCard: { borderRadius: 14, padding: 14, gap: 6 },
  noteCardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  noteTitle: { fontSize: 15, fontWeight: "600", flexShrink: 1 },
  noteMeta: { fontSize: 12 },
});
