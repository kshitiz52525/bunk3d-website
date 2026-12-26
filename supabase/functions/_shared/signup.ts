import { clientIp, json, sha256Hex, corsHeaders } from "./http.ts";
import { makeRefCode, validateSignup } from "./validate.ts";

export interface Standing { college: string; count: number; rank: number }
export interface SignupRow {
  name: string; contact_type: "phone" | "email"; contact: string; college_id: string | null; college_raw: string;
  grad_year: number; age: number; spot: number; role: number; deadline: number; fest: number; bunk_time: number | null; catches: number | null; skipped_game: boolean;
  ref_code: string; referred_by: string | null; consent_at: string; consent_version: string; ip_hash: string | null; user_agent: string | null;
}
export interface Db {
  recentSignupsFromIp(ipHash: string, sinceIso: string): Promise<number>;
  findByContact(contact: string): Promise<{ ref_code: string; college_id: string | null; college_raw: string; verified: boolean } | null>;
  matchCollege(raw: string, emailDomain: string | null): Promise<string | null>;
  refCodeExists(code: string): Promise<boolean>;
  insertSignup(row: SignupRow): Promise<{ ok: true } | { ok: false; conflict: "contact" | "ref_code" }>;
  registerSignup(contact: string): Promise<{ ref_code: string; college_id: string | null; college_raw: string; college_name: string | null } | null>;
  standing(collegeId: string | null, raw: string): Promise<Standing | null>;
}
/** Supabase Auth OTP (parked: only the verify function uses it for now), behind an interface so tests don't need a live project. */
export interface Otp {
  send(contact: string, type: "phone" | "email"): Promise<{ ok: true } | { ok: false; reason: "rate_limited" | "sms_unavailable" | "failed" }>;
  check(contact: string, type: "phone" | "email", code: string): Promise<boolean>;
}
export interface SignupDeps {
  db: Db;
  fetch: typeof fetch;
  now?: () => Date;
  env: { turnstileSecret?: string; ipSalt: string; rateLimitPerHour: number; allowedOrigins?: string };
  warn?: (msg: string) => void;
}

async function turnstileOk(token: string, ip: string | null, deps: SignupDeps): Promise<boolean> {
  const secret = deps.env.turnstileSecret;
  if (!secret) { deps.warn?.("TURNSTILE_SECRET_KEY is not set: skipping bot check. Set it before launch."); return true; }
  if (!token) return false;
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set("remoteip", ip);
    const res = await deps.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    return (await res.json())?.success === true;
  } catch { return false; }
}


export async function handleSignup(req: Request, deps: SignupDeps): Promise<Response> {
  const { db, env } = deps, allowed = env.allowedOrigins;
  const out = (status: number, body: unknown) => json(req, allowed, status, body);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req, allowed) });
  if (req.method !== "POST") return out(405, { error: "method_not_allowed" });

  const text = await req.text();
  if (text.length > 4096) return out(413, { error: "validation", message: "Bad request." });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return out(400, { error: "validation", message: "Bad request." }); }
  const v = validateSignup(body);
  if (!v.ok) return out(400, { error: "validation", message: v.message });
  const s = v.value;

  const ip = clientIp(req);
  const ipHash = ip ? await sha256Hex(env.ipSalt + ip) : null;
  const now = (deps.now ?? (() => new Date()))();

  try {
    if (ipHash && (await db.recentSignupsFromIp(ipHash, new Date(now.getTime() - 3600_000).toISOString())) >= env.rateLimitPerHour) {
      return out(429, { error: "rate_limited" });
    }
    if (!(await turnstileOk(s.turnstile_token, ip, deps))) return out(400, { error: "captcha" });

    const existing = await db.findByContact(s.contact);
    let already = !!existing;
    if (!existing) {
      const collegeId = await db.matchCollege(s.college_raw, s.email_domain);
      const referredBy = s.referred_by && (await db.refCodeExists(s.referred_by)) ? s.referred_by : null;
      for (let attempt = 0; ; attempt++) {
        if (attempt >= 5) return out(500, { error: "server" });
        const r = await db.insertSignup({
          name: s.name, contact_type: s.contact_type, contact: s.contact, college_id: collegeId, college_raw: s.college_raw,
          grad_year: s.grad_year, age: s.age, spot: s.spot, role: s.role, deadline: s.deadline, fest: s.fest,
          bunk_time: s.bunk_time, catches: s.catches, skipped_game: s.skipped_game,
          ref_code: makeRefCode(), referred_by: referredBy, consent_at: now.toISOString(), consent_version: s.consent_version,
          ip_hash: ipHash, user_agent: (req.headers.get("user-agent") || "").slice(0, 300) || null,
        });
        if (r.ok) break;
        if (r.conflict === "contact") { already = true; break; } // same person double-tapping
      }
    }
    const me = await db.registerSignup(s.contact);
    if (!me) return out(500, { error: "server" });
    /* Without OTP nothing proves who is asking, so a repeat email never reveals the stored college. */
    const st = already ? null : await db.standing(me.college_id, me.college_raw);
    return out(200, {
      status: "done", already, ref_code: me.ref_code,
      college_name: already ? null : st?.college ?? me.college_name, college_count: st?.count ?? 0, rank: st?.rank ?? 0,
    });
  } catch (err) {
    console.error("signup failed", err);
    return out(500, { error: "server" });
  }
}
