// Server-side twin of check() and the submit handler in src/form.ts. Keep the two in step.
// No imports and no Deno globals, so it also runs under Node for tests.

export const CONSENT_VERSION = "2026-10-v2-18plus";

const PHONE_RE = /^(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REF_RE = /^[A-Za-z0-9]{4,12}$/;

export interface SignupInput {
  name: string;
  college_raw: string;
  grad_year: number;
  age: number;
  spot: number;
  role: number;
  deadline: number;
  fest: number;
  contact: string;            // normalised: +91XXXXXXXXXX or lowercased email
  contact_type: "phone" | "email";
  email_domain: string | null;
  bunk_time: number | null;
  catches: number | null;
  skipped_game: boolean;
  referred_by: string | null; // uppercased, format-checked only (existence is checked against the DB)
  consent_version: string;
  turnstile_token: string;
}

export type Validation = { ok: true; value: SignupInput } | { ok: false; message: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
// eslint-disable-next-line no-control-regex
const hasControl = (s: string) => /[\u0000-\u001f\u007f]/.test(s);
const intIn = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

export const isOtp = (v: unknown): v is string => typeof v === "string" && /^\d{6}$/.test(v);

/** "a•••@college.edu.in" / "+91 ••••• •3210": shown back to the user so they know where the code went. */
export function maskContact(contact: string): string {
  if (contact.includes("@")) { const [u, d] = contact.split("@"); return `${u[0]}•••@${d}`; }
  return `+91 ••••• •${contact.slice(-4)}`;
}

export function normalizeContact(raw: string): { contact: string; type: "phone" | "email" } | null {
  const c = raw.trim();
  if (c.length <= 254 && EMAIL_RE.test(c)) return { contact: c.toLowerCase(), type: "email" };
  if (PHONE_RE.test(c)) return { contact: "+91" + c.replace(/\D/g, "").slice(-10), type: "phone" };
  return null;
}

export function validateSignup(body: unknown): Validation {
  if (!isObj(body)) return { ok: false, message: "Bad request." };
  const name = str(body.name);
  if (!name || name.length > 40 || hasControl(name)) return { ok: false, message: "Tell us your name first." };
  const college = str(body.college);
  if (!college || college.length > 70 || hasControl(college)) return { ok: false, message: "Pick your college, or type its full name." };
  if (!intIn(body.grad_year, 2026, 2035)) return { ok: false, message: "Tap your graduation year." };
  if (typeof body.age !== "number" || !Number.isInteger(body.age) || body.age > 99) return { ok: false, message: "Enter your age." };
  if (body.age < 18) return { ok: false, message: "Bunk3d sign-ups are for ages 18 and above." };
  if (!intIn(body.spot, 0, 3)) return { ok: false, message: "Pick one. Be honest." };
  if (!intIn(body.role, 0, 3)) return { ok: false, message: "Pick your role." };
  if (!intIn(body.deadline, 0, 3)) return { ok: false, message: "Pick one. No judgement." };
  if (!intIn(body.fest, 0, 3)) return { ok: false, message: "Pick one. We'll know if you're lying." };
  const c = typeof body.contact === "string" ? normalizeContact(body.contact) : null;
  if (c?.type !== "email") return { ok: false, message: "Enter a valid email address." }; // no SMS provider yet
  if (body.consent !== true) return { ok: false, message: "Tick the box to confirm, then you're in." };
  if (body.consent_version !== CONSENT_VERSION) return { ok: false, message: "This page is out of date. Refresh and try again." };

  const bt = body.bunk_time;
  const bunk_time = typeof bt === "number" && Number.isFinite(bt) && bt >= 0 && bt < 1000 ? Math.round(bt * 10) / 10 : null;
  const catches = intIn(body.catches, 0, 99) ? (body.catches as number) : null;
  const ref = typeof body.referred_by === "string" && REF_RE.test(body.referred_by) ? body.referred_by.toUpperCase() : null;

  return {
    ok: true,
    value: {
      name, college_raw: college, grad_year: body.grad_year as number, age: body.age as number, spot: body.spot as number, role: body.role as number, deadline: body.deadline as number, fest: body.fest as number,
      contact: c.contact, contact_type: c.type, email_domain: c.type === "email" ? c.contact.split("@")[1] : null,
      bunk_time, catches, skipped_game: body.skipped_game === true || bunk_time === null,
      referred_by: ref, consent_version: body.consent_version as string,
      turnstile_token: typeof body.turnstile_token === "string" ? body.turnstile_token.slice(0, 2048) : "",
    },
  };
}

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31 chars: no 0/O/1/I/L

/** 8 chars, server-side. Rejection sampling keeps it unbiased (248 = 31 * 8). */
export function makeRefCode(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let out = "";
  while (out.length < 8) for (const b of rand(16)) if (b < 248 && out.length < 8) out += REF_ALPHABET[b % 31];
  return out;
}
