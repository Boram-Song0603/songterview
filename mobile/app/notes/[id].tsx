import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from "react-native";
import { EmptyState } from "../../src/components/EmptyState";
import { ErrorState } from "../../src/components/ErrorState";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { useActiveNotesRepository } from "../../src/services/active-notes-repository";
import { describeRepositoryError, type RepositoryErrorDescription } from "../../src/services/api-errors";
import { useDevAuthState } from "../../src/state/dev-auth-store";
import { useThemeColors } from "../../src/theme/useThemeColors";
import type { NoteDetail, WikiExportStatus } from "../../src/types/note";
import { formatDurationLabel, formatRecordedAt } from "../../src/utils/format";

const TYPE_LABEL: Record<NoteDetail["contentType"], string> = {
  meeting: "회의",
  lecture: "강의",
  other: "기타",
};

const WIKI_STATUS_LABEL: Record<WikiExportStatus, string> = {
  not_planned: "위키 연동 준비 중",
  pending: "위키 반영 대기 중",
  exported: "위키에 반영됨",
  failed: "위키 반영 실패",
};

/** 위키 실패는 회의록 처리 완료 상태에 영향을 주지 않는다는 것을 사용자에게도 분명히 알린다
 * (docs/WIKI_ARCHITECTURE.md 4번 원칙 — 화면 문구로도 이 원칙을 지킨다). */
const WIKI_STATUS_HINT: Record<WikiExportStatus, string | null> = {
  not_planned: null,
  pending: null,
  exported: null,
  failed: "위키 반영에는 실패했지만 이 회의록 처리 자체는 정상적으로 완료됐어요.",
};

/** 이 길이를 넘으면 "긴 전사문"으로 보고 처음엔 일부만 보여준다. */
const TRANSCRIPT_PREVIEW_THRESHOLD = 220;

type DetailState =
  | { kind: "loading" }
  | { kind: "loaded"; note: NoteDetail }
  | { kind: "not-found" }
  | { kind: "error"; description: RepositoryErrorDescription };

