"use client";

import { useId, type ReactNode } from "react";

export function Field({ label, hint, children, aside }: { label: string; hint?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="pb-label">{label}</span>
        {aside}
      </div>
      {children}
      {hint && <p className="text-xs leading-relaxed text-ink-faint">{hint}</p>}
    </div>
  );
}

export function Slider({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  format = (v) => v.toFixed(2),
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  hint?: string;
}) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <Field
      label={label}
      hint={hint}
      aside={
        <output htmlFor={id} className="pb-mono text-xs text-cyan">
          {format(value)}
        </output>
      }
    >
      <input
        id={id}
        type="range"
        className="pb-range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        style={{ ["--val" as string]: `${pct}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-sm text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-ink-faint">{description}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} className="pb-toggle" onClick={() => onChange(!checked)}>
        <span className="sr-only">{label}</span>
      </button>
    </label>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="pb-seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={o.value === value}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className="disabled:opacity-40"
          >
            {o.label}
          </button>
        ))}
      </div>
    </Field>
  );
}
