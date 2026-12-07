import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { TOOLS, type Job } from "@pb2003/shared";
import { api } from "@/lib/api";
import { theme } from "@/lib/theme";
import { Footer } from "@/components/Glass";

export default function Gallery() {
  const { width } = useWindowDimensions();
  const size = (width - 20 * 2 - 12) / 2;
  const [items, setItems] = useState<Job[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (next?: string) => {
    setLoading(true);
    try {
      const res = await api.listCreations(next);
      setItems((prev) => (next ? [...prev, ...res.items] : res.items));
      setCursor(res.nextCursor);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <FlatList
      data={items}
      keyExtractor={(j) => j.id}
      numColumns={2}
      contentContainerStyle={{ padding: 20, gap: 12 }}
      columnWrapperStyle={{ gap: 12 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load()} tintColor={theme.colors.cyan} />}
      onEndReached={() => cursor && !loading && load(cursor)}
      ListEmptyComponent={!loading ? <Text style={s.empty}>No creations yet — render something!</Text> : null}
      ListFooterComponent={<Footer />}
      renderItem={({ item }) => (
        <Pressable
          style={{ width: size }}
          onPress={() => router.push({ pathname: "/studio/[tool]", params: { tool: item.tool, job: item.id } })}
        >
          <View style={[s.card, { height: size }]}>
            {item.previewUrl ? <Image source={{ uri: api.mediaUrl(item.previewUrl) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} /> : null}
            <Text style={[s.status, item.status === "failed" && { color: theme.colors.danger }]}>
              {item.status === "running" ? `${Math.round(item.progress * 100)}%` : item.status}
            </Text>
          </View>
          <Text style={s.title} numberOfLines={1}>
            {TOOLS[item.tool].title}
          </Text>
        </Pressable>
      )}
    />
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 18, overflow: "hidden", backgroundColor: theme.colors.bg3, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.hairline },
  status: { position: "absolute", top: 8, left: 8, fontFamily: theme.font.mono, fontSize: 10, color: theme.colors.cyan, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, overflow: "hidden", textTransform: "uppercase" },
  title: { fontFamily: theme.font.uiMedium, fontSize: 13, color: theme.colors.ink, marginTop: 6 },
  empty: { fontFamily: theme.font.ui, color: theme.colors.inkDim, textAlign: "center", marginTop: 60 },
});
