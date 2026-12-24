// Once per server (deploy.sh): removes location (GPS) and other hidden details
// from photos and videos uploaded before uploads were cleaned on arrival
// (src/routes/uploads.ts). Files keep their names, so every link still works.
// Safe to run again: a clean file just gets rewritten.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import sharp from "sharp";

const DIRS = ["uploads", "private/slips", "private/ids"].map((d) => path.resolve(d));
const run = (cmd: string, args: string[]) =>
  new Promise<void>((resolve, reject) => execFile(cmd, args, { timeout: 300_000 }, (err) => (err ? reject(err) : resolve())));

async function main() {
  const ffmpeg = await run("ffmpeg", ["-version"]).then(() => true, () => false);
  let photos = 0, videos = 0, skipped = 0;
  for (const dir of DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (!fs.statSync(file).isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      const tmp = `${file}.clean${ext}`;
      try {
        if ([".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)) {
          const img = sharp(file, { animated: ext === ".gif" }).rotate();
          const out = ext === ".png" ? img.png() : ext === ".webp" ? img.webp({ quality: 90 }) : ext === ".gif" ? img.gif() : img.jpeg({ quality: 90, mozjpeg: true });
          await out.toFile(tmp);
          fs.renameSync(tmp, file);
          photos++;
        } else if ([".mp4", ".mov", ".webm"].includes(ext) && ffmpeg) {
          await run("ffmpeg", ["-v", "error", "-y", "-i", file, "-map", "0:v", "-map", "0:a?", "-c", "copy", "-map_metadata", "-1", "-map_chapters", "-1", ...(ext === ".webm" ? [] : ["-movflags", "+faststart"]), tmp]);
          fs.renameSync(tmp, file);
          videos++;
        } else skipped++;
      } catch (e) {
        fs.rmSync(tmp, { force: true });
        skipped++;
        console.warn(`Left as it was: ${name} (${(e as Error).message})`);
      }
    }
  }
  console.log(`Removed location data from ${photos} photos and ${videos} videos${skipped ? `; ${skipped} other files left as they were` : ""}.`);
}

main();
