"use client";

import { create } from "zustand";
import type { Asset, ExportOptions, Job, ToolId, ToolParams } from "./types";
import { DEFAULT_EXPORT, TOOLS } from "./tools";

type ParamsState = { [K in ToolId]: ToolParams[K] };

export interface StudioState {
  activeTool: ToolId;
  /** tool -> role -> assets (layers can hold several) */
  inputs: Partial<Record<ToolId, Record<string, Asset[]>>>;
  params: ParamsState;
  exportOptions: ExportOptions;
  jobs: Record<string, Job>;
  activeJobId?: string;
  uploading: Record<string, number>; // role -> 0..1

  setActiveTool: (t: ToolId) => void;
  addInput: (tool: ToolId, role: string, asset: Asset, multiple?: boolean) => void;
  removeInput: (tool: ToolId, role: string, assetId: string) => void;
  clearInputs: (tool: ToolId) => void;
  setParams: <K extends ToolId>(tool: K, patch: Partial<ToolParams[K]>) => void;
  resetParams: (tool: ToolId) => void;
  setExport: (patch: Partial<ExportOptions>) => void;
  upsertJob: (job: Job) => void;
  setActiveJob: (id?: string) => void;
  setUploading: (role: string, p?: number) => void;
}

const initialParams = Object.fromEntries(
  Object.values(TOOLS).map((t) => [t.id, structuredCloneSafe(t.defaults)]),
) as ParamsState;

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export const useStudioStore = create<StudioState>()((set) => ({
  activeTool: "animate",
  inputs: {},
  params: initialParams,
  exportOptions: DEFAULT_EXPORT,
  jobs: {},
  activeJobId: undefined,
  uploading: {},

  setActiveTool: (t) => set({ activeTool: t }),

  addInput: (tool, role, asset, multiple) =>
    set((s) => {
      const toolInputs = { ...(s.inputs[tool] ?? {}) };
      toolInputs[role] = multiple ? [...(toolInputs[role] ?? []), asset] : [asset];
      return { inputs: { ...s.inputs, [tool]: toolInputs } };
    }),

  removeInput: (tool, role, assetId) =>
    set((s) => {
      const toolInputs = { ...(s.inputs[tool] ?? {}) };
      toolInputs[role] = (toolInputs[role] ?? []).filter((a) => a.id !== assetId);
      return { inputs: { ...s.inputs, [tool]: toolInputs } };
    }),

  clearInputs: (tool) => set((s) => ({ inputs: { ...s.inputs, [tool]: {} } })),

  setParams: (tool, patch) =>
    set((s) => ({ params: { ...s.params, [tool]: { ...s.params[tool], ...patch } } })),

  resetParams: (tool) =>
    set((s) => ({ params: { ...s.params, [tool]: structuredCloneSafe(TOOLS[tool].defaults) } })),

  setExport: (patch) => set((s) => ({ exportOptions: { ...s.exportOptions, ...patch } })),

  upsertJob: (job) => set((s) => ({ jobs: { ...s.jobs, [job.id]: { ...s.jobs[job.id], ...job } } })),

  setActiveJob: (id) => set({ activeJobId: id }),

  setUploading: (role, p) =>
    set((s) => {
      const next = { ...s.uploading };
      if (p === undefined) delete next[role];
      else next[role] = p;
      return { uploading: next };
    }),
}));

/** Flatten store inputs into the `{ role: assetId }` map the API expects. Multi-asset roles become role.0, role.1… */
export function inputsToPayload(roles: Record<string, Asset[]> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [role, assets] of Object.entries(roles ?? {})) {
    if (assets.length === 1) out[role] = assets[0].id;
    else assets.forEach((a, i) => (out[`${role}.${i}`] = a.id));
  }
  return out;
}

export function missingInputs(tool: ToolId, roles: Record<string, Asset[]> | undefined): string[] {
  return TOOLS[tool].inputs
    .filter((r) => !r.optional && !(roles?.[r.role]?.length))
    .map((r) => r.label);
}
