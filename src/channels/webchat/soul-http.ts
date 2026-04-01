import { join } from "path";
import { getWorkspacePath } from "../../workspace/index.js";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function getSoulPath(): Promise<string> {
  const wsPath = await getWorkspacePath();
  return join(wsPath, "SOUL.md");
}

export async function handleSoulHttp(req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname !== "/api/soul") return null;

  if (req.method === "GET") {
    const soulPath = await getSoulPath();
    const file = Bun.file(soulPath);
    if (await file.exists()) {
      const content = await file.text();
      return json({ content, exists: true });
    }
    return json({ content: "", exists: false });
  }

  if (req.method === "PUT") {
    let body: { content?: string };
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }

    if (typeof body.content !== "string") {
      return json({ error: "content is required" }, 400);
    }

    const soulPath = await getSoulPath();
    await Bun.write(soulPath, body.content);
    return json({ ok: true });
  }

  return json({ error: "Method not allowed" }, 405);
}
