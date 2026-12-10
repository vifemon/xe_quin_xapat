import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, DELETE } from "../app/api/publicaciones/[id]/fotos/[index]/route";
import { POST } from "../app/api/publicaciones/route";
import { getCurrentUser } from "../auth/current-user";
import { createPublication, deletePublicationPhoto, findPublicationPhoto } from "../db/repositories";
import { savePublicationPhotos } from "../publicaciones/storage";
import { getThumbnailPath, readOrCreateThumbnail } from "../publicaciones/thumbnails";

vi.mock("../auth/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("../db/repositories", () => ({
  createPublication: vi.fn(),
  deletePublicationPhoto: vi.fn(),
  findPublicationPhoto: vi.fn(),
  listPublications: vi.fn(),
}));

let storageDir: string;
let originalPath: string;
let original: Buffer;
const context = () => ({ params: Promise.resolve({ id: "1", index: "2" }) });
const request = (query = "") => new Request(`http://localhost/api/publicaciones/1/fotos/2${query}`);

beforeEach(async () => {
  storageDir = await mkdtemp(path.join(os.tmpdir(), "taulellari-thumbnails-"));
  vi.stubEnv("PHOTO_STORAGE_DIR", storageDir);
  originalPath = path.join(storageDir, "legacy.jpg");
  original = await sharp({
    create: { width: 1000, height: 600, channels: 3, background: "#369" },
  }).jpeg().toBuffer();
  await writeFile(originalPath, original);
  vi.mocked(findPublicationPhoto).mockResolvedValue({
    id: 3, publicacionId: 1, orden: 2, rutaLocal: originalPath,
  });
  vi.mocked(getCurrentUser).mockResolvedValue({
    id: 1, email: "ana@example.com", nombre: "Ana", apellidos: "Soler",
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  await rm(storageDir, { recursive: true, force: true });
});

describe("photo image variants", () => {
  it("serves the untouched original with long-lived cache headers", async () => {
    const response = await GET(request(), context());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(original);
    expect(await readdir(storageDir)).toEqual(["legacy.jpg"]);
  });

  it("lazily creates and reuses a persistent WebP for legacy photos", async () => {
    const response = await GET(request("?variant=thumb"), context());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    const thumbnail = Buffer.from(await response.arrayBuffer());
    expect(await sharp(thumbnail).metadata()).toMatchObject({ format: "webp", width: 500, height: 300 });
    expect(await readFile(getThumbnailPath(originalPath))).toEqual(thumbnail);
    const before = await stat(getThumbnailPath(originalPath));
    const repeat = await GET(request("?variant=thumb"), context());
    expect(Buffer.from(await repeat.arrayBuffer())).toEqual(thumbnail);
    expect((await stat(getThumbnailPath(originalPath))).mtimeMs).toBe(before.mtimeMs);
    expect(await readFile(originalPath)).toEqual(original);
  });

  it("handles concurrent thumbnail requests without partial or temporary files", async () => {
    const thumbnails = await Promise.all(Array.from({ length: 8 }, () => readOrCreateThumbnail(originalPath)));
    expect(thumbnails.every((thumbnail) => thumbnail.equals(thumbnails[0]))).toBe(true);
    expect(await readdir(storageDir)).toEqual(["legacy.jpg", "legacy_thumb.webp"]);
  });

  it("does not upscale small images", async () => {
    await writeFile(originalPath, await sharp(original).resize(100).jpeg().toBuffer());
    expect(await sharp(await readOrCreateThumbnail(originalPath)).metadata()).toMatchObject({ width: 100, height: 60 });
  });

  it("falls back to the original without caching a failed conversion", async () => {
    await writeFile(originalPath, "unsupported image");
    const response = await GET(request("?variant=thumb"), context());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).toBe("unsupported image");
    expect(await readdir(storageDir)).toEqual(["legacy.jpg"]);
  });

  it("does not serve thumbnails for missing database records or missing files", async () => {
    await rm(originalPath);
    expect((await GET(request("?variant=thumb"), context())).status).toBe(404);
    vi.mocked(findPublicationPhoto).mockResolvedValue(null);
    expect((await GET(request("?variant=thumb"), context())).status).toBe(404);
  });

  it("removes both versions on authorized deletion and rejects anonymous deletion", async () => {
    await readOrCreateThumbnail(originalPath);
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null);
    expect((await DELETE(request(), context())).status).toBe(401);
    expect(await readFile(originalPath)).toEqual(original);
    vi.mocked(deletePublicationPhoto).mockResolvedValue({ path: originalPath, publicationDeleted: false });
    expect((await DELETE(request(), context())).status).toBe(200);
    expect(deletePublicationPhoto).toHaveBeenCalledWith({ id: 1, orden: 2, usuarioId: 1 });
    expect(await readdir(storageDir)).toEqual([]);
  });

  it("cleans up an interrupted multi-photo upload", async () => {
    const good = new File([new Uint8Array(original)], "good.jpg", { type: "image/jpeg" });
    const bad = new File(["bad"], "bad.jpg", { type: "image/jpeg" });
    vi.spyOn(bad, "arrayBuffer").mockRejectedValue(new Error("Read interrupted"));
    await expect(savePublicationPhotos([good, bad])).rejects.toThrow("Read interrupted");
    const dateDir = path.join(storageDir, new Date().toISOString().slice(0, 10));
    expect(await readdir(dateDir)).toEqual([]);
  });

  it("rolls back both files when database creation fails after a real multipart upload", async () => {
    const body = new FormData();
    body.set("titulo", "Portal");
    body.set("direccionTexto", "Carrer Major 1");
    body.set("latitud", "39.47");
    body.set("longitud", "-0.37");
    body.append("fotos", new File([new Uint8Array(original)], "photo.jpg", { type: "image/jpeg" }));
    vi.mocked(createPublication).mockImplementation(async ({ fotos }) => {
      expect(await readFile(fotos[0])).toEqual(original);
      expect(await sharp(await readFile(getThumbnailPath(fotos[0]))).metadata()).toMatchObject({ format: "webp", width: 500 });
      throw new Error("Database unavailable");
    });
    await expect(POST(new Request("http://localhost/api/publicaciones", { method: "POST", body })))
      .rejects.toThrow("Database unavailable");
    expect(createPublication).toHaveBeenCalledOnce();
    expect(await readdir(path.join(storageDir, new Date().toISOString().slice(0, 10)))).toEqual([]);
  });
});
