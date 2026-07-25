import type { PropsWithChildren } from "react";
import { RefreshControl, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useThemeColors } from "../theme/useThemeColors";

type Props = PropsWithChildren<{
  scroll?: boolean;
  style?: ViewStyle;
  /** scroll=true일 때만 의미가 있다. 당겨서 새로고침을 붙일 때 둘 다 넘긴다. */
  refreshing?: boolean;
  onRefresh?: () => void;
}>;

/**
 * 화면 공통 래퍼. SafeAreaView + 테마 배경 + 큰 화면에서 내용이 과도하게 넓어지지 않도록
 * 최대 너비를 두고 가운데 정렬한다(태블릿 등 화면 크기별 반응형 대응).
 */
export function ScreenContainer({ scroll = false, style, refreshing, onRefresh, children }: Props) {
  const colors = useThemeColors();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
      <View style={styles.centerColumn}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.inner, style]}
            refreshControl={
              onRefresh ? (
                <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} tintColor={colors.primary} />
              ) : undefined
            }
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.flexInner, style]}>{children}</View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  centerColumn: { flex: 1, width: "100%", maxWidth: 560, alignSelf: "center" },
  inner: { padding: 20, flexGrow: 1 },
  flexInner: { flex: 1, padding: 20 },
});
