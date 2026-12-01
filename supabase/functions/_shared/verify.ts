import { corsHeaders, json } from "./http.ts";
import type { Otp, Standing } from "./signup.ts";
import { isOtp, normalizeContact } from "./validate.ts";

export interface VerifyDb {
  completeVerification(contact: string): Promise<{ ref_code: string; college_id: string | null; college_raw: string; college_name: string | null; was_verified: boolean } | null>;
  standing(collegeId: string | null, raw: string): Promise<Standing | null>;
}
export interface VerifyDeps { db: VerifyDb; otp: Otp; allowedOrigins?: string }

export async function handleVerify(req: Request, deps: VerifyDeps): Promise<Response> {
  const allowed = deps.allowedOrigins, out = (status: number, body: unknown) => json(req, allowed, status, body);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req, allowed) });
  if (req.method !== "POST") return out(405, { error: "method_not_allowed" });

  const text = await req.text();
  let body: any;
  try { body = text.length <= 1024 ? JSON.parse(text) : null; } catch { body = null; }
  const c = body && typeof body.contact === "string" ? normalizeContact(body.contact) : null;
  if (!c || !isOtp(body.code)) return out(400, { error: "validation", message: "Enter the 6-digit code we sent you." });

  try {
    if (!(await deps.otp.check(c.contact, c.type, body.code))) return out(400, { error: "otp_invalid" });
    const v = await deps.db.completeVerification(c.contact);
    if (!v) return out(404, { error: "no_signup", message: "We couldn't find that sign-up. Start again." });
    const st = await deps.db.standing(v.college_id, v.college_raw);
    return out(200, { ref_code: v.ref_code, already: v.was_verified, college_name: st?.college ?? v.college_name, college_count: st?.count ?? 0, rank: st?.rank ?? 0 });
  } catch (err) {
    console.error("verify failed", err);
    return out(500, { error: "server" });
  }
}
