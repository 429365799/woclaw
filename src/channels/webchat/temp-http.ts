import { join, normalize } from "path";
import { getWoclawTempDir } from "../../config/index.js";

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
};

const PREFIX = "/temp/";

/**
 * Serve files from ~/.woclaw/temp/ at /temp/*.
 * Only whitelisted image/pdf MIME types are served.
 * Returns Response or null if the path is not handled.
 */
export function handleTempFileHttp(req: Request): Response | null {
  if (req.method !== "GET") return null;

  const url = new URL(req.url);
  if (!url.pathname.startsWith(PREFIX)) return null;

  const reqPath = decodeURIComponent(url.pathname.slice(PREFIX.length));
  if (!reqPath) return null;

  const tempDir = getWoclawTempDir();
  const resolved = normalize(join(tempDir, reqPath));

  if (!resolved.startsWith(tempDir)) {
    return new Response("Forbidden", { status: 403 });
  }

  const ext = resolved.slice(resolved.lastIndexOf(".")).toLowerCase();
  const contentType = MIME_TYPES[ext];
  if (!contentType) {
    return new Response("Unsupported file type", { status: 415 });
  }

  const file = Bun.file(resolved);
  return new Response(file, {
    headers: { "content-type": contentType },
  });
}
