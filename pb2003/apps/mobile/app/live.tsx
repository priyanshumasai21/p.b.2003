import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import * as Haptics from "expo-haptics";
import { theme } from "@/lib/theme";
import { GhostButton } from "@/components/Glass";

/** The in-browser studio (Real-ESRGAN, background removal, animate, reframe, overlay) — runs on the phone's GPU, no server. */
export const LIVE_STUDIO_URL = process.env.EXPO_PUBLIC_LIVE_URL ?? "https://priyanshumasai21.github.io/p.b.2003/";

type SaveMsg =
  | { type: "pb-save-start"; id: string; name: string; mime: string }
  | { type: "pb-save-chunk"; id: string; data: string }
  | { type: "pb-save-end"; id: string };

export default function LiveStudio() {
  const web = useRef<WebView>(null);
  const files = useRef(new Map<string, { name: string; mime: string; parts: string[] }>());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const reply = (id: string, ok: boolean, text: string) =>
    web.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('pb-save-result',{detail:${JSON.stringify({ id, ok, text })}}));true;`);

  const onMessage = useCallback(async (e: WebViewMessageEvent) => {
    let msg: SaveMsg;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === "pb-save-start") files.current.set(msg.id, { name: msg.name, mime: msg.mime, parts: [] });
    else if (msg.type === "pb-save-chunk") files.current.get(msg.id)?.parts.push(msg.data);
    else if (msg.type === "pb-save-end") {
      const f = files.current.get(msg.id);
      files.current.delete(msg.id);
      if (!f) return;
      const safe = f.name.replace(/[^\w.\-]+/g, "_");
      const uri = `${FileSystem.cacheDirectory}${Date.now()}-${safe}`;
      try {
        await FileSystem.writeAsStringAsync(uri, f.parts.join(""), { encoding: FileSystem.EncodingType.Base64 });
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (perm.granted && /\.(png|jpe?g|webp|mp4|gif)$/i.test(safe)) {
          await MediaLibrary.saveToLibraryAsync(uri);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          reply(msg.id, true, "Saved to your gallery.");
        } else {
          await Sharing.shareAsync(uri, { mimeType: f.mime });
          reply(msg.id, true, "Shared.");
        }
      } catch (err) {
        reply(msg.id, false, "Could not save this file.");
        Alert.alert("Couldn't save", err instanceof Error ? err.message : String(err));
      }
    }
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <Stack.Screen options={{ title: "P.B.2003 Studio" }} />
      {failed ? (
        <View style={s.center}>
          <Text style={s.msg}>Couldn't open the studio. Check your internet connection.</Text>
          <GhostButton
            label="Try again"
            onPress={() => {
              setFailed(false);
              setLoading(true);
              web.current?.reload();
            }}
          />
        </View>
      ) : null}
      <WebView
        ref={web}
        source={{ uri: LIVE_STUDIO_URL }}
        style={{ flex: 1, backgroundColor: theme.colors.bg, opacity: failed ? 0 : 1 }}
        onMessage={onMessage}
        onLoadEnd={() => setLoading(false)}
        onError={() => setFailed(true)}
        onHttpError={(e) => e.nativeEvent.statusCode >= 500 && setFailed(true)}
        javaScriptEnabled
        domStorageEnabled
        allowFileAccess
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        setSupportMultipleWindows={false}
        pullToRefreshEnabled
        applicationNameForUserAgent="PB2003App/1.0"
      />
      {loading && !failed ? (
        <View style={[StyleSheet.absoluteFill, s.center]} pointerEvents="none">
          <ActivityIndicator color={theme.colors.cyan} size="large" />
          <Text style={s.msg}>Opening P.B.2003 Studio…</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", gap: 14, padding: 24, backgroundColor: theme.colors.bg },
  msg: { fontFamily: theme.font.ui, fontSize: 14, color: theme.colors.inkDim, textAlign: "center" },
});
