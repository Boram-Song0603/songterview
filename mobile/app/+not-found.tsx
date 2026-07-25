import { Link, Stack } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { ScreenContainer } from "../src/components/ScreenContainer";
import { useThemeColors } from "../src/theme/useThemeColors";

/**
 * Expo Router 기본 404 화면은 영문("This screen doesn't exist")이라 한국어로 대체한다
 * (앱이 실제로 띄우는 화면이므로 한국어 통일 대상에 포함된다).
 */
export default function NotFoundScreen() {
  const colors = useThemeColors();
  return (
    <>
      <Stack.Screen options={{ title: "페이지 없음" }} />
      <ScreenContainer>
        <View style={styles.container}>
          <Text style={[styles.title, { color: colors.text }]}>화면을 찾을 수 없어요</Text>
          <Text style={[styles.description, { color: colors.textMuted }]}>
            요청하신 화면이 존재하지 않아요.
          </Text>
          <Link href="/" style={[styles.link, { color: colors.primary }]}>
            홈으로 이동
          </Link>
        </View>
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  title: { fontSize: 18, fontWeight: "700" },
  description: { fontSize: 14 },
  link: { fontSize: 15, fontWeight: "600", marginTop: 12 },
});
