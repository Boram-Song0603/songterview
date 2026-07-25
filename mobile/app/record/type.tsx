import { useState } from "react";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { EmptyState } from "../../src/components/EmptyState";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { useDevAuthState } from "../../src/state/dev-auth-store";
import { useThemeColors } from "../../src/theme/useThemeColors";
import type { RecordingType } from "../../src/types/note";

const OPTIONS: { value: RecordingType; label: string; description: string }[] = [
  { value: "meeting", label: "회의", description: "팀 회의, 미팅, 브레인스토밍 등" },
  { value: "lecture", label: "강의", description: "수업, 세미나, 강연 등" },
  { value: "other", label: "기타", description: "인터뷰, 개인 메모 등" },
];

export default function RecordTypeScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const [selected, setSelected] = useState<RecordingType | null>(null);
  const { mode, token, hydrated } = useDevAuthState();

  // Production 선택 상태에서는 SecureStore 복원이 끝나기 전에 녹음을 시작하지 않는다
  // (요구사항 10번).
  if (mode === "production" && !hydrated) {
    return (
      <ScreenContainer>
        <View style={styles.centerNotice}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.noticeText, { color: colors.textMuted }]}>저장된 설정을 불러오는 중…</Text>
        </View>
      </ScreenContainer>
    );
  }

  // Production인데 개발용 인증값이 없으면 녹음을 시작하기 전에 설정 화면으로 안내한다.
  if (mode === "production" && !token) {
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

  return (
    <ScreenContainer scroll>
      <Text style={[styles.heading, { color: colors.text }]}>어떤 녹음인가요?</Text>
      <Text style={[styles.subheading, { color: colors.textMuted }]}>
        유형에 맞게 요약 방식을 다르게 정리해드려요.
      </Text>

      <View style={styles.options}>
        {OPTIONS.map((option) => {
          const isSelected = selected === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => setSelected(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${option.label} 녹음 유형${isSelected ? ", 선택됨" : ", 선택 안 됨"}`}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: isSelected ? colors.primarySurface : colors.surface,
                  borderColor: isSelected ? colors.primary : "transparent",
                  opacity: pressed ? 0.9 : 1,
                },
              ]}
            >
              <View style={styles.optionText}>
                <Text style={[styles.optionLabel, { color: isSelected ? colors.primary : colors.text }]}>
                  {option.label}
                </Text>
                <Text style={[styles.optionDescription, { color: colors.textMuted }]}>{option.description}</Text>
              </View>
              {isSelected ? (
                <MaterialIcons
                  name="check-circle"
                  size={24}
                  color={colors.primary}
                  accessibilityElementsHidden
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <PrimaryButton
          label="녹음 시작하기"
          disabled={!selected}
          onPress={() => {
            if (!selected) return;
            router.push({ pathname: "/record/active", params: { type: selected } });
          }}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centerNotice: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  noticeText: { fontSize: 14 },
  heading: { fontSize: 20, fontWeight: "800", marginBottom: 4 },
  subheading: { fontSize: 14, marginBottom: 24 },
  options: { gap: 12 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderRadius: 16,
    borderWidth: 2,
    padding: 18,
  },
  optionText: { flex: 1, gap: 4 },
  optionLabel: { fontSize: 17, fontWeight: "700" },
  optionDescription: { fontSize: 13 },
  footer: { marginTop: 32 },
});
