import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import * as Haptics from "expo-haptics";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { Camera, Download, ImagePlus, SlidersHorizontal, Sparkles, X } from "lucide-react-native";
import {
  TOOLS,
  inputsToPayload,
  isToolId,
  missingInputs,
  useJobProgress,
  useStudioStore,
  type Asset,
  type InputRole,
  type Job,
  type ToolId,
} from "@pb2003/shared";
import { api, hasServer } from "@/lib/api";
import { LIVE_TOOL } from "@/lib/live";
import { captureWithCamera, pickFromLibrary, saveOrShare, type PickedMedia } from "@/lib/media";
import { localRenderDone } from "@/lib/notifications";
import { theme } from "@/lib/theme";
import { Footer, GhostButton, GlassCard, GradientButton, Label } from "@/components/Glass";
import { ParamsSheet } from "@/components/ParamsSheet";
import { ProgressRing } from "@/components/ProgressRing";

export default function StudioScreen() {
  const { tool: raw, job: jobParam } = useLocalSearchParams<{ tool: string; job?: string }>();
  if (!raw || !isToolId(raw)) return <Text style={{ color: "#fff", padding: 20 }}>Unknown tool</Text>;
  return <StudioInner tool={raw} initialJob={jobParam || undefined} />;
}

const EMPTY: Record<string, Asset[]> = {};

function StudioInner({ tool, initialJob }: { tool: ToolId; initialJob?: string }) {
  const def = TOOLS[tool];
  const sheet = useRef<BottomSheetModal>(null);
  const inputs = useStudioStore((s) => s.inputs[tool] ?? EMPTY);
  const params = useStudioStore((s) => s.params[tool]);
  const exportOptions = useStudioStore((s) => s.exportOptions);
  const activeJobId = useStudioStore((s) => s.activeJobId);
  const { addInput, removeInput, setActiveJob, upsertJob } = useStudioStore.getState();
  const [uploading, setUploading] = useState<string | null>(null);
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    setActiveJob(initialJob);
  }, [initialJob, setActiveJob]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => (appState.current = s));
    return () => sub.remove();
  }, []);

  const onDone = useCallback(
    (j: Job) => {
      Haptics.notificationAsync(j.status === "succeeded" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
      if (appState.current !== "active") {
        localRenderDone(`P.B.2003 • ${def.title}`, j.status === "succeeded" ? "Your render is ready." : j.error ?? "Render failed.");
      }
    },
    [def.title],
  );
  const { job } = useJobProgress(api, activeJobId, onDone);

  const add = async (role: InputRole, from: "library" | "camera") => {
    const multiple = role.role === "layer";
    const picked: PickedMedia[] = from === "camera" ? await captureWithCamera(role.accepts) : await pickFromLibrary(role.accepts, multiple);
    for (const m of picked) {
      setUploading(role.role);
      try {
        addInput(tool, role.role, await api.upload(m.source), multiple);
      } catch (e) {
        Alert.alert(
          "Couldn't reach your P.B.2003 server",
          hasServer()
            ? `Check that the server is running and the address under Server is right. (${e instanceof Error ? e.message : String(e)})`
            : "This version of the tool runs on a GPU server, and none is connected. The on-device version works without one.",
          [
            { text: "Use on-device version", onPress: () => router.replace({ pathname: "/live", params: { tool: LIVE_TOOL[tool] } }) },
            { text: "Connect a server", onPress: () => router.push("/server") },
            { text: "Cancel", style: "cancel" },
          ],
        );
      } finally {
        setUploading(null);
      }
    }
  };

  const missing = missingInputs(tool, inputs);
  const consentMissing = tool === "face-swap" && !(params as { consent: boolean }).consent;
  const running = job?.status === "queued" || job?.status === "running";

  const run = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const created = await api.createJob({ tool, inputs: inputsToPayload(inputs), params: params as unknown as Record<string, unknown>, export: exportOptions });
      upsertJob(created);
      setActiveJob(created.id);
    } catch (e) {
      Alert.alert("Couldn't start render", e instanceof Error ? e.message : String(e));
    }
  };

  const primary = inputs[def.inputs[0].role]?.[0];
  const imageOut = (tool === "enhance" || tool === "bg-remove") && primary?.kind === "image";

  return (
    <>
      <Stack.Screen options={{ title: def.short }} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <View>
          <Text style={s.h1}>{def.title}</Text>
          <Text style={s.blurb}>{def.blurb}</Text>
        </View>

        <GlassCard>
          <Label>Media</Label>
          <View style={{ gap: 14 }}>
            {def.inputs.map((role) => (
              <View key={role.role} style={{ gap: 8 }}>
                <Text style={s.role}>
                  {role.label}
                  {uploading === role.role ? "  · uploading…" : ""}
                </Text>
                {(inputs[role.role] ?? []).map((a) => (
                  <View key={a.id} style={s.chip}>
                    {a.kind === "image" ? <Image source={{ uri: api.mediaUrl(a.url) }} style={s.thumb} contentFit="cover" /> : <View style={[s.thumb, s.thumbAlt]}><Text style={{ color: theme.colors.cyan }}>{a.kind === "video" ? "▶" : "♪"}</Text></View>}
                    <Text style={s.chipText} numberOfLines={1}>
                      {a.filename}
                    </Text>
                    <X size={18} color={theme.colors.inkFaint} onPress={() => removeInput(tool, role.role, a.id)} />
                  </View>
                ))}
                {(role.role === "layer" || !(inputs[role.role]?.length)) && (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <GhostButton label="Library" icon={<ImagePlus size={16} color={theme.colors.ink} />} onPress={() => add(role, "library")} />
                    </View>
                    {!role.accepts.every((k) => k === "audio") && (
                      <View style={{ flex: 1 }}>
                        <GhostButton label="Camera" icon={<Camera size={16} color={theme.colors.ink} />} onPress={() => add(role, "camera")} />
                      </View>
                    )}
                  </View>
                )}
              </View>
            ))}
          </View>
        </GlassCard>

        <GhostButton label="Settings & export" icon={<SlidersHorizontal size={16} color={theme.colors.ink} />} onPress={() => sheet.current?.present()} />

        <GlassCard>
          <View style={{ alignItems: "center", paddingVertical: 12 }}>
            {job?.status === "succeeded" && job.outputUrl ? <Result job={job} /> : job ? <ProgressRing job={job} /> : <Text style={s.idle}>Add media, then tap Render.</Text>}
            {job?.status === "failed" && <Text style={s.err}>{job.error}</Text>}
          </View>
        </GlassCard>

        {running ? (
          <GhostButton label="Cancel render" onPress={() => job && api.cancelJob(job.id).then(upsertJob)} />
        ) : (
          <GradientButton
            label={missing.length ? `Add ${missing[0].toLowerCase()}` : consentMissing ? "Confirm consent in Settings" : "Render"}
            icon={<Sparkles size={18} color={theme.colors.bg} />}
            disabled={missing.length > 0 || consentMissing || uploading !== null}
            onPress={run}
          />
        )}
        <Footer />
      </ScrollView>
      <ParamsSheet ref={sheet} tool={tool} imageOut={imageOut} />
    </>
  );
}

