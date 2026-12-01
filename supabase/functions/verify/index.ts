import { createClient } from "npm:@supabase/supabase-js@2";
import { supabaseOtp } from "../_shared/otp.ts";
import { handleVerify, type VerifyDb } from "../_shared/verify.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const authSb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

const db: VerifyDb = {
  async completeVerification(contact) {
    const { data, error } = await sb.rpc("complete_verification", { p_contact: contact });
    if (error) throw error;
    return data?.[0] ?? null;
  },
  async standing(collegeId, raw) {
    const { data, error } = await sb.rpc("college_standing", { p_college_id: collegeId, p_raw: raw });
    if (error) throw error;
    return data?.[0] ?? null;
  },
};

Deno.serve((req) => handleVerify(req, { db, otp: supabaseOtp(authSb), allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") || undefined }));
