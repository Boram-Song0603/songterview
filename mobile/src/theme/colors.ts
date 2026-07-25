export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  primarySurface: string;
  danger: string;
  dangerSurface: string;
  success: string;
  successSurface: string;
  warning: string;
  warningSurface: string;
  recordActive: string;
  overlay: string;
};

/** 단순하고 신뢰감 있는 톤을 우선한다 — 과도한 장식/그라디언트를 쓰지 않는다. */
export const lightColors: ThemeColors = {
  background: "#FFFFFF",
  surface: "#F5F6F8",
  surfaceAlt: "#ECEFF3",
  border: "#DFE3E9",
  text: "#1A1D21",
  textMuted: "#6B7280",
  primary: "#2F6FED",
  primaryText: "#FFFFFF",
  primarySurface: "#EAF1FE",
  danger: "#DC2626",
  dangerSurface: "#FEE2E2",
  success: "#16A34A",
  successSurface: "#DCFCE7",
  warning: "#B45309",
  warningSurface: "#FEF3C7",
  recordActive: "#DC2626",
  overlay: "rgba(15, 17, 21, 0.5)",
};

export const darkColors: ThemeColors = {
  background: "#111318",
  surface: "#1B1E24",
  surfaceAlt: "#23262D",
  border: "#2C3038",
  text: "#F2F3F5",
  textMuted: "#9AA1AC",
  primary: "#6C9BFF",
  primaryText: "#0B1220",
  primarySurface: "#1B2A44",
  danger: "#F87171",
  dangerSurface: "#3A1618",
  success: "#4ADE80",
  successSurface: "#0F2A1A",
  warning: "#FBBF24",
  warningSurface: "#3A2A0E",
  recordActive: "#F87171",
  overlay: "rgba(0, 0, 0, 0.6)",
};