function Result({ job }: { job: Job }) {
  const url = api.mediaUrl(job.outputUrl)!;
  const isVideo = job.outputKind === "video" && /\.(mp4|mov)$/i.test(url);
  const player = useVideoPlayer(isVideo ? url : null, (p) => {
    p.loop = true;
    p.play();
  });
  const [saving, setSaving] = useState(false);

  return (
    <View style={{ width: "100%", gap: 14 }}>
      {isVideo ? (
        <VideoView player={player} style={s.media} contentFit="contain" nativeControls />
      ) : (
        <Image source={{ uri: url }} style={s.media} contentFit="contain" />
      )}
      <Text style={s.tele}>
        {job.telemetry?.engine?.toUpperCase()} · {job.telemetry?.resolution}
      </Text>
      <GradientButton
        label={saving ? "Saving…" : "Save to Photos"}
        icon={<Download size={18} color={theme.colors.bg} />}
        disabled={saving}
        onPress={async () => {
          setSaving(true);
          try {
            const how = await saveOrShare(url);
            if (how === "saved") Alert.alert("Saved", "Your creation is in your photo library.");
          } catch (e) {
            Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
          } finally {
            setSaving(false);
          }
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  h1: { fontFamily: theme.font.display, fontSize: 32, color: theme.colors.ink, letterSpacing: -1 },
  blurb: { fontFamily: theme.font.ui, fontSize: 14, lineHeight: 20, color: theme.colors.inkDim, marginTop: 6 },
  role: { fontFamily: theme.font.uiMedium, fontSize: 14, color: theme.colors.ink },
  chip: { flexDirection: "row", alignItems: "center", gap: 10, padding: 6, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.04)" },
  chipText: { flex: 1, fontFamily: theme.font.ui, fontSize: 13, color: theme.colors.ink },
  thumb: { width: 40, height: 40, borderRadius: 10, backgroundColor: theme.colors.bg3 },
  thumbAlt: { alignItems: "center", justifyContent: "center" },
  idle: { fontFamily: theme.font.mono, fontSize: 12, color: theme.colors.inkFaint, paddingVertical: 40 },
  err: { fontFamily: theme.font.ui, fontSize: 13, color: theme.colors.danger, textAlign: "center", marginTop: 12 },
  media: { width: "100%", aspectRatio: 1, borderRadius: 16, backgroundColor: "#000" },
  tele: { fontFamily: theme.font.mono, fontSize: 11, color: theme.colors.inkDim, textAlign: "center" },
});
