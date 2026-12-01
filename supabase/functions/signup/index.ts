import { createClient } from "npm:@supabase/supabase-js@2";
import { supabaseOtp } from "../_shared/otp.ts";
import { handleSignup, type Db } from "../_shared/signup.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// OTP calls go through a separate anon client so the service-role client never holds an auth session.
const authSb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

const db: Db = {
  async recentSignupsFromIp(ipHash, sinceIso) {
    const { count, error } = await sb.from("signups").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", sinceIso);
    if (error) throw error;
    return count ?? 0;
  },
  async findByContact(contact) {
    const { data, error } = await sb.from("signups").select("ref_code, college_id, college_raw, verified").eq("contact", contact).maybeSingle();
    if (error) throw error;
    return data;
  },
  async matchCollege(raw, emailDomain) {
    const { data, error } = await sb.rpc("match_college", { raw, email_domain: emailDomain });
    if (error) throw error;
    return data ?? null;
  },
  async refCodeExists(code) {
    const { count, error } = await sb.from("signups").select("id", { count: "exact", head: true }).eq("ref_code", code);
    if (error) throw error;
    return (count ?? 0) > 0;
  },
  async insertSignup(row) {
    const { error } = await sb.from("signups").insert(row);
    if (!error) return { ok: true };
    if (error.code === "23505") return { ok: false, conflict: /signups_contact_key/.test(error.message + (error.details ?? "")) ? "contact" : "ref_code" };
    throw error;
  },
};

Deno.serve((req) => handleSignup(req, {
  db,
  otp: supabaseOtp(authSb),
  fetch,
  env: {
    turnstileSecret: Deno.env.get("TURNSTILE_SECRET_KEY") || undefined,
    ipSalt: Deno.env.get("IP_HASH_SALT") || "",
    rateLimitPerHour: Number(Deno.env.get("SIGNUP_RATE_LIMIT") || 25),
    allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") || undefined,
  },
  warn: (m) => console.warn(m),
}));
