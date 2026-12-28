import { createClient } from "npm:@supabase/supabase-js@2";
import { handleLeaderboard, type BoardDb } from "../_shared/leaderboard.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const db: BoardDb = {
  async top(limit) {
    const { data, error } = await sb.from("leaderboard_current_month").select("college, count, rank").order("count", { ascending: false }).order("college", { ascending: true }).limit(limit);
    if (error) throw error;
    return data ?? [];
  },
  async matchCollege(raw, emailDomain) {
    const { data, error } = await sb.rpc("match_college", { raw, email_domain: emailDomain });
    if (error) throw error;
    return data ?? null;
  },
  async standing(collegeId, raw) {
    const { data, error } = await sb.rpc("college_standing", { p_college_id: collegeId, p_raw: raw });
    if (error) throw error;
    return data?.[0] ?? null;
  },
  async position(refCode) {
    const { data, error } = await sb.rpc("waitlist_position", { p_ref_code: refCode });
    if (error) throw error;
    return data?.[0] ?? null;
  },
};

Deno.serve((req) => handleLeaderboard(req, { db, goal: Number(Deno.env.get("RACE_GOAL") || 500), allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") || undefined }));
