import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useThemeColors } from "../theme/useThemeColors";

type Variant = "start" | "stop";

type Props = {
  onPress: () => void;
  label?: string;
  /**
   * "start" = 마이크 아이콘(새 녹음을 시작하는 상태). "stop" = 흰색 사각형(진행 중인 녹음을
   * 종료하는 상태) — 사각형 아이콘은 실제로 녹음을 멈추는 동작에서만 쓴다.
   */
  variant?: Variant;
  size?: number;
  /** 녹음 종료 처리 중처럼 연속 탭을 막아야 할 때 쓴다. */
  disabled?: boolean;
};

/** 한 손으로도 쉽게 누를 수 있도록 큰 원형 버튼을 쓴다. */
export function RecordButton({ onPress, label, variant = "start", size = 120, disabled = false }: Props) {
  const colors = useThemeColors();
  const resolvedLabel = label ?? (variant === "start" ? "새 녹음 시작" : "녹음 종료");

  return (
    <View style={styles.wrapper}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={resolvedLabel}
        accessibilityState={{ disabled }}
        accessibilityHint={
          variant === "start" ? "녹음 유형을 선택한 뒤 녹음을 시작해요" : "녹음을 멈추고 종료를 확인해요"
        }
        hitSlop={8}
        style={({ pressed }) => [
          styles.circle,
          { width: size, height: size, borderRadius: size / 2 },
          { backgroundColor: colors.recordActive, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        ]}
      >
        {variant === "start" ? (
          <MaterialIcons name="mic" size={size * 0.4} color="#FFFFFF" />
        ) : (
          <View style={styles.stopSquare} />
        )}
      </Pressable>
      <Text style={[styles.label, { color: colors.text }]}>{resolvedLabel}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: "center", gap: 12 },
  circle: {
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  stopSquare: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: "#FFFFFF",
  },
  label: { fontSize: 15, fontWeight: "600" },
});
