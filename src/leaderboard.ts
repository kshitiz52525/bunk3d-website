import { CONFIG } from "./config";
import { fetchBoard, type BoardData, type BoardRow } from "./api";
import { isRM } from "./ui";
import { $, esc, fmt, istNow, norm, store } from "./util";

let shown = false;
let data: BoardData | null = null;
let failed = false;
/** This session's own sign-up result, so the board is right even if the edge cache (60s) hasn't caught up. */
let mine: BoardRow | null = null;

export const setMine = (m: BoardRow) => { mine = m; };

/** Rows to render: the API's top 10 plus the viewer's college, with this session's sign-up merged in. */
function rows(): BoardRow[] {
  const out = (data?.rows ?? []).map(r => ({ ...r }));
  if (data?.mine && !out.some(r => norm(r.college) === norm(data!.mine!.college))) out.push({ ...data.mine });
  if (mine) {
    const hit = out.find(r => norm(r.college) === norm(mine!.college));
    if (hit) { if (hit.count < mine.count) hit.count = mine.count; } else out.push({ ...mine });
  }
  return out.sort((a, b) => b.count - a.count || a.rank - b.rank);
}

/** The viewer's college standing: what the "done" panel shows. */
export function standing(): BoardRow | null {
  const me = store.get("b3d-signup");
  const name = mine?.college || me?.collegeName || me?.college;
  return name ? rows().find(r => norm(r.college) === norm(name)) ?? null : null;
}

export function renderBoard(animate: boolean) {
  const me = store.get("b3d-signup");
  const myName = norm(mine?.college || me?.collegeName || me?.college || "");
  const list = rows(), el = $("lb");
  if (failed && !list.length) { el.innerHTML = `<p class="fine">Couldn't load the board right now. Try again in a minute.</p>`; return; }
  if (!data && !list.length) { el.innerHTML = `<p class="fine">Loading the board…</p>`; return; }
  if (!list.length) { el.innerHTML = `<p class="bempty">Be the first from your college</p>`; return; }
  const goal = data?.goal ?? CONFIG.GOAL;
  el.innerHTML = list.map((r, i) => {
    const full = r.count >= goal, isMine = !!myName && norm(r.college) === myName;
    return `<div class="brow"><span class="rank">${String(r.rank || i + 1).padStart(2, "0")}</span>
      <div style="min-width:0"><div class="name">${esc(r.college)}${isMine ? '<span class="you">YOU</span>' : ""}${full ? '<span class="unl">✓ EVENT UNLOCKED</span>' : ""}</div>
      <div class="bar ${full ? "full" : ""}"><div data-w="${Math.min(100, r.count / goal * 100)}"></div></div></div>
      <div class="bcount"><b data-n="${r.count}">${animate && !shown ? 0 : fmt(r.count)}</b><span>${full ? "goal hit" : fmt(Math.max(0, goal - r.count)) + " to go"}</span></div></div>`;
  }).join("");
  if (!animate || shown) {
    el.querySelectorAll<HTMLElement>(".bar>div").forEach(d => d.style.width = d.dataset.w + "%");
    el.querySelectorAll<HTMLElement>("b[data-n]").forEach(b => b.textContent = fmt(+b.dataset.n!));
  }
}

/** Fetch real counts (top 10 + the viewer's college), then redraw. Safe to call again after a sign-up. */
export async function loadBoard(): Promise<BoardData | null> {
  const me = store.get("b3d-signup");
  try { data = await fetchBoard(me?.college); failed = false; } catch { failed = true; }
  renderBoard(true);
  return data;
}

export function playBoard() {
  if (shown) return; shown = true;
  const el = $("lb");
  el.querySelectorAll<HTMLElement>(".bar>div").forEach((d, i) => setTimeout(() => d.style.width = d.dataset.w + "%", i * 90));
  el.querySelectorAll<HTMLElement>("b[data-n]").forEach(b => {
    const n = +b.dataset.n!, t0 = performance.now(), D = isRM() ? 1 : 1400;
    (function f(now: number) { const p = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - p, 3); b.textContent = fmt(Math.round(n * e)); if (p < 1) requestAnimationFrame(f); })(t0);
  });
}

/* ---------- clocks: header IST clock and the month countdown, both in IST ---------- */
const lastClock: Record<string, string> = {};
const p2 = (n: number) => String(n).padStart(2, "0");

export function clocks() {
  const now = new Date(), s = istNow(now);
  const hh = p2(s.getUTCHours()), mm = p2(s.getUTCMinutes());
  $("ist").innerHTML = `${hh}<span class="colon">:</span>${mm}`; $("ist2").textContent = `${hh}:${mm}`;
  // Month boundary at 00:00 IST on the 1st: both "now" and the end are expressed on the IST-shifted clock.
  let ms = Math.max(0, Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1) - s.getTime());
  const d = Math.floor(ms / 864e5); ms -= d * 864e5; const h = Math.floor(ms / 36e5); ms -= h * 36e5; const m = Math.floor(ms / 6e4);
  ([["cd", String(d)], ["ch", p2(h)], ["cm", p2(m)]] as const).forEach(([id, v]) => {
    if (lastClock[id] !== v) { const el = $(id); el.textContent = v; el.classList.remove("tickd"); void el.offsetWidth; el.classList.add("tickd"); lastClock[id] = v; }
  });
  const month = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", month: "long" }).format(now);
  $("clockLabel").textContent = `Time left in ${month}`;
  $("boardMonth").textContent = `${month} ${s.getUTCFullYear()} · goal ${CONFIG.GOAL}`;
}

export function initLeaderboard() {
  renderBoard(true);
  clocks(); setInterval(clocks, 10000);
  loadBoard();
}
