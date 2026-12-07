"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download, Layers, Loader2, RotateCcw, Sparkles, Square, X } from "lucide-react";
import {
  TOOLS,
  formatBytes,
  inputsToPayload,
  missingInputs,
  useJobProgress,
  useStudioStore,
  type Asset,
  type InputRole,
  type Job,
  type MediaKind,
  type ToolId,
} from "@pb2003/shared";
import { api, uploadWithProgress } from "@/lib/api";
import { desktop } from "@/lib/desktop";
import { ClientTrimmer } from "./ClientTrimmer";
import { ExportPanel } from "./ExportPanel";
import { MagneticDropzone } from "./MagneticDropzone";
import { ProgressRing } from "./ProgressRing";
import { SplitScreenComparator } from "./SplitScreenComparator";
import { ToolControls } from "./ToolControls";
import { ToolPreview } from "./ToolPreview";
import { Toggle } from "./ui";

const BATCHABLE: ToolId[] = ["enhance", "bg-remove"];
const TRIM_THRESHOLD = 25 * 1024 * 1024;
const EMPTY: Record<string, Asset[]> = {};

function displayKind(url: string | undefined, kind: MediaKind | undefined): MediaKind {
  if (!url) return "image";
  if (/\.(gif|webp|png|jpe?g)(\?|$)/i.test(url)) return "image";
  return kind === "video" ? "video" : "image";
}

