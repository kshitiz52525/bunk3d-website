import { createClient } from "npm:@supabase/supabase-js@2";
import { handleSignup, type Db } from "../_shared/signup.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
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
  async registerSignup(contact) {
    const { data, error } = await sb.rpc("register_signup", { p_contact: contact });
    if (error) throw error;
    return data?.[0] ?? null;
  },
  async standing(collegeId, raw) {
    const { data, error } = await sb.rpc("college_standing", { p_college_id: collegeId, p_raw: raw });
    if (error) throw error;
    return data?.[0] ?? null;
  },
};

Deno.serve((req) => handleSignup(req, {
  db,
  fetch,
  env: {
    turnstileSecret: Deno.env.get("TURNSTILE_SECRET_KEY") || undefined,
    ipSalt: Deno.env.get("IP_HASH_SALT") || "",
    rateLimitPerHour: Number(Deno.env.get("SIGNUP_RATE_LIMIT") || 25),
    allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") || undefined,
  },
  warn: (m) => console.warn(m),
}));
