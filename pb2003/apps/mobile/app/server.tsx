import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Server } from "lucide-react-native";
import { serverUrl, setServer } from "@/lib/api";
import { registerForRenderNotifications } from "@/lib/notifications";
import { theme } from "@/lib/theme";
import { Footer, GlassCard, GradientButton, Label } from "@/components/Glass";

/** Lets one installed APK talk to any P.B.2003 backend (your GPU server's HTTPS address). */
export default function ServerScreen() {
  const [value, setValue] = useState(serverUrl());
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "error"; msg?: string }>({ kind: "idle" });

  const save = async () => {
    setState({ kind: "busy" });
    try {
      const about = await setServer(value);
      setState({ kind: "ok", msg: `Connected to ${about.name} · ${about.gpu ? "GPU ready" : "CPU mode"}` });
      registerForRenderNotifications();
      setTimeout(() => router.back(), 900);
    } catch (e) {
      setState({ kind: "error", msg: `Couldn't reach that server. Check the address and that it uses HTTPS. (${e instanceof Error ? e.message : String(e)})` });
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, padding: 20, gap: 16 }}>
      <GlassCard>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <Server size={20} color={theme.colors.cyan} />
          <Text style={s.title}>Your P.B.2003 server</Text>
        </View>
        <Label>Server address</Label>
        <TextInput
          value={value}
          onChangeText={setValue}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://api.yourdomain.com"
          placeholderTextColor={theme.colors.inkFaint}
          style={s.input}
          onSubmitEditing={save}
          returnKeyType="done"
        />
        <Text style={s.help}>The HTTPS address of the backend you deployed (see the deploy guide). Renders run there; your phone only uploads and previews.</Text>
        {state.kind === "busy" && <ActivityIndicator color={theme.colors.cyan} style={{ marginTop: 12 }} />}
        {state.msg && <Text style={[s.help, { color: state.kind === "ok" ? theme.colors.cyan : theme.colors.danger, marginTop: 12 }]}>{state.msg}</Text>}
      </GlassCard>
      <GradientButton label="Connect" onPress={save} disabled={state.kind === "busy" || !value.trim()} />
      <Footer />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: theme.font.displayBold, fontSize: 20, color: theme.colors.ink },
  input: {
    height: 50,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: theme.colors.ink,
    fontFamily: theme.font.mono,
    fontSize: 15,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: theme.colors.hairline,
  },
  help: { fontFamily: theme.font.ui, fontSize: 13, lineHeight: 19, color: theme.colors.inkDim, marginTop: 10 },
});