export function Studio({ tool }: { tool: ToolId }) {
  const def = TOOLS[tool];
  const inputs = useStudioStore((s) => s.inputs[tool] ?? EMPTY);
  const params = useStudioStore((s) => s.params[tool]);
  const exportOptions = useStudioStore((s) => s.exportOptions);
  const jobs = useStudioStore((s) => s.jobs);
  const activeJobId = useStudioStore((s) => s.activeJobId);
  const { addInput, removeInput, setActiveTool, setActiveJob, upsertJob, setUploading } = useStudioStore.getState();
  const uploading = useStudioStore((s) => s.uploading);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingTrim, setPendingTrim] = useState<{ role: InputRole; file: File } | null>(null);
  const [batch, setBatch] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [runError, setRunError] = useState<string>();

  useEffect(() => {
    setActiveTool(tool);
    setActiveJob(undefined);
  }, [tool, setActiveTool, setActiveJob]);

  const { job, connected } = useJobProgress(api, activeJobId, (j) => {
    desktop()?.setProgress(-1);
    desktop()?.notify(`P.B.2003 • ${def.title}`, j.status === "succeeded" ? "Your render is ready." : j.error ?? `Render ${j.status}`);
  });

  // mirror live progress onto the dock / taskbar when running inside the desktop app
  useEffect(() => {
    if (job?.status === "running" || job?.status === "queued") desktop()?.setProgress(job.progress);
  }, [job?.progress, job?.status]);
  const batchJobs = useMemo(
    () =>
      job?.batchId
        ? Object.values(jobs)
            .filter((j) => j.batchId === job.batchId)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [jobs, job?.batchId],
  );

  /* ───────── uploads ───────── */
  const upload = useCallback(
    async (role: InputRole, file: File, multiple: boolean) => {
      setErrors((e) => ({ ...e, [role.role]: "" }));
      setUploading(role.role, 0);
      try {
        const asset = await uploadWithProgress(file, (p) => setUploading(role.role, p));
        addInput(tool, role.role, asset, multiple);
      } catch (err) {
        setErrors((e) => ({ ...e, [role.role]: err instanceof Error ? err.message : "Upload failed" }));
      } finally {
        setUploading(role.role, undefined);
      }
    },
    [addInput, setUploading, tool],
  );

  const onFiles = (role: InputRole, multiple: boolean) => async (files: File[]) => {
    const [first] = files;
    if (!multiple && first.type.startsWith("video/") && (tool === "editor" || first.size > TRIM_THRESHOLD)) {
      setPendingTrim({ role, file: first });
      return;
    }
    for (const f of files) await upload(role, f, multiple);
  };

  /* ───────── run ───────── */
  const primaryRole = def.inputs[0].role;
  const missing = missingInputs(tool, inputs);
  const consentMissing = tool === "face-swap" && !(params as { consent: boolean }).consent;
  const busy = job && (job.status === "queued" || job.status === "running");

  const run = async () => {
    setRunError(undefined);
    setSubmitting(true);
    try {
      if (batch && (inputs[primaryRole]?.length ?? 0) > 1) {
        const shared = inputsToPayload(Object.fromEntries(Object.entries(inputs).filter(([r]) => r !== primaryRole)));
        const res = await api.createBatch({
          tool,
          items: inputs[primaryRole].map((a) => ({ ...shared, [primaryRole]: a.id })),
          params: params as unknown as Record<string, unknown>,
          export: exportOptions,
        });
        res.jobs.forEach(upsertJob);
        setActiveJob(res.jobs[0]?.id);
      } else {
        const payload = inputsToPayload(inputs);
        if (batch && inputs[primaryRole]?.length) payload[primaryRole] = inputs[primaryRole][0].id;
        const created = await api.createJob({
          tool,
          inputs: payload,
          params: params as unknown as Record<string, unknown>,
          export: exportOptions,
        });
        upsertJob(created);
        setActiveJob(created.id);
      }
    } catch (e) {
      setRunError(e instanceof Error ? e.message : "Could not start render");
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = async () => {
    if (!job) return;
    upsertJob(await api.cancelJob(job.id));
  };

  const reexport = async () => {
    if (!job) return;
    const created = await api.reexport(job.id, exportOptions);
    upsertJob(created);
    setActiveJob(created.id);
  };

  /* ───────── canvas ───────── */
  const primary = inputs[primaryRole]?.[0];
  const aspect = primary?.width && primary?.height ? primary.width / primary.height : 16 / 9;
  const outputIsImage =
    (tool === "enhance" || tool === "bg-remove") && primary?.kind === "image"
      ? true
      : tool === "face-swap"
        ? inputs.target?.[0]?.kind === "image"
        : false;

  return (
    <div className="mx-auto max-w-studio px-5 pb-20 pt-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/" className="pb-mono mb-3 inline-flex items-center gap-1.5 text-xs text-ink-faint hover:text-cyan">
            <ArrowLeft size={13} /> ALL TOOLS
          </Link>
          <h1 className="pb-display text-4xl font-bold md:text-5xl">{def.title}</h1>
          <p className="mt-2 max-w-2xl text-ink-dim">{def.blurb}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {def.pipelines.map((p) => (
            <span key={p} className="pb-mono rounded-md bg-white/5 px-2 py-1 text-[0.65rem] text-ink-faint">
              {p}
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* ───────── left: inputs + controls ───────── */}
        <aside className="space-y-6">
          <section className="glass space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="pb-label">Media</h2>
              {BATCHABLE.includes(tool) && (
                <div className="w-24">
                  <Toggle label="Batch" checked={batch} onChange={setBatch} />
                </div>
              )}
            </div>
            {def.inputs.map((role) => {
              const multiple = role.role === "layer" || (batch && role.role === primaryRole);
              const assets = inputs[role.role] ?? [];
              const trimming = pendingTrim?.role.role === role.role;
              return (
                <div key={role.role} className="space-y-2.5">
                  {trimming ? (
                    <ClientTrimmer
                      file={pendingTrim.file}
                      onCancel={() => setPendingTrim(null)}
                      onDone={(f) => {
                        setPendingTrim(null);
                        void upload(role, f, multiple);
                      }}
                    />
                  ) : (
                    (multiple || assets.length === 0) && (
                      <MagneticDropzone
                        label={role.label}
                        hint={role.hint}
                        accepts={role.accepts}
                        multiple={multiple}
                        compact={def.inputs.length > 1}
                        progress={uploading[role.role]}
                        error={errors[role.role] || undefined}
                        onFiles={onFiles(role, multiple)}
                      />
                    )
                  )}
                  {assets.map((a) => (
                    <div key={a.id} className="asset-chip">
                      {a.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="thumb" src={api.mediaUrl(a.url)} alt="" />
                      ) : a.kind === "video" ? (
                        <video className="thumb" src={api.mediaUrl(a.url)} muted playsInline preload="metadata" />
                      ) : (
                        <span className="thumb grid place-items-center text-xs text-cyan">♪</span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm">{a.filename}</div>
                        <div className="pb-mono text-[0.65rem] text-ink-faint">
                          {[a.width && a.height ? `${a.width}×${a.height}` : null, a.duration ? `${a.duration.toFixed(1)}s` : null, a.fps ? `${Math.round(a.fps)}fps` : null, formatBytes(a.sizeBytes)]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <button className="p-1.5 text-ink-faint hover:text-danger" onClick={() => removeInput(tool, role.role, a.id)} aria-label={`Remove ${a.filename}`}>
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}
          </section>

          <section className="glass p-5">
            <h2 className="pb-label mb-5">Settings</h2>
            <ToolControls tool={tool} inputs={inputs} />
          </section>

          <section className="glass p-5">
            <h2 className="pb-label mb-5">Export</h2>
            <ExportPanel outputIsImage={outputIsImage} />
          </section>

          <div className="pb-action-bar space-y-2">
            {runError && <p className="rounded-xl bg-danger/10 px-4 py-2.5 text-sm text-danger">{runError}</p>}
            {busy ? (
              <button className="pb-btn pb-btn-danger !h-12 w-full" onClick={cancel}>
                <Square size={15} /> Cancel render
              </button>
            ) : (
              <button
                className="pb-btn pb-btn-primary !h-12 w-full"
                disabled={missing.length > 0 || consentMissing || submitting || Object.keys(uploading).length > 0}
                onClick={run}
                title={missing.length ? `Add: ${missing.join(", ")}` : consentMissing ? "Confirm consent to continue" : undefined}
              >
                {submitting ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
                {missing.length
                  ? `Add ${missing[0].toLowerCase()}`
                  : consentMissing
                    ? "Confirm consent to continue"
                    : batch && (inputs[primaryRole]?.length ?? 0) > 1
                      ? `Render batch of ${inputs[primaryRole].length}`
                      : "Render"}
              </button>
            )}
          </div>
        </aside>

        {/* ───────── right: canvas ───────── */}
        <section className="min-w-0 space-y-6">
          <div className="glass glass-strong grid min-h-[420px] place-items-center overflow-hidden p-5 lg:min-h-[560px]">
            <Canvas job={job} connected={connected} primary={primary} aspect={aspect} tool={tool} />
          </div>

          {job?.status === "succeeded" && job.outputUrl && (
            <div className="flex flex-wrap gap-2">
              <a
                className="pb-btn pb-btn-primary"
                href={api.mediaUrl(job.outputUrl)}
                download
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  const d = desktop();
                  if (!d || !job.outputUrl) return;
                  e.preventDefault();
                  void d.saveRender(api.mediaUrl(job.outputUrl)!, `pb2003-${tool}-${job.id.slice(-6)}.${job.outputUrl.split(".").pop()}`);
                }}
              >
                <Download size={16} /> Download {job.outputUrl.split(".").pop()?.toUpperCase()}
              </a>
              <button className="pb-btn pb-btn-ghost" onClick={reexport}>
                <RotateCcw size={15} /> Re-export with current settings
              </button>
              <Link className="pb-btn pb-btn-ghost" href="/gallery">
                <Layers size={15} /> My Creations
              </Link>
            </div>
          )}

          {batchJobs.length > 1 && <BatchQueue jobs={batchJobs} activeId={job?.id} onSelect={setActiveJob} />}
        </section>
      </div>
    </div>
  );
}

function Canvas({ job, connected, primary, aspect, tool }: { job?: Job; connected: boolean; primary?: Asset; aspect: number; tool: ToolId }) {
  if (job?.status === "succeeded" && job.outputUrl) {
    const after = api.mediaUrl(job.outputUrl)!;
    const before = api.mediaUrl(job.originalUrl);
    const afterKind = displayKind(after, job.outputKind);
    if (!before) {
      return afterKind === "video" ? (
        <video src={after} controls autoPlay loop playsInline className="max-h-[70vh] w-full rounded-2xl" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={after} alt="Result" className="max-h-[70vh] rounded-2xl" />
      );
    }
    return (
      <SplitScreenComparator
        className="w-full max-w-4xl"
        before={before}
        beforeKind={displayKind(before, primary?.kind)}
        after={after}
        afterKind={afterKind}
        aspect={aspect}
      />
    );
  }

  if (job && (job.status === "queued" || job.status === "running")) {
    return (
      <div className="glow-halo is-active grid place-items-center py-6">
        <ProgressRing job={job} connected={connected} />
      </div>
    );
  }

  if (job?.status === "failed" || job?.status === "cancelled") {
    return (
      <div className="max-w-md text-center">
        <ProgressRing job={job} size={140} />
        <p className="mt-5 text-sm text-ink-dim">{job.error ?? "Render cancelled."}</p>
      </div>
    );
  }

  if (primary) {
    const src = api.mediaUrl(primary.url);
    return (
      <div className="glow-halo w-full max-w-4xl" style={{ aspectRatio: String(aspect) }}>
        {primary.kind === "video" ? (
          <video src={src} controls muted playsInline className="h-full w-full rounded-2xl object-contain" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="Input preview" className="h-full w-full rounded-2xl object-contain" />
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-xl text-center">
      <div className="relative mx-auto mb-6 aspect-video w-full overflow-hidden rounded-2xl">
        <ToolPreview kind={TOOLS[tool].preview} playing />
      </div>
      <p className="pb-mono text-xs text-ink-faint">Drop media on the left to begin</p>
    </div>
  );
}

function BatchRow({ id, active, onSelect }: { id: string; active: boolean; onSelect: (id: string) => void }) {
  const { job } = useJobProgress(api, id);
  if (!job) return null;
  const p = job.status === "succeeded" ? 1 : job.progress;
  return (
    <button
      onClick={() => onSelect(id)}
      className={`flex w-full items-center gap-4 rounded-xl px-3 py-2.5 text-left transition ${active ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"}`}
    >
      <span className="pb-mono w-24 truncate text-xs text-ink-dim">{job.id.slice(-8)}</span>
      <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-cyan to-violet-bright transition-[width] duration-500" style={{ width: `${p * 100}%` }} />
      </span>
      <span className={`pb-mono w-20 text-right text-xs ${job.status === "failed" ? "text-danger" : job.status === "succeeded" ? "text-cyan" : "text-ink-dim"}`}>
        {job.status === "running" ? `${Math.round(p * 100)}%` : job.status}
      </span>
    </button>
  );
}

function BatchQueue({ jobs, activeId, onSelect }: { jobs: Job[]; activeId?: string; onSelect: (id: string) => void }) {
  const done = jobs.filter((j) => j.status === "succeeded").length;
  return (
    <div className="glass p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="pb-label">Batch queue</h3>
        <span className="pb-mono text-xs text-ink-dim">
          {done}/{jobs.length} complete
        </span>
      </div>
      <div className="space-y-1">
        {jobs.map((j) => (
          <BatchRow key={j.id} id={j.id} active={j.id === activeId} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
}
