import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

// Only one original is decoded at a time per process, including legacy photos.
// Concurrent requests for the same photo share the work, not just the disk cache.
let generationQueue: Promise<unknown> = Promise.resolve();
const pendingThumbnails = new Map<string, Promise<Buffer>>();

export function getThumbnailPath(originalPath: string) {
  const extension = path.extname(originalPath);
  return `${originalPath.slice(0, originalPath.length - extension.length)}_thumb.webp`;
}

export async function readOrCreateThumbnail(originalPath: string): Promise<Buffer> {
  const thumbnailPath = getThumbnailPath(originalPath);

  try {
    return await readFile(thumbnailPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  const pending = pendingThumbnails.get(originalPath);
  if (pending) {
    return pending;
  }

  const job = generationQueue.then(async () => {
    // Close the original's file handle before decoding (libvips may cache handles
    // for path inputs, preventing deletion on Windows).
    const thumbnail = await sharp(await readFile(originalPath))
      .rotate() // Respect mobile EXIF orientation before resizing; strip metadata.
      .resize({ width: 500, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    const temporaryPath = `${thumbnailPath}.${randomUUID()}.tmp`;

    try {
      await writeFile(temporaryPath, thumbnail, { flag: "wx" });
      // Readers must never see a partially written WebP.
      await rename(temporaryPath, thumbnailPath);
    } finally {
      await unlink(temporaryPath).catch(() => {});
    }

    return thumbnail;
  });

  pendingThumbnails.set(originalPath, job);
  generationQueue = job.catch(() => {});

  try {
    return await job;
  } finally {
    pendingThumbnails.delete(originalPath);
  }
}

export async function waitForThumbnail(originalPath: string) {
  // Deletion must also remove a thumbnail currently being generated.
  await pendingThumbnails.get(originalPath)?.catch(() => {});
}
