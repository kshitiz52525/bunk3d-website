// Test double for the Edge Functions' Db interfaces, backed by real Postgres (PGlite) running the real migration.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import type { Db, SignupRow, Standing, Otp } from "../supabase/functions/_shared/signup.ts";
import type { BoardDb } from "../supabase/functions/_shared/leaderboard.ts";
import type { VerifyDb } from "../supabase/functions/_shared/verify.ts";

const root = new URL("../supabase/", import.meta.url);

export async function freshDb() {
  const pg = new PGlite();
  // Roles Supabase provides out of the box.
  await pg.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  await pg.exec(readFileSync(new URL("migrations/20261029000000_init.sql", root), "utf8"));
  await pg.exec(readFileSync(new URL("migrations/20261202000000_otp_off.sql", root), "utf8"));
  await pg.exec(readFileSync(new URL("migrations/20261226000000_allow_erasure.sql", root), "utf8"));
  await pg.exec(readFileSync(new URL("migrations/20261228000000_waitlist_position.sql", root), "utf8"));
  await pg.exec(readFileSync(new URL("seed.sql", root), "utf8"));
  return pg;
}

export function dbFor(pg: PGlite): Db & BoardDb & VerifyDb {
  const standing = async (id: string | null, raw: string): Promise<Standing | null> =>
    (await pg.query<Standing>("select * from public.college_standing($1::uuid, $2)", [id, raw])).rows[0] ?? null;
  const matchCollege = async (raw: string, d: string | null) =>
    (await pg.query<{ m: string | null }>("select public.match_college($1, $2) as m", [raw, d])).rows[0].m;
  return {
    async recentSignupsFromIp(h, since) { return (await pg.query<{ n: number }>("select count(*)::int n from signups where ip_hash=$1 and created_at>=$2", [h, since])).rows[0].n; },
    async findByContact(c) { return (await pg.query<any>("select ref_code, college_id, college_raw, verified from signups where contact=$1", [c])).rows[0] ?? null; },
    matchCollege,
    async refCodeExists(c) { return (await pg.query("select 1 from signups where ref_code=$1", [c])).rows.length > 0; },
    async insertSignup(r: SignupRow) {
      const cols = Object.keys(r);
      try {
        await pg.query(`insert into signups (${cols.join(",")}) values (${cols.map((_, i) => "$" + (i + 1)).join(",")})`, Object.values(r));
        return { ok: true };
      } catch (e: any) {
        if (e.code === "23505") return { ok: false, conflict: /signups_contact_key/.test(e.message) ? "contact" : "ref_code" };
        throw e;
      }
    },
    async completeVerification(c) { return (await pg.query<any>("select * from public.complete_verification($1)", [c])).rows[0] ?? null; },
    async registerSignup(c) { return (await pg.query<any>("select * from public.register_signup($1)", [c])).rows[0] ?? null; },
    standing,
    async position(code) { return (await pg.query<any>("select * from public.waitlist_position($1)", [code])).rows[0] ?? null; },
    async top(limit) { return (await pg.query<Standing>("select college, count, rank from leaderboard_current_month order by count desc, college asc limit $1", [limit])).rows; },
  };
}

/** Fake Supabase Auth OTP: remembers who was sent a code; "123456" is always the right code. */
export function fakeOtp() {
  const sent: string[] = [];
  const state = { failWith: null as null | "rate_limited" | "sms_unavailable" | "failed" };
  const otp: Otp = {
    async send(contact) { if (state.failWith) return { ok: false, reason: state.failWith }; sent.push(contact); return { ok: true }; },
    async check(contact, _t, code) { return sent.includes(contact) && code === "123456"; },
  };
  return { otp, sent, state };
}
