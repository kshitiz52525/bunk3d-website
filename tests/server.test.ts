import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { CONSENT_VERSION, makeRefCode, maskContact, normalizeContact, validateSignup } from "../supabase/functions/_shared/validate.ts";
import { handleSignup, type SignupDeps } from "../supabase/functions/_shared/signup.ts";
import { handleVerify } from "../supabase/functions/_shared/verify.ts";
import { handleLeaderboard } from "../supabase/functions/_shared/leaderboard.ts";
import { dbFor, fakeOtp, freshDb } from "./pg-db.ts";

const good = (o: Record<string, unknown> = {}) => ({
  name: "Aarav Sharma", college: "Brand New Institute", grad_year: 2028, age: 19, spot: 1, role: 3, deadline: 2, fest: 0, contact: "aarav@college.edu.in",
  bunk_time: 12.34, catches: 1, skipped_game: false, referred_by: "", consent: true, consent_version: CONSENT_VERSION, turnstile_token: "", ...o,
});

describe("validation (mirror of the client's check())", () => {
  test("accepts a good payload and normalises", () => {
    const v = validateSignup(good());
    assert.ok(v.ok); assert.equal(v.value.contact, "aarav@college.edu.in"); assert.equal(v.value.contact_type, "email"); assert.equal(v.value.bunk_time, 12.3);
    assert.equal(v.value.age, 19); assert.equal(v.value.deadline, 2); assert.equal(v.value.fest, 0);
  });
  test("phone formats", () => {
    for (const p of ["9876543210", "+91 98765 43210", "91-98765-43210", "98765-43210"]) assert.equal(normalizeContact(p)?.contact, "+919876543210", p);
    for (const p of ["5876543210", "98765", "+1 415 555 2671", ""]) assert.equal(normalizeContact(p), null, p);
  });
  test("phone sign-ups are rejected while there is no SMS provider", () => assert.equal(validateSignup(good({ contact: "98765 43210" })).ok, false));
  test("email lowercased", () => assert.deepEqual(normalizeContact("  You@College.EDU.in "), { contact: "you@college.edu.in", type: "email" }));
  test("masking never shows the whole contact", () => {
    assert.equal(maskContact("+919876543210"), "+91 ••••• •3210"); assert.equal(maskContact("aarav@college.edu.in"), "a•••@college.edu.in");
  });
  test("age: under 18 rejected with its own message, 18 accepted", () => {
    const u = validateSignup(good({ age: 17 })); assert.ok(!u.ok); assert.match(u.message, /18 and above/);
    assert.ok(validateSignup(good({ age: 18 })).ok);
    for (const age of [undefined, "19", 19.5, 100, -1]) assert.equal(validateSignup(good({ age })).ok, false, String(age));
  });
  test("rejections", () => {
    const bad: Record<string, unknown>[] = [{ name: "" }, { name: "x".repeat(41) }, { name: "a\u0000b" }, { college: "" }, { college: "c".repeat(71) }, { grad_year: 2020 }, { grad_year: "2028" }, { spot: 4 }, { role: -1 }, { deadline: 4 }, { fest: undefined }, { contact: "nope" }, { consent: false }, { consent: "true" }, { consent_version: "old" }, { consent_version: "2026-10-v1" }];
    for (const o of bad) assert.equal(validateSignup(good(o)).ok, false, JSON.stringify(o));
    for (const b of [null, [], "x", 3]) assert.equal(validateSignup(b).ok, false);
  });
  test("name boundary 40 ok, whitespace collapsed", () => {
    const v = validateSignup(good({ name: "  A  B " })); assert.ok(v.ok); assert.equal(v.value.name, "A B");
    assert.ok(validateSignup(good({ name: "x".repeat(40) })).ok);
  });
  test("skipped game when no bunk time", () => { const v = validateSignup(good({ bunk_time: null, catches: null })); assert.ok(v.ok); assert.equal(v.value.skipped_game, true); });
  test("ref codes: 8 chars from the unambiguous alphabet", () => {
    for (let i = 0; i < 200; i++) assert.match(makeRefCode(), /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    assert.notEqual(makeRefCode(), makeRefCode());
  });
});

describe("sign-up against the real migration (PGlite)", () => {
  let pg: PGlite, deps: SignupDeps, fake: ReturnType<typeof fakeOtp>, n = 0;
  const call = (path: string, body: unknown, ip = "203.0.113.7") => new Request("https://x.test/" + path, { method: "POST", headers: { "x-forwarded-for": ip, "user-agent": "t" }, body: JSON.stringify(body) });
  const mail = () => `s${++n}@students.example`;
  const signup = async (o: Record<string, unknown> = {}, ip?: string, d = deps) => { const r = await handleSignup(call("signup", good({ contact: mail(), ...o }), ip), d); return { status: r.status, body: await r.json() as any }; };
  const verify = async (contact: string, code = "123456") => { const r = await handleVerify(call("verify", { contact, code }), { db: dbFor(pg), otp: fake.otp }); return { status: r.status, body: await r.json() as any }; };
  /** full happy path for one person */
  const join = async (o: Record<string, unknown> = {}) => { const contact = mail(); const s = await signup({ contact, ...o }); assert.equal(s.status, 200); return { contact, ...s.body }; };
  const count = async (w = "") => (await pg.query<{ n: number }>("select count(*)::int n from signups " + w)).rows[0].n;
  const board = async () => (await dbFor(pg).top(10)).map((r) => [r.college, r.count, r.rank]);

  before(async () => {
    pg = await freshDb(); fake = fakeOtp();
    deps = { db: dbFor(pg), fetch: globalThis.fetch, env: { ipSalt: "salt", rateLimitPerHour: 1000 }, warn: () => {} };
  });

  test("starts empty: no colleges, empty leaderboard", async () => {
    assert.equal((await pg.query("select 1 from colleges")).rows.length, 0); assert.deepEqual(await board(), []);
  });

  test("sign-up is counted at once, creates the college, and the row stays unverified", async () => {
    const r = await join({ college: "Brand New Institute" });
    assert.equal(r.status, "done"); assert.equal(r.already, false); assert.match(r.ref_code, /^[A-Z2-9]{8}$/);
    assert.deepEqual([r.college_name, r.college_count, r.rank], ["Brand New Institute", 1, 1]);
    assert.deepEqual(await board(), [["Brand New Institute", 1, 1]]);
    const row = (await pg.query<any>("select * from signups where contact=$1", [r.contact])).rows[0];
    assert.equal(row.verified, false); assert.equal(row.age, 19); assert.ok(row.college_id); assert.match(row.ip_hash, /^[0-9a-f]{64}$/); assert.ok(row.consent_at);
  });

  test("another spelling of the same college joins the same row (spaces/punctuation/case folded)", async () => {
    const r = await join({ college: "brand  new institute." });
    assert.equal(r.college_name, "Brand New Institute"); assert.equal(r.college_count, 2);
    assert.equal((await pg.query("select 1 from colleges")).rows.length, 1);
  });

  test("a second new college appears in the dropdown source and the board", async () => {
    await join({ college: "Second College of Arts" });
    const names = (await pg.query<any>("select name from colleges order by name")).rows.map((r) => r.name);
    assert.deepEqual(names, ["Brand New Institute", "Second College of Arts"]);
    assert.deepEqual(await board(), [["Brand New Institute", 2, 1], ["Second College of Arts", 1, 2]]);
  });

  test("returning email (any case): original ref code, no second row, stored college not revealed", async () => {
    const first = await join({ name: "First Person" }); const before = await count();
    const again = await signup({ contact: ` ${first.contact.toUpperCase()} `, name: "Someone Else", college: "Hijack College" });
    assert.equal(again.body.already, true); assert.equal(again.body.ref_code, first.ref_code); assert.equal(again.body.college_name, null);
    assert.equal(await count(), before);
    assert.equal((await pg.query("select 1 from colleges where name='Hijack College'")).rows.length, 0);
  });

  test("parked verify function: bad code rejected, unknown contact is a 404", async () => {
    fake.sent.push("nobody@students.example");
    assert.equal((await verify("nobody@students.example", "000000")).body.error, "otp_invalid");
    assert.equal((await verify("nobody@students.example")).status, 404);
  });

  test("referral: valid code stored (case-insensitive), unknown ignored", async () => {
    const a = await join(); const b = await join({ referred_by: a.ref_code.toLowerCase() }), c = await join({ referred_by: "ZZZZZZZZ" });
    const ref = async (code: string) => (await pg.query<any>("select referred_by from signups where ref_code=$1", [code])).rows[0].referred_by;
    assert.equal(await ref(b.ref_code), a.ref_code); assert.equal(await ref(c.ref_code), null);
  });

  test("deletion request: a referrer can be deleted, and the people they invited stay", async () => {
    const a = await join(), b = await join({ referred_by: a.ref_code });
    await pg.query("delete from signups where contact=$1", [a.contact]);
    assert.equal(await count(`where contact='${a.contact}'`), 0);
    assert.equal((await pg.query<any>("select referred_by from signups where contact=$1", [b.contact])).rows[0].referred_by, null);
  });

  test("college email domain attributes a sign-up when the typed name is unknown", async () => {
    const id = (await pg.query<any>("insert into colleges (name, email_domains) values ('Domain College','{dc.edu.in}') returning id")).rows[0].id;
    const v = await signup({ contact: "stu@dc.edu.in", college: "totally different text" });
    assert.equal(v.body.college_name, "Domain College");
    assert.equal((await pg.query<any>("select college_id from signups where contact='stu@dc.edu.in'")).rows[0].college_id, id);
  });

  test("under-18, no consent, bad JSON, oversize, wrong method: rejected before the DB", async () => {
    const before = await count();
    const u = await signup({ age: 17 }); assert.equal(u.status, 400); assert.match(u.body.message, /18 and above/);
    assert.equal((await signup({ consent: false })).status, 400);
    assert.equal((await signup({ contact: "nope" })).body.error, "validation");
    assert.equal((await handleSignup(new Request("https://x.test", { method: "POST", body: "{oops" }), deps)).status, 400);
    assert.equal((await handleSignup(new Request("https://x.test", { method: "POST", body: "x".repeat(5000) }), deps)).status, 413);
    assert.equal((await handleSignup(new Request("https://x.test", { method: "GET" }), deps)).status, 405);
    assert.equal(await count(), before);
  });

  test("rate limit per ip_hash", async () => {
    const limited = { ...deps, env: { ...deps.env, rateLimitPerHour: 3 } };
    const go = (ip: string) => signup({}, ip, limited).then((r) => r.status);
    assert.deepEqual([await go("198.51.100.1"), await go("198.51.100.1"), await go("198.51.100.1"), await go("198.51.100.1")], [200, 200, 200, 429]);
    assert.equal(await go("198.51.100.2"), 200);
  });

  test("database failure during the rate-limit check: clean 500 with CORS headers, not a crash", async () => {
    const broken = { ...deps, db: { ...deps.db, recentSignupsFromIp: async () => { throw new Error("db down"); } } };
    const err = console.error; console.error = () => {};
    try {
      const r = await handleSignup(call("signup", good({ contact: mail() })), broken);
      assert.equal(r.status, 500); assert.equal(r.headers.get("access-control-allow-origin"), "*");
      assert.deepEqual(await r.json(), { error: "server" });
    } finally { console.error = err; }
  });

  test("turnstile: required when a secret is set, verified against Cloudflare", async () => {
    const calls: string[] = [];
    const cf = (ok: boolean) => (async (_u: any, init: any) => { calls.push(String(init.body)); return new Response(JSON.stringify({ success: ok })); }) as typeof fetch;
    const withTs = (ok: boolean) => ({ ...deps, fetch: cf(ok), env: { ...deps.env, turnstileSecret: "s3cret" } });
    assert.equal((await signup({ turnstile_token: "" }, undefined, withTs(true))).body.error, "captcha"); assert.equal(calls.length, 0);
    assert.equal((await signup({ turnstile_token: "tok" }, undefined, withTs(false))).body.error, "captcha");
    assert.equal((await signup({ turnstile_token: "tok" }, undefined, withTs(true))).status, 200);
    assert.match(calls.at(-1)!, /secret=s3cret&response=tok&remoteip=203\.0\.113\.7/);
  });

  test("leaderboard: IST calendar month, flagged excluded, unverified counted unless require_verified is on", async () => {
    const fresh = await freshDb(), db = dbFor(fresh);
    await fresh.exec("insert into colleges (name) values ('Atria University')");
    const ist = new Date(Date.now() + 19800000);
    const startUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 19800000; // 00:00 IST on the 1st
    const ins = (id: number, at: number, flags = "verified=true") => fresh.query(
      `insert into signups (name,contact_type,contact,college_raw,ref_code,consent_at,consent_version,age,created_at,college_id,${flags.split("=")[0]})
       values ('t','email',$1,'Atria University',$2,now(),'v',20,$3,(select id from colleges),${flags.split("=")[1]})`,
      [`u${id}@x.in`, `REF0000${id}`, new Date(at).toISOString()]);
    await ins(1, startUtc - 1000);                   // 23:59:59 IST last month: not counted
    await ins(2, startUtc + 1000);                   // 00:00:01 IST on the 1st: counted
    await ins(3, startUtc + 2000, "flagged=true");   // flagged (and unverified): not counted
    await ins(4, startUtc + 3000, "verified=false"); // unverified: counted while OTP is off
    await ins(5, startUtc + 4000);
    assert.deepEqual((await db.top(10)).map((r) => [r.college, r.count, r.rank]), [["Atria University", 3, 1]]);
    await fresh.exec("update settings set value='true'::jsonb where key='require_verified'");
    assert.equal((await db.top(10))[0].count, 2);
  });

  test("GET /leaderboard: top 10 + requested college, goal, month, empty state, caching", async () => {
    const get = (db: any, q = "", now?: Date) => handleLeaderboard(new Request("https://x.test/leaderboard" + q), { db, goal: 500, now: now ? () => now : undefined }).then(async (r) => ({ r, body: await r.json() as any }));
    const e = await get(dbFor(await freshDb()), "", new Date("2031-01-01T00:00:00Z"));
    assert.deepEqual(e.body, { goal: 500, month: "2031-01", rows: [], mine: null });
    assert.match(e.r.headers.get("cache-control")!, /s-maxage=60/);
    for (let i = 1; i <= 12; i++) for (let k = 0; k < i; k++) await join({ college: `Test College ${String.fromCharCode(64 + i)}` });
    const g = await get(dbFor(pg), `?college=${encodeURIComponent("test college a")}`, new Date("2032-01-01T00:00:00Z"));
    assert.equal(g.body.rows.length, 10); assert.ok(g.body.rows[0].count >= g.body.rows[9].count);
    assert.deepEqual([g.body.mine.college, g.body.mine.count], ["Test College A", 1]); assert.ok(g.body.mine.rank >= 10);
    let hits = 0; const spy = { ...dbFor(pg), top: async () => { hits++; return []; } }; const t = new Date("2033-01-01T00:00:00Z");
    await get(spy, "", t); await get(spy, "", t); assert.equal(hits, 1);
  });

  test("waitlist position: join order, each counted invite moves you up to 5 spots, flagged invites don't", async () => {
    const fresh = await freshDb(), db = dbFor(fresh);
    const add = (i: number, by: string | null = null, flagged = false) => fresh.query(
      `insert into signups (name,contact_type,contact,college_raw,ref_code,consent_at,consent_version,age,created_at,referred_by,flagged) values ('t','email',$1,'X',$2,now(),'v',20,$3,$4,$5)`,
      [`p${i}@x.in`, `CODE${i}`, new Date(Date.UTC(2026, 9, 1, 0, i)).toISOString(), by, flagged]);
    for (let i = 1; i <= 12; i++) await add(i);
    const get = async (ref: string) => { const r = await handleLeaderboard(new Request(`https://x.test/leaderboard?ref=${ref}`), { db, goal: 500 }); return { r, me: (await r.json() as any).me }; };
    assert.deepEqual((await get("CODE10")).me, { position: 10, invites: 0 });
    await add(13, "CODE10");
    const up = await get("code10"); assert.deepEqual(up.me, { position: 5, invites: 1 }); assert.equal(up.r.headers.get("cache-control"), "no-store");
    assert.deepEqual((await get("CODE5")).me, { position: 6, invites: 0 });
    await add(14, "CODE10", true);
    assert.deepEqual((await get("CODE10")).me, { position: 5, invites: 1 });
    await add(15, "CODE10");
    assert.deepEqual((await get("CODE10")).me, { position: 1, invites: 2 });
    for (const bad of ["CODE14", "NOPE9999", "", "%27%3B--"]) assert.equal((await get(bad)).me, null, bad);
    const err = console.error; console.error = () => {};
    try { assert.equal((await handleLeaderboard(new Request("https://x.test/?ref=CODE1"), { db: { ...db, position: async () => { throw new Error("no such function"); } }, goal: 500 })).status, 500); }
    finally { console.error = err; }
  });

  test("RLS: anon/authenticated can read nothing but college names", async () => {
    const as = async (role: string, sql: string) => { await pg.exec(`set role ${role}`); try { await pg.query(sql); return "ok"; } catch (e: any) { return /permission denied|row-level/.test(e.message) ? "denied" : e.message; } finally { await pg.exec("reset role"); } };
    for (const role of ["anon", "authenticated"]) {
      assert.equal(await as(role, "select name from colleges"), "ok");
      for (const sql of ["select * from colleges", "select aliases from colleges", "select email_domains from colleges", "select * from signups", "select id from signups", "select * from leaderboard_current_month", "select * from unmatched_colleges", "select * from settings",
        "insert into signups (name,contact_type,contact,college_raw,ref_code,consent_at,consent_version,age) values ('a','email','z@z.in','x','ABCD1234',now(),'v',20)",
        "insert into colleges (name) values ('Injected')", "update colleges set name='x'", "delete from signups", "select public.match_college('x', null)", "select * from public.college_standing(null,'x')", "select public.rematch_signups()", "select * from public.register_signup('a@b.in')", "select * from public.waitlist_position('ABCD1234')", "select * from public.complete_verification('+919876543210')"])
        assert.equal(await as(role, sql), "denied", `${role}: ${sql}`);
    }
    assert.equal(await as("service_role", "select count(*) from signups"), "ok");
  });

  test("table constraints hold even for the service role", async () => {
    const base = "name,contact_type,contact,college_raw,ref_code,consent_at,consent_version";
    const ins = (cols: string, vals: string) => pg.query(`insert into signups (${base},${cols}) values ('a','email',$1,'x',$2,now(),'v',${vals})`, [`c${Math.random()}@x.in`, makeRefCode()]);
    await ins("age", "20");
    await assert.rejects(ins("age", "17")); await assert.rejects(pg.query(`insert into signups (${base}) values ('a','email','n@x.in','x','ABCD2344',now(),'v')`)); // age is required
    await assert.rejects(ins("age,grad_year", "20,1999")); await assert.rejects(ins("age,spot", "20,9")); await assert.rejects(ins("age,deadline", "20,5")); await assert.rejects(ins("age,fest", "20,-1")); await assert.rejects(ins("age,bunk_time", "20,-1"));
    await assert.rejects(pg.query(`insert into signups (${base},age) values ('','email','e@x.in','x','ABCD2345',now(),'v',20)`));
    await assert.rejects(pg.query(`insert into signups (${base},age) values ('a','sms','e@x.in','x','ABCD2346',now(),'v',20)`));
    await assert.rejects(pg.query(`insert into signups (${base},age,referred_by) values ('a','email','f@x.in','x','ABCD2347',now(),'v',20,'NOPENOPE')`));
  });
});
