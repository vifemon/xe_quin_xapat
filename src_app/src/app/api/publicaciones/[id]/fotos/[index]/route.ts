import { readFile } from "node:fs/promises";

import { deletePublicationPhoto, findPublicationPhoto } from "@/db/repositories";
import { getCurrentUser } from "@/auth/current-user";
import { getPhotoContentType } from "@/publicaciones/photos";
import { removeSavedPhotos } from "@/publicaciones/storage";
import { readOrCreateThumbnail } from "@/publicaciones/thumbnails";
import { API_ERROR_CODES } from "@/i18n/error-codes";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; index: string }> },
) {
  const { id, index } = await context.params;
  const publicationId = Number(id);
  const photoIndex = Number(index);

  if (!Number.isSafeInteger(publicationId) || publicationId < 1 || !Number.isSafeInteger(photoIndex) || photoIndex < 1) {
    return Response.json({ error: API_ERROR_CODES.photoNotFound }, { status: 404 });
  }

  const photo = await findPublicationPhoto({ id: publicationId, orden: photoIndex });

  if (!photo) {
    return Response.json({ error: API_ERROR_CODES.photoNotFound }, { status: 404 });
  }

  try {
    const wantsThumbnail = new URL(request.url).searchParams.get("variant") === "thumb";

    if (wantsThumbnail) {
      try {
        const thumbnail = await readOrCreateThumbnail(photo.rutaLocal);
        return new Response(new Uint8Array(thumbnail), {
          headers: {
            "Cache-Control": "public, max-age=31536000, immutable",
            "Content-Type": "image/webp",
          },
        });
      } catch {
        // Legacy/unsupported images remain visible. Do not cache this fallback
        // indefinitely: a later request may successfully produce the thumbnail.
      }
    }

    const file = await readFile(photo.rutaLocal);

    return new Response(new Uint8Array(file), {
      headers: {
        // Photos are public within LAN/VPN; only their metadata requires login.
        // A photo's original and index never change when editing metadata.
        "Cache-Control": wantsThumbnail
          ? "no-store"
          : "public, max-age=31536000, immutable",
        "Content-Type": getPhotoContentType(photo.rutaLocal),
      },
    });
  } catch {
    return Response.json({ error: API_ERROR_CODES.photoNotFound }, { status: 404 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; index: string }> },
) {
  const user = await getCurrentUser();

  if (!user) {
    return Response.json({ error: API_ERROR_CODES.authRequired }, { status: 401 });
  }

  const { id, index } = await context.params;
  const publicationId = Number(id);
  const photoIndex = Number(index);

  if (!Number.isSafeInteger(publicationId) || !Number.isSafeInteger(photoIndex) || photoIndex < 1) {
    return Response.json({ error: API_ERROR_CODES.photoNotFound }, { status: 404 });
  }

  const deleted = await deletePublicationPhoto({
    id: publicationId,
    orden: photoIndex,
    usuarioId: user.id,
  });

  if (!deleted) {
    return Response.json({ error: API_ERROR_CODES.photoNotFound }, { status: 404 });
  }

  await removeSavedPhotos([deleted.path]);

  return Response.json({ ok: true, publicationDeleted: deleted.publicationDeleted });
}
