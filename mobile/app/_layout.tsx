import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { darkColors, lightColors } from "../src/theme/colors";
import { hydrateDevAuthState } from "../src/state/dev-auth-store";

// 앱이 시작되자마자(어떤 화면이 마운트되기 전부터) SecureStore 복원을 시작한다. 함수 자체가
// 중복 호출을 막아주므로 모듈 스코프에서 한 번만 호출해도 안전하다.
void hydrateDevAuthState();

export default function RootLayout() {
  const scheme = useColorScheme();
  const colors = scheme === "dark" ? darkColors : lightColors;

  return (
    <SafeAreaProvider>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="record" options={{ headerShown: false }} />
        <Stack.Screen
          name="record/type"
          options={{ title: "녹음 시작", headerBackTitle: "취소" }}
        />
        <Stack.Screen
          name="record/active"
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen name="upload/[noteId]" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="notes/[id]" options={{ title: "회의록" }} />
      </Stack>
    </SafeAreaProvider>
  );
}
