import { StyleSheet, Text, View } from "react-native";
import type { ProcessingStage } from "../types/note";
import { useThemeColors } from "../theme/useThemeColors";

const LABEL: Record<ProcessingStage, string> = {
  uploading: "업로드 중",
  validating: "확인 중",
  transcribing: "전사 중",
  structuring: "정리 중",
  publishing: "등록 중",
  done: "완료",
  error: "오류",
};

export function StatusBadge({ status }: { status: ProcessingStage }) {
  const colors = useThemeColors();
  const isDone = status === "done";
  const isError = status === "error";

  const bg = isDone ? colors.successSurface : isError ? colors.dangerSurface : colors.warningSurface;
  const fg = isDone ? colors.success : isError ? colors.danger : colors.warning;

  return (
    <View style={[styles.badge, { backgroundColor: bg }]} accessibilityLabel={`상태: ${LABEL[status]}`}>
      <Text style={[styles.text, { color: fg }]}>{LABEL[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: "flex-start" },
  text: { fontSize: 12, fontWeight: "700" },
});
