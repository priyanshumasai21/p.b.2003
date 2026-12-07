import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOOLS, TOOL_LIST, isToolId } from "@pb2003/shared";
import { Studio } from "@/components/Studio";

export function generateStaticParams() {
  return TOOL_LIST.map((t) => ({ tool: t.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }): Promise<Metadata> {
  const { tool } = await params;
  return isToolId(tool) ? { title: TOOLS[tool].title, description: TOOLS[tool].blurb } : {};
}

export default async function StudioPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (!isToolId(tool)) notFound();
  return <Studio tool={tool} />;
}
