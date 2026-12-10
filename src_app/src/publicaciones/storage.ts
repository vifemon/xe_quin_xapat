import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { getThumbnailPath, readOrCreateThumbnail, waitForThumbnail } from "./thumbnails";

const MIME_EXTENSIONS = new Map([
  ["image/avif", "avif"],
  ["image/heic", "heic"],
  ["image/heif", "heif"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function savePublicationPhotos(files: File[]) {
  const storageDir = getStorageDir();
  const dateSegment = new Date().toISOString().slice(0, 10);
  const targetDir = path.join(/*turbopackIgnore: true*/ storageDir, dateSegment);

  await mkdir(targetDir, { recursive: true });

  const savedPaths: string[] = [];

  try {
    for (const file of files) {
      const extension = MIME_EXTENSIONS.get(file.type) ?? "bin";
      const filename = `${randomUUID()}.${extension}`;
      const absolutePath = path.join(/*turbopackIgnore: true*/ targetDir, filename);
      const buffer = Buffer.from(await file.arrayBuffer());

      savedPaths.push(absolutePath);
      await writeFile(absolutePath, buffer, { flag: "wx" });
      try {
        await readOrCreateThumbnail(absolutePath);
      } catch {
        // Some accepted formats (e.g. HEIC) need codecs absent from stock libvips.
        // Keep the original usable and allow the image endpoint to retry later.
        console.warn("Photo thumbnail unavailable; original retained.");
      }
    }
  } catch (error) {
    await removeSavedPhotos(savedPaths);
    throw error;
  }

  return savedPaths;
}

function getStorageDir() {
  const configuredDir = process.env.PHOTO_STORAGE_DIR;

  if (!configuredDir) {
    return path.join(process.cwd(), "uploads");
  }

  if (!path.isAbsolute(configuredDir)) {
    throw new Error("PHOTO_STORAGE_DIR must be an absolute path when configured");
  }

  return configuredDir;
}

export async function removeSavedPhotos(paths: string[]) {
  await Promise.all(
    paths.map(async (filePath) => {
      await waitForThumbnail(filePath);
      await Promise.all(
        [filePath, getThumbnailPath(filePath)].map(async (savedPath) => {
          try {
            await unlink(savedPath);
          } catch {
            // Best effort cleanup for deletion or a failed upload/DB insertion.
          }
        }),
      );
    }),
  );
}
