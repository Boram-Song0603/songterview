import { MaterialIcons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { useThemeColors } from "../../src/theme/useThemeColors";

type IconName = keyof typeof MaterialIcons.glyphMap;

function TabIcon({ name, color }: { name: IconName; color: ColorValue }) {
  return <MaterialIcons name={name} size={22} color={color} />;
}

export default function TabsLayout() {
  const colors = useThemeColors();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "송터뷰",
          tabBarLabel: "홈",
          tabBarIcon: ({ color }) => <TabIcon name="home" color={color} />,
          tabBarAccessibilityLabel: "홈 탭",
        }}
      />
      <Tabs.Screen
        name="notes"
        options={{
          title: "회의록 목록",
          tabBarLabel: "회의록",
          tabBarIcon: ({ color }) => <TabIcon name="description" color={color} />,
          tabBarAccessibilityLabel: "회의록 목록 탭",
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "설정",
          tabBarLabel: "설정",
          tabBarIcon: ({ color }) => <TabIcon name="settings" color={color} />,
          tabBarAccessibilityLabel: "설정 탭",
        }}
      />
    </Tabs>
  );
}
