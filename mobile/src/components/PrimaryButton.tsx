import { MaterialIcons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useThemeColors } from "../theme/useThemeColors";

type Variant = "primary" | "secondary" | "outline" | "danger" | "ghost";
type IconName = keyof typeof MaterialIcons.glyphMap;

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  fullWidth?: boolean;
  /** 버튼 라벨 앞에 붙는 아이콘. @expo/vector-icons의 MaterialIcons만 사용한다. */
  icon?: IconName;
};

/** 터치 영역을 충분히 크게(최소 높이 52) 유지해 한 손 사용성과 접근성을 함께 만족시킨다. */
export function PrimaryButton({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
  accessibilityHint,
  fullWidth = true,
  icon,
}: Props) {
  const colors = useThemeColors();

  const palette: Record<Variant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: colors.primary, fg: colors.primaryText },
    secondary: { bg: colors.surfaceAlt, fg: colors.text, border: colors.border },
    outline: { bg: "transparent", fg: colors.primary, border: colors.primary },
    danger: { bg: colors.danger, fg: "#FFFFFF" },
    ghost: { bg: "transparent", fg: colors.primary },
  };
  const { bg, fg, border } = palette[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.base,
        fullWidth && styles.fullWidth,
        {
          backgroundColor: bg,
          borderColor: border ?? "transparent",
          borderWidth: border ? 1.5 : 0,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.content}>
          {icon ? <MaterialIcons name={icon} size={18} color={fg} style={styles.icon} /> : null}
          <Text style={[styles.label, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  fullWidth: { width: "100%" },
  content: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  icon: { marginRight: 8 },
  label: { fontSize: 16, fontWeight: "600" },
});
