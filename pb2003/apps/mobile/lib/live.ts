/** The in-browser P.B.2003 Studio (GitHub Pages): every tool runs on the phone's GPU, no server. */
export const LIVE_STUDIO_URL = process.env.EXPO_PUBLIC_LIVE_URL ?? "https://priyanshumasai21.github.io/p.b.2003/";

/** App tool ids → the live studio's page for the same tool. */
export const LIVE_TOOL: Record<string, string> = {
  animate: "animate",
  "talking-head": "talking",
  overlay: "overlay",
  enhance: "enhance",
  "face-swap": "faceswap",
  "bg-remove": "cutout",
  editor: "reframe",
  creations: "creations",
};
