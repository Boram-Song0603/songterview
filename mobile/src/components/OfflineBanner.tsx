import { StyleSheet, Text, View } from "react-native";
import { useThemeColors } from "../theme/useThemeColors";
import { PrimaryButton } from "./PrimaryButton";

export function OfflineBanner({ onRetry }: { onRetry?: () => void }) {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.container, { backgroundColor: colors.warningSurface }]}
      accessibilityRole="alert"
      accessibilityLabel="네트워크 연결 없음"
    >
      <Text style={[styles.title, { color: colors.warning }]}>네트워크 연결을 확인해주세요</Text>
      <Text style={[styles.description, { color: colors.text }]}>
        인터넷에 연결되어 있지 않아요. 연결 후 다시 시도하면 이어서 진행돼요.
      </Text>
      {onRetry ? (
        <View style={styles.action}>
          <PrimaryButton label="다시 시도" onPress={onRetry} variant="secondary" fullWidth={false} />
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
