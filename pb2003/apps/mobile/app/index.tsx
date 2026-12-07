import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowUpRight, Layers, Server } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BRAND, TOOL_LIST } from "@pb2003/shared";
import { Footer, GhostButton, GlassCard } from "@/components/Glass";
import { theme } from "@/lib/theme";
import { hasServer, serverUrl } from "@/lib/api";
import { LIVE_TOOL } from "@/lib/live";

const ACCENTS: Record<string, readonly [string, string]> = {
  animate: ["#7B2CBF", "#FF8FAB"],
  "talking-head": ["#9D4EDD", "#2A1650"],
  overlay: ["#163A52", "#2A1650"],
  enhance: ["#00F5D4", "#3A1D63"],
  "face-swap": ["#3F8FBF", "#C97B63"],
  "bg-remove": ["#0F3A4A", "#FF8FAB"],
  editor: ["#00F5D4", "#7B2CBF"],
};

export default function Home() {
  const { width } = useWindowDimensions();
  const col = (width - 20 * 2 - 12) / 2;
  const [server, setServerLabel] = useState(serverUrl());
  const [connected, setConnected] = useState(hasServer());
  useFocusEffect(useCallback(() => { setServerLabel(serverUrl()); setConnected(hasServer()); }, []));
  // Without a GPU server every tool opens its on-device version in the live studio.
  const openTool = (id: string) =>
    connected ? router.push({ pathname: "/studio/[tool]", params: { tool: id } }) : router.push({ pathname: "/live", params: { tool: LIVE_TOOL[id] } });

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <View style={s.badge}>
          <LinearGradient colors={theme.gradient} style={s.badgeDot}>
            <Text style={s.badgeDotText}>PB</Text>
          </LinearGradient>
          <Text style={s.badgeText}>
            Created by <Text style={{ color: theme.colors.ink, fontFamily: theme.font.uiSemi }}>{BRAND.creator}</Text>
          </Text>
        </View>

        <Text style={s.hero}>{BRAND.name}</Text>
        <Text style={s.tagline}>{BRAND.tagline}</Text>

        <Pressable onPress={() => router.push("/live")} style={({ pressed }) => ({ marginBottom: 18, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
          <LinearGradient colors={theme.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.liveCard}>
            <View style={{ flex: 1 }}>
              <Text style={s.liveKicker}>On-device AI · no server needed</Text>
              <Text style={s.liveTitle}>Open P.B.2003 Studio</Text>
              <Text style={s.liveSub}>Enhance 4×, remove backgrounds, animate photos, reframe and add logos — right on your phone.</Text>
            </View>
            <ArrowUpRight size={22} color={theme.colors.bg} />
          </LinearGradient>
        </Pressable>

        <Text style={s.section}>{connected ? "GPU server tools" : "Tools · run on this phone"}</Text>
        <View style={s.grid}>
          {TOOL_LIST.map((t) => {
            const wide = t.span === "hero" || t.span === "wide";
            return (
              <Pressable
                key={t.id}
                onPress={() => openTool(t.id)}
                style={({ pressed }) => ({ width: wide ? "100%" : col, transform: [{ scale: pressed ? 0.98 : 1 }] })}
              >
                <GlassCard>
                  <LinearGradient colors={ACCENTS[t.id] ?? theme.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.preview, { height: wide ? 140 : 110 }]} />
                  <View style={s.meta}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.cat}>{t.category.toUpperCase()}</Text>
                      <Text style={s.title} numberOfLines={1}>
                        {t.title}
                      </Text>
                      {wide && (
                        <Text style={s.blurb} numberOfLines={2}>
                          {t.blurb}
                        </Text>
                      )}
                    </View>
                    <View style={s.arrow}>
                      <ArrowUpRight size={14} color={theme.colors.ink} />
                    </View>
                  </View>
                </GlassCard>
              </Pressable>
            );
          })}
        </View>

        <View style={{ marginTop: 16, gap: 10 }}>
          <GhostButton label="My Creations" icon={<Layers size={16} color={theme.colors.ink} />} onPress={() => (connected ? router.push("/gallery") : router.push({ pathname: "/live", params: { tool: "creations" } }))} />
          <GhostButton label={connected ? `Server · ${server.replace(/^https?:\/\//, "")}` : "Connect a GPU server (optional)"} icon={<Server size={16} color={theme.colors.ink} />} onPress={() => router.push("/server")} />
        </View>
        <Footer />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingLeft: 6, paddingRight: 14, borderRadius: 999, borderWidth: 1, borderColor: "rgba(0,245,212,0.4)", backgroundColor: "rgba(7,9,14,0.8)", marginTop: 8 },
  badgeDot: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  badgeDotText: { fontFamily: theme.font.uiSemi, fontSize: 8, color: theme.colors.bg },
  badgeText: { fontFamily: theme.font.ui, fontSize: 13, color: theme.colors.inkDim },
  hero: { fontFamily: theme.font.display, fontSize: 56, color: theme.colors.cyan, letterSpacing: -2, marginTop: 22 },
  tagline: { fontFamily: theme.font.ui, fontSize: 16, lineHeight: 23, color: theme.colors.inkDim, marginTop: 8, marginBottom: 28 },
  liveCard: { borderRadius: 24, padding: 20, flexDirection: "row", alignItems: "center", gap: 12 },
  liveKicker: { fontFamily: theme.font.uiSemi, fontSize: 12, color: "rgba(7,9,14,0.7)" },
  liveTitle: { fontFamily: theme.font.display, fontSize: 26, color: theme.colors.bg, marginTop: 4, letterSpacing: -0.8 },
  liveSub: { fontFamily: theme.font.uiMedium, fontSize: 14, lineHeight: 20, color: "rgba(7,9,14,0.8)", marginTop: 6 },
  section: { fontFamily: theme.font.mono, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: theme.colors.inkFaint, marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  preview: { borderRadius: 16, marginBottom: 12 },
  meta: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  cat: { fontFamily: theme.font.mono, fontSize: 10, letterSpacing: 1.2, color: theme.colors.inkFaint },
  title: { fontFamily: theme.font.displayBold, fontSize: 18, color: theme.colors.ink, marginTop: 4 },
  blurb: { fontFamily: theme.font.ui, fontSize: 13, color: theme.colors.inkDim, marginTop: 4, lineHeight: 18 },
  arrow: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.06)" },
});
