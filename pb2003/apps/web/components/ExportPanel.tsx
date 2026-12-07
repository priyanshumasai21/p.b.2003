"use client";

import { useStudioStore, type ExportOptions } from "@pb2003/shared";
import { Segmented } from "./ui";

const FORMATS: { value: ExportOptions["format"]; label: string; video: boolean; image: boolean }[] = [
  { value: "mp4", label: "MP4", video: true, image: false },
  { value: "mov", label: "MOV", video: true, image: false },
  { value: "gif", label: "GIF", video: true, image: false },
  { value: "png", label: "PNG", video: true, image: true },
  { value: "webp", label: "WEBP", video: true, image: true },
];

export function ExportPanel({ outputIsImage }: { outputIsImage: boolean }) {
  const exp = useStudioStore((s) => s.exportOptions);
  const setExport = useStudioStore((s) => s.setExport);
  const formats = FORMATS.filter((f) => (outputIsImage ? f.image : f.video));
  const format = formats.some((f) => f.value === exp.format) ? exp.format : formats[0].value;

  return (
    <div className="space-y-5">
      <Segmented
        label="Format"
        value={format}
        options={formats.map((f) => ({ value: f.value, label: f.label }))}
        onChange={(v) => setExport({ format: v })}
        hint={
          format === "mov"
            ? "ProRes 422 HQ — or ProRes 4444 with alpha for transparent cut-outs."
            : format === "png" && !outputIsImage
              ? "Exports a poster frame from the middle of the clip."
              : undefined
        }
      />
      <Segmented
        label="Resolution"
        value={exp.resolution}
        options={[
          { value: "source", label: "Source" },
          { value: "720p", label: "720p" },
          { value: "1080p", label: "1080p" },
          { value: "2160p", label: "4K" },
        ]}
        onChange={(resolution) => setExport({ resolution })}
      />
      {!outputIsImage && format !== "gif" && format !== "png" && (
        <Segmented
          label="Bitrate"
          value={exp.bitrate}
          options={[
            { value: "auto", label: "Auto" },
            { value: "8M", label: "8M" },
            { value: "16M", label: "16M" },
            { value: "35M", label: "35M" },
            { value: "60M", label: "60M" },
          ]}
          onChange={(bitrate) => setExport({ bitrate })}
        />
      )}
    </div>
  );
}
