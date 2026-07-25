import { StyleSheet, Text, View } from "react-native";
import { useThemeColors } from "../theme/useThemeColors";
import { PrimaryButton } from "./PrimaryButton";

type Props = {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, description, actionLabel, onAction }: Props) {
  const colors = useThemeColors();
  return (
    <View style={styles.container} accessibilityRole="text">
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {description ? <Text style={[styles.description, { color: colors.textMuted }]}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <PrimaryButton label={actionLabel} onPress={onAction} fullWidth={false} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 },
  title: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  description: { fontSize: 14, textAlign: "center", lineHeight: 20 },
  action: { marginTop: 12 },
});
