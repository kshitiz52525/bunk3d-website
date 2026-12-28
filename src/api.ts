import { CONFIG } from "./config";

export interface SignupPayload {
  name: string; college: string; grad_year: number; age: number; spot: number; role: number; deadline: number; fest: number; contact: string;
  bunk_time: number | null; catches: number | null; skipped_game: boolean;
  referred_by: string; consent: true; consent_version: string; turnstile_token: string;
}
export interface SignupResult { ref_code: string; college_name: string | null; college_count: number; rank: number; already: boolean }
export interface BoardRow { college: string; count: number; rank: number }
export interface BoardData { goal: number; month: string; rows: BoardRow[]; mine: BoardRow | null }

export class ApiError extends Error {
  constructor(public code: string, message = code) { super(message); }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  if (!CONFIG.API_BASE) throw new ApiError("not_configured");
  let res: Response;
  try { res = await fetch(`${CONFIG.API_BASE}/${path}`, init); } catch { throw new ApiError("network"); }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(body?.error || (res.status === 429 ? "rate_limited" : "server"), body?.message);
  return body as T;
}

const post = (path: string, body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const postSignup = (p: SignupPayload) => call<SignupResult>("signup", post("signup", p));
export const fetchBoard = (college?: string) =>
  call<BoardData>("leaderboard" + (college ? `?college=${encodeURIComponent(college)}` : ""));

/** Waitlist position. Null if unknown, or if the deployed function is older than this page. */
export interface Position { position: number; invites: number }
export const fetchPosition = (ref: string) =>
  call<{ me?: Position | null }>(`leaderboard?ref=${encodeURIComponent(ref)}`).then(r => r.me ?? null, () => null);

/** Names for the datalist: every college that has a sign-up, so it starts empty and grows. */
export async function fetchColleges(): Promise<string[]> {
  if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) return [];
  try {
    const res = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/colleges?select=name&order=name`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}` } });
    if (!res.ok) throw new Error();
    const rows: { name: string }[] = await res.json();
    return rows.map(r => r.name);
  } catch { return []; }
}
