import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

// Photos straight off a phone camera are 3000–4000px across and a few MB,
// which is slow and costly on island mobile data. The server keeps nothing
// bigger than this anyway (backend/src/routes/uploads.ts MAX_SIDE), so the
// phone shrinks a photo to it before sending: usually a tenth of the bytes.
// Smaller photos, GIFs and videos go as they are, and if anything about the
// shrinking fails the original is sent instead.
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.8;

export async function shrinkImage(uri: string, mime: string): Promise<{ uri: string; mime: string }> {
  if (!mime.startsWith("image/") || mime === "image/gif") return { uri, mime };
  const context = ImageManipulator.manipulate(uri);
  try {
    const { width, height } = await context.renderAsync();
    if (Math.max(width, height) <= MAX_SIDE) return { uri, mime };
    context.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    const resized = await context.renderAsync();
    // PNG keeps its transparency (shop logos); everything else becomes JPEG,
    // which also turns iPhone HEIC photos into something every browser shows.
    const png = mime === "image/png";
    const saved = await resized.saveAsync({ compress: JPEG_QUALITY, format: png ? SaveFormat.PNG : SaveFormat.JPEG });
    return { uri: saved.uri, mime: png ? "image/png" : "image/jpeg" };
  } catch {
    return { uri, mime };
  } finally {
    context.release();
  }
}
