import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import multer from "multer";
import sharp from "sharp";
import { safeRouter } from "../http.js";

export const UPLOAD_DIR = path.resolve("uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_BYTES = 50 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/gif": ".gif",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
};

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${EXTENSIONS[file.mimetype] ?? ""}`),
  }),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in EXTENSIONS),
});

// Every upload is opened and rewritten before anyone can see it:
//  - it must really be a photo or a video (the type a browser or app claims
//    isn't trusted), or it's refused and deleted;
//  - hidden details are removed: photos and videos from phones carry where
//    they were taken (GPS), often a seller's home, plus the phone model.
// Photos are also shrunk to at most 1600px on the long side, so feeds load
// fast on mobile data. JPEG and HEIC become JPEG, PNG and WebP become WebP
// (keeps transparency), GIF stays GIF. Videos keep their picture and sound
// untouched (copied, not re-encoded); only their metadata goes.
const MAX_SIDE = 1600;
type Cleaned = { name: string; size: number } | { error: string };
const REJECT_PHOTO = "That file isn't a photo we can open. Please send a JPG or PNG.";
const REJECT_VIDEO = "That file isn't a video we can open. Please send an MP4 or MOV.";

async function cleanPhoto(file: Express.Multer.File): Promise<Cleaned> {
  try {
    const gif = file.mimetype === "image/gif";
    const toJpeg = file.mimetype === "image/jpeg" || file.mimetype === "image/heic";
    const ext = gif ? ".gif" : toJpeg ? ".jpg" : ".webp";
    // sharp writes no metadata unless asked (.withMetadata), so GPS is gone.
    let pipeline = sharp(file.path, { animated: gif, limitInputPixels: 100_000_000 }).rotate();
    pipeline = pipeline.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true });
    const out = await (gif ? pipeline.gif() : toJpeg ? pipeline.jpeg({ quality: 80, mozjpeg: true }) : pipeline.webp({ quality: 82 })).toBuffer();
    const name = file.filename.replace(/\.\w+$/, "") + ext;
    await fs.promises.writeFile(path.join(UPLOAD_DIR, name), out);
    if (name !== file.filename) await fs.promises.unlink(file.path).catch(() => {});
    return { name, size: out.length };
  } catch (e) {
    console.warn("Refused an upload that isn't a readable photo:", (e as Error).message);
    await fs.promises.unlink(file.path).catch(() => {});
    return { error: REJECT_PHOTO };
  }
}

const run = (cmd: string, args: string[]) =>
  new Promise<string>((resolve, reject) =>
    execFile(cmd, args, { timeout: 120_000, maxBuffer: 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)))
  );

// Whether ffmpeg is installed (it is in the production image). Without it,
// videos are still checked by their first bytes, but keep their metadata.
let ffmpeg: boolean | null = null;
async function hasFfmpeg() {
  if (ffmpeg === null) ffmpeg = await run("ffprobe", ["-version"]).then(() => true, () => false);
  return ffmpeg;
}

async function looksLikeVideo(file: string) {
  const fd = await fs.promises.open(file, "r");
  try {
    const b = Buffer.alloc(12);
    await fd.read(b, 0, 12, 0);
    // MP4/MOV: "ftyp" (or an older "moov"/"wide"/"mdat" box) at byte 4. WebM: EBML header.
    return ["ftyp", "moov", "wide", "mdat", "free"].includes(b.toString("latin1", 4, 8)) || b.readUInt32BE(0) === 0x1a45dfa3;
  } finally {
    await fd.close();
  }
}

async function cleanVideo(file: Express.Multer.File): Promise<Cleaned> {
  const reject = async () => {
    await fs.promises.unlink(file.path).catch(() => {});
    return { error: REJECT_VIDEO };
  };
  try {
    if (!(await looksLikeVideo(file.path))) return reject();
    if (!(await hasFfmpeg())) return { name: file.filename, size: file.size };
    const probe = JSON.parse(await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "json", file.path]));
    if (!probe.streams?.some((st: { codec_type?: string }) => st.codec_type === "video")) return reject();
    const out = file.path.replace(/(\.\w+)$/, ".clean$1");
    const mp4 = !file.filename.endsWith(".webm");
    await run("ffmpeg", ["-v", "error", "-y", "-i", file.path, "-map", "0:v", "-map", "0:a?", "-c", "copy", "-map_metadata", "-1", "-map_chapters", "-1",
      ...(mp4 ? ["-movflags", "+faststart"] : []), out]);
    await fs.promises.rename(out, file.path);
    return { name: file.filename, size: (await fs.promises.stat(file.path)).size };
  } catch (e) {
    console.warn("Refused an upload that isn't a readable video:", (e as Error).message);
    return reject();
  }
}

export const uploadsRouter = safeRouter();

// Accepts one photo or video (multipart field "file") and returns its public
// path. Paths are relative (/uploads/…) so every client resolves them against
// whichever API host it talks to.
uploadsRouter.post("/", (req, res) => {
  upload.single("file")(req, res, async (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "That file is too big. Videos and photos can be up to 50 MB." });
    }
    if (err) return res.status(400).json({ error: "That upload didn't work. Please try again." });
    if (!req.file) return res.status(400).json({ error: "Only photos (JPG, PNG, WebP, HEIC) and videos (MP4, MOV) can be sent." });
    const type = req.file.mimetype.startsWith("video/") ? "VIDEO" : "IMAGE";
    const cleaned = type === "IMAGE" ? await cleanPhoto(req.file) : await cleanVideo(req.file);
    if ("error" in cleaned) return res.status(400).json({ error: cleaned.error });
    res.status(201).json({ url: `/uploads/${cleaned.name}`, type, size: cleaned.size });
  });
});

// Small copies of listing photos for cards and lists: /uploads/w/400/<file>.
// A card is ~170pt wide, so it needs ~400px, not the 1600px original (often
// a tenth of the bytes on mobile data). Made on first ask with sharp, kept on
// disk next to the originals, then served like any upload (cached 30 days).
const THUMB_WIDTHS = new Set([200, 400, 800]);
const THUMB_DIR = path.join(UPLOAD_DIR, ".thumbs");
fs.mkdirSync(THUMB_DIR, { recursive: true });
const making = new Map<string, Promise<void>>();

uploadsRouter.get("/w/:width/:name", async (req, res, next) => {
  const width = Number(req.params.width);
  const name = req.params.name;
  // Only plain upload names (no paths) and only still images.
  if (!THUMB_WIDTHS.has(width) || !/^[\w-]+\.(jpg|jpeg|png|webp)$/i.test(name)) return next();
  const source = path.join(UPLOAD_DIR, name);
  const out = path.join(THUMB_DIR, `${width}-${name.replace(/\.\w+$/, "")}.webp`);
  try {
    if (!fs.existsSync(out)) {
      if (!fs.existsSync(source)) return next();
      let job = making.get(out);
      if (!job) {
        job = sharp(source)
          .rotate()
          .resize({ width, height: Math.round(width * 1.5), fit: "inside", withoutEnlargement: true })
          .webp({ quality: 74 })
          .toFile(`${out}.tmp`)
          .then(() => fs.promises.rename(`${out}.tmp`, out))
          .finally(() => making.delete(out));
        making.set(out, job);
      }
      await job;
    }
    res.set("Cache-Control", "public, max-age=2592000, immutable");
    res.type("image/webp").sendFile(out);
  } catch (e) {
    console.warn("Couldn't make a thumbnail, sending the original:", (e as Error).message);
    if (fs.existsSync(source)) return res.sendFile(source);
    next();
  }
});
