import { corsHeaders, json } from "./http.ts";
import type { Standing } from "./signup.ts";

export interface BoardDb {
  top(limit: number): Promise<Standing[]>;
  matchCollege(raw: string, emailDomain: string | null): Promise<string | null>;
  standing(collegeId: string | null, raw: string): Promise<Standing | null>;
  position(refCode: string): Promise<{ position: number; invites: number } | null>;
}
export interface BoardDeps { db: BoardDb; goal: number; allowedOrigins?: string; now?: () => Date; ttlMs?: number }

const cache = new Map<string, { at: number; body: unknown }>();

/** Month label in IST (no DST, so a fixed +5:30 shift is exact). */
export const istMonth = (d: Date) => new Date(d.getTime() + 19800000).toISOString().slice(0, 7);

export async function handleLeaderboard(req: Request, deps: BoardDeps): Promise<Response> {
  const allowed = deps.allowedOrigins;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req, allowed) });
  if (req.method !== "GET") return json(req, allowed, 405, { error: "method_not_allowed" });

  /* ?ref=CODE: that person's waitlist position and how many friends joined. Never cached, so a new invite shows at once. */
  const ref = new URL(req.url).searchParams.get("ref");
  if (ref !== null) {
    try {
      const me = /^[A-Za-z0-9]{4,12}$/.test(ref) ? await deps.db.position(ref.toUpperCase()) : null;
      return json(req, allowed, 200, { me: me ? { position: me.position, invites: me.invites } : null }, { "cache-control": "no-store" });
    } catch (err) {
      console.error("position failed", err);
      return json(req, allowed, 500, { error: "server" });
    }
  }

  const college = (new URL(req.url).searchParams.get("college") || "").trim().slice(0, 70);
  const now = (deps.now ?? (() => new Date()))(), ttl = deps.ttlMs ?? 60_000;
  const key = `${istMonth(now)}|${college.toLowerCase()}`;
  const hit = cache.get(key);
  const headers = { "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=30" };
  if (hit && now.getTime() - hit.at < ttl) return json(req, allowed, 200, hit.body, headers);

  try {
    const rows = (await deps.db.top(10)).map((r) => ({ college: r.college, count: r.count, rank: r.rank }));
    let mine: Standing | null = null;
    if (college) { const id = await deps.db.matchCollege(college, null); mine = await deps.db.standing(id, college); }
    const body = { goal: deps.goal, month: istMonth(now), rows, mine: mine ? { college: mine.college, count: mine.count, rank: mine.rank } : null };
    cache.set(key, { at: now.getTime(), body });
    if (cache.size > 500) cache.clear();
    return json(req, allowed, 200, body, headers);
  } catch (err) {
    console.error("leaderboard failed", err);
    return json(req, allowed, 500, { error: "server" });
  }
}
