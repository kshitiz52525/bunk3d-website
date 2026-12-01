import { session } from "./util";

export const SPOTS = ["Canteen, obviously","Library, locked in","Last bench, half asleep","Not on campus. Bunked."];
export const ROLES = ["The planner","The meme lord","The silent reader","Says “kal pakka” every time"];
export const DEADLINES = ["Weeks early, allegedly","The night before","On the bus to college","Whoever sends theirs first"];
export const FESTS = ["On stage, obviously","Running the show backstage","At the food stalls, all night","Left by 8, asleep by 9"];
/* Title = DEADLINE_WORD + SPOT_WORD + ROLE_WORD: 4 × 4 × 4 = 64 different titles. */
export const T_DEADLINE = ["EARLY-BIRD","MIDNIGHT","LAST-MINUTE","COPY-PASTE"];
export const T_SPOT = ["CANTEEN","LIBRARY","LAST-BENCH","BUNKED-OUT"];
export const T_ROLE = ["PLANNER","MEME LORD","LURKER","KAL-PAKKA KING"];

export interface FormState {
  step: number; name: string; college: string; year: string; age: string;
  spot: number | null; role: number | null; deadline: number | null; fest: number | null; contact: string; photo: HTMLImageElement | null;
}
export const F: FormState = { step: 0, name: "", college: "", year: "", age: "", spot: null, role: null, deadline: null, fest: null, contact: "", photo: null };

/** Referral code from ?ref=<code>, kept in sessionStorage so it survives the game and the form. */
export function readRef(): string {
  const ok = (v: string | null) => (v && /^[A-Za-z0-9]{4,12}$/.test(v) ? v : "");
  const fromUrl = ok(new URLSearchParams(location.search).get("ref"));
  if (fromUrl) session.set("b3d-ref", fromUrl);
  return fromUrl || ok(session.get("b3d-ref"));
}
export const referredBy = readRef();
