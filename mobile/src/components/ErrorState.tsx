import { StyleSheet, Text, View } from "react-native";
import { useThemeColors } from "../theme/useThemeColors";
import { PrimaryButton } from "./PrimaryButton";

type Props = {
  title: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
};

export function ErrorState({ title, description, onRetry, retryLabel = "다시 시도" }: Props) {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.container, { backgroundColor: colors.dangerSurface }]}
      accessibilityRole="alert"
      accessibilityLabel={title}
    >
      <Text style={[styles.title, { color: colors.danger }]}>{title}</Text>
      {description ? <Text style={[styles.description, { color: colors.text }]}>{description}</Text> : null}
      {onRetry ? (
        <View style={styles.action}>
          <PrimaryButton label={retryLabel} onPress={onRetry} variant="danger" fullWidth={false} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: 14, padding: 20, alignItems: "center", gap: 8 },
  title: { fontSize: 15, fontWeight: "700", textAlign: "center" },
  description: { fontSize: 13, textAlign: "center", lineHeight: 18 },
  action: { marginTop: 8 },
});
