import {
  loadBundledSkills,
  loadUserSkills,
  type SkillOrigin,
} from "../../skills/loader.js";
import {
  deleteUserSkillDir,
  isValidUserSkillSlug,
} from "../../agent/tools/workspace-skill.js";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function jsonError(status: number, message: string): Response {
  return json({ error: message }, status);
}

function parseSkillsPath(pathname: string): null | { origin: SkillOrigin; slug: string } {
  const base = "/api/skills/";
  if (!pathname.startsWith(base)) return null;
  const rest = pathname.slice(base.length);
  const segments = rest.split("/").filter(Boolean);
  if (segments.length !== 2) return null;
  const [origin, encSlug] = segments;
  if (origin !== "system" && origin !== "user") return null;
  let slug: string;
  try {
    slug = decodeURIComponent(encSlug);
  } catch {
    return null;
  }
  if (!slug) return null;
  return { origin, slug };
}

/**
 * WebChat HTTP API for skills. Returns Response, or null if the path is not handled.
 */
export async function handleSkillsHttp(req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  const { pathname } = url;

  if (pathname === "/api/skills" && req.method === "GET") {
    const [bundled, user] = await Promise.all([
      loadBundledSkills(),
      loadUserSkills(),
    ]);
    const bySlug = new Map<
      string,
      { slug: string; name: string; description: string; origin: SkillOrigin }
    >();
    for (const s of bundled) {
      bySlug.set(s.slug, {
        slug: s.slug,
        name: s.name,
        description: s.description,
        origin: s.origin,
      });
    }
    for (const s of user) {
      bySlug.set(s.slug, {
        slug: s.slug,
        name: s.name,
        description: s.description,
        origin: s.origin,
      });
    }
    const skills = [...bySlug.values()].sort((a, b) => {
      if (a.origin !== b.origin) return a.origin === "system" ? -1 : 1;
      return (a.name || "").localeCompare(b.name || "");
    });
    return json({ skills });
  }

  const parsed = parseSkillsPath(pathname);
  if (!parsed) return null;

  const { origin, slug } = parsed;

  if (req.method === "GET") {
    if (origin === "user" && !isValidUserSkillSlug(slug)) {
      return jsonError(400, "Invalid slug");
    }
    if (origin === "system") {
      const bundled = await loadBundledSkills();
      const skill = bundled.find((s) => s.slug === slug);
      if (!skill) return jsonError(404, "Skill not found");
      return json({
        slug: skill.slug,
        name: skill.name,
        description: skill.description,
        origin: "system",
        markdown: skill.content,
      });
    }
    const userSkills = await loadUserSkills();
    const skill = userSkills.find((s) => s.slug === slug);
    if (!skill) return jsonError(404, "Skill not found");
    return json({
      slug: skill.slug,
      name: skill.name,
      description: skill.description,
      origin: "user",
      markdown: skill.content,
    });
  }

  if (req.method === "DELETE") {
    if (origin === "system") {
      return jsonError(403, "System skills cannot be deleted");
    }
    if (!isValidUserSkillSlug(slug)) {
      return jsonError(400, "Invalid slug");
    }
    const result = await deleteUserSkillDir(slug);
    if (!result.ok) {
      const status = result.error === "Skill not found" ? 404 : 400;
      return jsonError(status, result.error);
    }
    return json({ ok: true });
  }

  return jsonError(405, "Method not allowed");
}
