# P.B.2003 live studio (in-browser)

Single-page version of P.B.2003 that runs entirely on the visitor's device: TensorFlow.js (WebGL) for
Real-ESRGAN super-resolution and Robust Video Matting, WebCodecs + mp4-muxer for frame-accurate MP4 export.
Published at https://claude.ai/artifact/Fnw1BmWzAJnFmgfh4azpV8.

Each model is one JSON file (topology + weight specs + base64 weights) loaded with `tf.io.fromMemory`,
so it can be hosted anywhere that serves static files: `npx serve apps/live` works locally.
Saving uses the claude.ai `downloads` capability; on other hosts, swap `save()` for an <a download> link.

Model sources: @upscalerjs/esrgan-slim and @upscalerjs/esrgan-medium (MIT), Robust Video Matting via
@vladmandic/human-models.
Created by Priyanshu Bhatia.
