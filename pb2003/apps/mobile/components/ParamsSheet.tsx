import { BottomSheetModal, BottomSheetScrollView, BottomSheetBackdrop } from "@gorhom/bottom-sheet";
import Slider from "@react-native-community/slider";
import { forwardRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useStudioStore, type ExportOptions, type ToolId } from "@pb2003/shared";
import { theme } from "@/lib/theme";
import { Label } from "./Glass";

/* ───────── primitives ───────── */
function Seg<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={{ marginBottom: 22 }}>
      <Label>{label}</Label>
      <View style={s.seg}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[s.segBtn, on && s.segOn]}>
              <Text style={[s.segText, on && { color: theme.colors.ink }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Range({ label, value, min = 0, max = 1, step = 0.01, format = (v: number) => v.toFixed(2), onChange }: { label: string; value: number; min?: number; max?: number; step?: number; format?: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Label>{label}</Label>
        <Text style={s.val}>{format(value)}</Text>
      </View>
      <Slider value={value} minimumValue={min} maximumValue={max} step={step} onValueChange={onChange} minimumTrackTintColor={theme.colors.cyan} maximumTrackTintColor="rgba(255,255,255,0.12)" thumbTintColor="#fff" />
    </View>
  );
}

function Flag({ label, value, onChange, children }: { label: string; value: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <View style={s.flag}>
      <View style={{ flex: 1 }}>
        <Text style={s.flagText}>{label}</Text>
        {children}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.colors.cyan, false: "rgba(255,255,255,0.15)" }} thumbColor="#fff" />
    </View>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/* ───────── per-tool controls (mobile subset of the web studio) ───────── */
function Controls({ tool }: { tool: ToolId }) {
  const params = useStudioStore((st) => st.params);
  const set = useStudioStore((st) => st.setParams);

  switch (tool) {
    case "animate": {
      const p = params.animate;
      return (
        <>
          <Seg label="Engine" value={p.engine} options={[{ value: "liveportrait", label: "LivePortrait" }, { value: "wan2.1", label: "Wan 2.1" }, { value: "fallback", label: "Camera" }]} onChange={(engine) => set("animate", { engine })} />
          <Seg label="Motion" value={p.motionPreset} options={[{ value: "subtle-smile", label: "Smile" }, { value: "nod", label: "Nod" }, { value: "zoom-in", label: "Zoom" }, { value: "parallax", label: "Parallax" }]} onChange={(motionPreset) => set("animate", { motionPreset })} />
          <Range label="Duration" value={p.durationSeconds} min={2} max={10} step={1} format={(v) => `${v}s`} onChange={(durationSeconds) => set("animate", { durationSeconds })} />
        </>
      );
    }
    case "talking-head": {
      const p = params["talking-head"];
      return (
        <>
          <Seg label="Engine" value={p.engine} options={[{ value: "sadtalker", label: "SadTalker" }, { value: "wav2lip", label: "Wav2Lip" }]} onChange={(engine) => set("talking-head", { engine })} />
          <Flag label="Face enhancement" value={p.enhanceFace} onChange={(enhanceFace) => set("talking-head", { enhanceFace })} />
          <Flag label="Still head" value={p.still} onChange={(still) => set("talking-head", { still })} />
        </>
      );
    }
    case "enhance": {
      const p = params.enhance;
      return (
        <>
          <Seg label="Upscale" value={p.scale} options={[{ value: 1, label: "Off" }, { value: 2, label: "2×" }, { value: 4, label: "4×" }]} onChange={(scale) => set("enhance", { scale })} />
          <Seg label="Frame interpolation" value={p.interpolate} options={[{ value: 1, label: "Off" }, { value: 2, label: "60fps" }, { value: 4, label: "120fps" }]} onChange={(interpolate) => set("enhance", { interpolate })} />
          <Range label="Denoise" value={p.denoise} format={pct} onChange={(denoise) => set("enhance", { denoise })} />
          <Range label="Sharpen" value={p.sharpen} format={pct} onChange={(sharpen) => set("enhance", { sharpen })} />
          <Flag label="Low-light boost" value={p.lowLight} onChange={(lowLight) => set("enhance", { lowLight })} />
          <Flag label="Face enhancement" value={p.faceEnhance} onChange={(faceEnhance) => set("enhance", { faceEnhance })} />
        </>
      );
    }
    case "face-swap": {
      const p = params["face-swap"];
      return (
        <>
          <Seg label="Faces" value={p.mode === "map" ? "single" : p.mode} options={[{ value: "single", label: "Largest" }, { value: "all", label: "Every face" }]} onChange={(mode) => set("face-swap", { mode })} />
          <Seg label="Restoration" value={p.restore} options={[{ value: "codeformer", label: "CodeFormer" }, { value: "gfpgan", label: "GFPGAN" }, { value: "none", label: "None" }]} onChange={(restore) => set("face-swap", { restore })} />
          {p.restore !== "none" && <Range label="Fidelity" value={p.fidelity} onChange={(fidelity) => set("face-swap", { fidelity })} />}
          <View style={s.consent}>
            <Flag label="I have consent from everyone pictured" value={p.consent} onChange={(consent) => set("face-swap", { consent })}>
              <Text style={s.flagSub}>Required. Don&apos;t use results to deceive, harass or impersonate.</Text>
            </Flag>
            <Flag label="AI-disclosure watermark" value={p.watermark} onChange={(watermark) => set("face-swap", { watermark })} />
          </View>
        </>
      );
    }
    case "bg-remove": {
      const p = params["bg-remove"];
      return (
        <>
          <Seg label="Engine" value={p.engine} options={[{ value: "rembg", label: "rembg" }, { value: "sam2", label: "SAM 2" }]} onChange={(engine) => set("bg-remove", { engine })} />
          <Seg label="Background" value={p.background} options={[{ value: "transparent", label: "Alpha" }, { value: "color", label: "Colour" }, { value: "blur", label: "Blur" }]} onChange={(background) => set("bg-remove", { background })} />
        </>
      );
    }
    case "editor": {
      const p = params.editor;
      const aspect = p.ops.find((o) => o.op === "aspect");
      const has = (op: string) => p.ops.some((o) => o.op === op);
      const toggle = (op: "audio-denoise" | "captions", on: boolean) =>
        set("editor", {
          ops: on
            ? [...p.ops, op === "captions" ? { op, burnIn: true, style: "bold" as const } : { op, strength: 0.5 }]
            : p.ops.filter((o) => o.op !== op),
        });
      return (
        <>
          <Seg
            label="Reframe"
            value={aspect && aspect.op === "aspect" ? aspect.ratio : "16:9"}
            options={[{ value: "9:16", label: "9:16" }, { value: "1:1", label: "1:1" }, { value: "4:5", label: "4:5" }, { value: "16:9", label: "16:9" }]}
            onChange={(ratio) => set("editor", { ops: [...p.ops.filter((o) => o.op !== "aspect"), { op: "aspect", ratio, mode: "blur-pad" }] })}
          />
          <Flag label="Clean up audio" value={has("audio-denoise")} onChange={(v) => toggle("audio-denoise", v)} />
          <Flag label="Auto-captions" value={has("captions")} onChange={(v) => toggle("captions", v)} />
        </>
      );
    }
    case "overlay":
      return <Text style={s.flagSub}>Layers are placed top-right with a fade. Fine-tune the timeline in the web studio.</Text>;
  }
}

function ExportControls({ imageOut }: { imageOut: boolean }) {
  const exp = useStudioStore((st) => st.exportOptions);
  const setExport = useStudioStore((st) => st.setExport);
  const formats: { value: ExportOptions["format"]; label: string }[] = imageOut
    ? [{ value: "png", label: "PNG" }, { value: "webp", label: "WEBP" }]
    : [{ value: "mp4", label: "MP4" }, { value: "mov", label: "MOV" }, { value: "gif", label: "GIF" }];
  return (
    <>
      <Seg label="Format" value={formats.some((f) => f.value === exp.format) ? exp.format : formats[0].value} options={formats} onChange={(format) => setExport({ format })} />
      <Seg label="Resolution" value={exp.resolution} options={[{ value: "source", label: "Source" }, { value: "1080p", label: "1080p" }, { value: "2160p", label: "4K" }]} onChange={(resolution) => setExport({ resolution })} />
    </>
  );
}

/** Mobile bottom-sheet controls for tool settings + export presets. */
export const ParamsSheet = forwardRef<BottomSheetModal, { tool: ToolId; imageOut: boolean }>(function ParamsSheet({ tool, imageOut }, ref) {
  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={["55%", "90%"]}
      backgroundStyle={{ backgroundColor: theme.colors.bg2 }}
      handleIndicatorStyle={{ backgroundColor: theme.colors.inkFaint }}
      backdropComponent={(p) => <BottomSheetBackdrop {...p} disappearsOnIndex={-1} appearsOnIndex={0} opacity={0.6} />}
    >
      <BottomSheetScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }}>
        <Text style={s.title}>Settings</Text>
        <Controls tool={tool} />
        <Text style={[s.title, { marginTop: 10 }]}>Export</Text>
        <ExportControls imageOut={imageOut} />
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
});

const s = StyleSheet.create({
  title: { fontFamily: theme.font.displayBold, fontSize: 22, color: theme.colors.ink, marginBottom: 18 },
  seg: { flexDirection: "row", padding: 3, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.04)", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.hairline },
  segBtn: { flex: 1, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  segOn: { backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(0,245,212,0.4)" },
  segText: { fontFamily: theme.font.uiMedium, fontSize: 13, color: theme.colors.inkDim },
  val: { fontFamily: theme.font.mono, fontSize: 12, color: theme.colors.cyan },
  flag: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 },
  flagText: { fontFamily: theme.font.ui, fontSize: 15, color: theme.colors.ink },
  flagSub: { fontFamily: theme.font.ui, fontSize: 12, color: theme.colors.inkFaint, marginTop: 2, lineHeight: 17 },
  consent: { padding: 14, borderRadius: 16, backgroundColor: "rgba(123,44,191,0.12)", borderWidth: 1, borderColor: "rgba(123,44,191,0.4)", marginTop: 4 },
});
