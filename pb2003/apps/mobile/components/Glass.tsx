import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { theme } from "@/lib/theme";

/** Frosted-glass card with a luminous 1px gradient border (native counterpart of `.glass`). */
export function GlassCard({ children, style, radius = theme.radius.lg }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  return (
    <LinearGradient
      colors={["rgba(255,255,255,0.18)", "rgba(255,255,255,0.04)", "rgba(123,44,191,0.4)"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[{ borderRadius: radius, padding: 1 }, style]}
    >
      <BlurView intensity={30} tint="dark" style={{ borderRadius: radius - 1, overflow: "hidden" }}>
        <View style={{ backgroundColor: "rgba(11,14,22,0.72)", padding: 16 }}>{children}</View>
      </BlurView>
    </LinearGradient>
  );
}

export function GradientButton({ label, onPress, disabled, icon }: { label: string; onPress: () => void; disabled?: boolean; icon?: ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => ({ opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <LinearGradient colors={theme.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.btn}>
        {icon}
        <Text style={styles.btnText}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function GhostButton({ label, onPress, icon }: { label: string; onPress: () => void; icon?: ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.ghost, pressed && { backgroundColor: "rgba(255,255,255,0.08)" }]}>
      {icon}
      <Text style={styles.ghostText}>{label}</Text>
    </Pressable>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Footer() {
  return <Text style={styles.footer}>© 2026 P.B.2003 • Created by Priyanshu Bhatia</Text>;
}

const styles = StyleSheet.create({
  btn: { height: 52, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 },
  btnText: { color: theme.colors.bg, fontFamily: theme.font.uiSemi, fontSize: 16 },
  ghost: {
    height: 44,
    borderRadius: 999,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.hairline,
  },
  ghostText: { color: theme.colors.ink, fontFamily: theme.font.uiMedium, fontSize: 14 },
  label: { fontFamily: theme.font.mono, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: theme.colors.inkFaint, marginBottom: 8 },
  footer: { fontFamily: theme.font.mono, fontSize: 11, color: theme.colors.inkFaint, textAlign: "center", paddingVertical: 24 },
});