export default function NoteDetailScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const notesRepository = useActiveNotesRepository();
  const { hydrated } = useDevAuthState();
  const [state, setState] = useState<DetailState>({ kind: "loading" });
  const [showFullTranscript, setShowFullTranscript] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const load = useCallback(() => {
    // setState를 effect 안에서 동기적으로 호출하지 않도록(react-hooks/set-state-in-effect) 다음
    // 태스크로 한 틱 미룬다.
    setTimeout(() => {
      // SecureStore 복원이 끝나기 전에는 조회하지 않는다.
      if (!hydrated) return;
      setState({ kind: "loading" });
      notesRepository
        .get(id)
        .then((note) => setState(note ? { kind: "loaded", note } : { kind: "not-found" }))
        .catch((err) => setState({ kind: "error", description: describeRepositoryError(err) }));
    }, 0);
  }, [id, notesRepository, hydrated]);

  useEffect(() => {
    load();
  }, [load]);

  if (state.kind === "loading") {
    return (
      <ScreenContainer>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  if (state.kind === "not-found") {
    return (
      <ScreenContainer>
        <EmptyState title="회의록을 찾을 수 없어요" description="삭제되었거나 잘못된 링크일 수 있어요." />
      </ScreenContainer>
    );
  }

  if (state.kind === "error") {
    return (
      <ScreenContainer>
        <View style={styles.center}>
          <ErrorState
            title={state.description.title}
            description={state.description.description}
            onRetry={state.description.showRetry ? load : undefined}
          />
        </View>
      </ScreenContainer>
    );
  }

  const { note } = state;

  const handleOpenNotion = async () => {
    if (!note.notionUrl) return;
    try {
      await Linking.openURL(note.notionUrl);
    } catch {
      // 목업 URL이라 실제 기기에서 열리지 않을 수 있다 — 조용히 무시한다.
    }
  };

  /** backend DELETE API만 호출한다 — R2/Notion은 모바일에서 직접 건드리지 않는다. */
  const handleDelete = async () => {
    if (isDeleting) return; // 연속 탭 방지
    setIsDeleting(true);
    try {
      await notesRepository.remove(note.id);
      router.replace("/notes");
    } catch (err) {
      setIsDeleting(false);
      const description = describeRepositoryError(err);
      Alert.alert(description.title, description.description);
    }
  };

  const askDeleteConfirmation = () => {
    Alert.alert("회의록 삭제", "이 회의록과 음성, 전사문을 삭제합니다. 삭제 후 복구할 수 없습니다.", [
      { text: "취소", style: "cancel" },
      { text: "삭제", style: "destructive", onPress: handleDelete },
    ]);
  };

  const hasTranscript = note.transcript.trim().length > 0;
  const isLongTranscript = note.transcript.length > TRANSCRIPT_PREVIEW_THRESHOLD;

  return (
    <ScreenContainer scroll>
      <Text style={[styles.title, { color: colors.text }]}>{note.title}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        {TYPE_LABEL[note.contentType]} · {formatRecordedAt(note.recordedAt)} ·{" "}
        {formatDurationLabel(note.durationSeconds)}
      </Text>

      <Section title="요약" colors={colors}>
        <Text style={[styles.paragraph, { color: colors.text }]}>{note.summary}</Text>
      </Section>

      <Section title="핵심 포인트" colors={colors}>
        {note.keyPoints.length === 0 ? (
          <Text style={[styles.mutedParagraph, { color: colors.textMuted }]}>핵심 포인트가 없어요.</Text>
        ) : (
          note.keyPoints.map((point, index) => (
            <BulletRow key={index} text={point} colors={colors} />
          ))
        )}
      </Section>

      <Section title="결정사항" colors={colors}>
        {note.decisions.length === 0 ? (
          <Text style={[styles.mutedParagraph, { color: colors.textMuted }]}>결정사항이 없어요.</Text>
        ) : (
          note.decisions.map((decision, index) => (
            <BulletRow key={index} text={decision} colors={colors} />
          ))
        )}
      </Section>

      <Section title="액션아이템" colors={colors}>
        {note.actionItems.length === 0 ? (
          <Text style={[styles.mutedParagraph, { color: colors.textMuted }]}>액션아이템이 없어요.</Text>
        ) : (
          note.actionItems.map((item, index) => (
            <View key={index} style={styles.actionRow}>
              <Text style={[styles.actionTask, { color: colors.text }]}>· {item.task}</Text>
              {(item.owner || item.dueDate) && (
                <Text style={[styles.actionSub, { color: colors.textMuted }]}>
                  {[item.owner ? `담당: ${item.owner}` : null, item.dueDate ? `기한: ${item.dueDate}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              )}
            </View>
          ))
        )}
      </Section>

      <Section title="위키 반영 상태" colors={colors}>
        <Text style={[styles.paragraph, { color: colors.text }]}>{WIKI_STATUS_LABEL[note.wikiExportStatus]}</Text>
        {WIKI_STATUS_HINT[note.wikiExportStatus] ? (
          <Text style={[styles.mutedParagraph, { color: colors.textMuted }]}>
            {WIKI_STATUS_HINT[note.wikiExportStatus]}
          </Text>
        ) : null}
      </Section>

      <Section title="전체 전사문" colors={colors}>
        {!hasTranscript ? (
          <Text style={[styles.mutedParagraph, { color: colors.textMuted }]}>아직 전사문이 없어요.</Text>
        ) : (
          <>
            <Text
              style={[styles.paragraph, { color: colors.text }]}
              numberOfLines={isLongTranscript && !showFullTranscript ? 4 : undefined}
            >
              {note.transcript}
            </Text>
            {isLongTranscript ? (
              <PrimaryButton
                label={showFullTranscript ? "전사문 간략히 보기" : "전체 전사문 보기"}
                onPress={() => setShowFullTranscript((prev) => !prev)}
                variant="ghost"
                fullWidth={false}
              />
            ) : null}
          </>
        )}
      </Section>

      <View style={styles.notionSection}>
        <PrimaryButton
          label="Notion에서 열기"
          onPress={handleOpenNotion}
          variant="outline"
          icon="open-in-new"
          disabled={!note.notionUrl}
        />
      </View>

      {note.status === "done" || note.status === "error" ? (
        <View style={styles.deleteSection}>
          <PrimaryButton
            label="회의록 삭제"
            onPress={askDeleteConfirmation}
            variant="danger"
            loading={isDeleting}
            disabled={isDeleting}
          />
        </View>
      ) : null}
    </ScreenContainer>
  );
}

function Section({
  title,
  colors,
  children,
}: {
  title: string;
  colors: ReturnType<typeof useThemeColors>;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function BulletRow({ text, colors }: { text: string; colors: ReturnType<typeof useThemeColors> }) {
  return <Text style={[styles.paragraph, { color: colors.text }]}>· {text}</Text>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "800", marginBottom: 4 },
  meta: { fontSize: 13, marginBottom: 20 },
  section: { marginBottom: 24, gap: 6 },
  sectionTitle: { fontSize: 15, fontWeight: "700", marginBottom: 4 },
  paragraph: { fontSize: 14, lineHeight: 21 },
  mutedParagraph: { fontSize: 13, lineHeight: 18 },
  actionRow: { marginBottom: 6 },
  actionTask: { fontSize: 14, lineHeight: 20 },
  actionSub: { fontSize: 12, marginLeft: 12 },
  notionSection: { marginTop: 8, marginBottom: 32 },
  deleteSection: { marginBottom: 32 },
});
