import { BRAND } from "@pb2003/shared";

export const theme = {
  colors: {
    bg: BRAND.colors.obsidian,
    bg2: "#0B0E16",
    bg3: "#111522",
    cyan: BRAND.colors.cyan,
    violet: BRAND.colors.violet,
    violetBright: "#9D4EDD",
    ink: "#E8ECF4",
    inkDim: "#9AA3B5",
    inkFaint: "#5B6478",
    danger: "#FF4D6D",
    glass: "rgba(255,255,255,0.05)",
    hairline: "rgba(255,255,255,0.09)",
  },
  gradient: [BRAND.colors.cyan, "#3FB8E6", BRAND.colors.violet] as const,
  font: {
    display: "Syne_800ExtraBold",
    displayBold: "Syne_700Bold",
    ui: "Inter_400Regular",
    uiMedium: "Inter_500Medium",
    uiSemi: "Inter_600SemiBold",
    mono: "JetBrainsMono_500Medium",
  },
  radius: { sm: 10, md: 18, lg: 28 },
};
