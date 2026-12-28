import { CONFIG, siteLink } from "./config";
import { track } from "./analytics";
import { F, SPOTS, ROLES, T_DEADLINE, T_SPOT, T_ROLE } from "./state";
import { $, store, clamp, toast, istNow } from "./util";

const DISP = 'Unbounded, "Arial Black", sans-serif', SANS = 'Inter, system-ui, sans-serif';

/** The card must not draw in fallback fonts. Resolves (never rejects) once the self-hosted faces are ready. */
export const fontsReady: Promise<void> = (document.fonts?.load
  ? Promise.all([document.fonts.load("800 40px Unbounded"), document.fonts.load("800 20px Inter"), document.fonts.load("600 20px Inter")])
  : Promise.resolve([])).then(() => {}, () => {});

function hash(s: string) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

function stats() {
  const h = hash((F.name + F.college).toLowerCase());
  const j = (k: number) => ((h >> (k * 5)) % 13) - 6;
  // base: [tea spiller, canteen regular, main character, hustler]
  const base = [52, 48, 50, 50];
  const bySpot = [[8, 30, 0, -4], [-6, -10, 4, 24], [22, 6, -4, -6], [6, 10, 22, -8]];
  const byRole = [[-4, 0, 6, 22], [20, 4, 14, -4], [14, -2, -12, 6], [4, 12, 8, -10]];
  const byDeadline = [[-6, -2, 4, 4], [6, 4, 2, 2], [8, 6, 8, -4], [4, 6, -4, 10]];
  const byFest = [[2, -4, 24, 0], [-2, 0, 2, 24], [4, 26, -4, -6], [6, 8, -10, -6]];
  const s = F.spot ?? 0, r = F.role ?? 0, d = F.deadline ?? 0, f = F.fest ?? 0;
  // Four answers stack, so scale their pull to keep results spread across 41-99 instead of pinning at 99.
  return base.map((b, i) => clamp(Math.round(b + .7 * ((F.spot != null ? bySpot[s][i] : 0) + (F.role != null ? byRole[r][i] : 0) + (F.deadline != null ? byDeadline[d][i] : 0) + (F.fest != null ? byFest[f][i] : 0)) + j(i)), 41, 99));
}

export function bunkMeter(): number | null {
  const best = store.get("b3d-best");
  if (!best) return null;
  return Math.round(clamp(100 - Math.max(0, best.time - 9) * 2.5 - best.catches * 6, 52, 99));
}

type Ctx = CanvasRenderingContext2D;
function rr(x: Ctx, X: number, Y: number, W: number, H: number, R: number) { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
function setFont(x: Ctx, w: number, s: number, fam: string) { x.font = `${w} ${s}px ${fam}`; }
const spacing = (x: Ctx, px: number) => { if ("letterSpacing" in x) x.letterSpacing = px + "px"; };

/** Story card renderer (1080 × 1920). Layout is checked; keep geometry as is. */
export function drawStory(cv: HTMLCanvasElement) {
  const x = cv.getContext("2d")!, W = 1080, H = 1920;
  const C = { bg: "#0D0D0F", surface: "#17171B", raised: "#1F1F25", line: "#2C2C34", ink: "#F5F5F0", muted: "#9A9AA5", lime: "#D4FF3A", violet: "#B49CFF", anon: "#2A2140" };
  x.clearRect(0, 0, W, H);
  // lime ground with ✦ pattern
  x.fillStyle = C.lime; x.fillRect(0, 0, W, H);
  x.save(); x.fillStyle = "rgba(13,13,15,.07)"; setFont(x, 800, 54, DISP); x.textAlign = "center"; x.textBaseline = "middle";
  for (let yy = 40, row = 0; yy < H; yy += 120, row++) for (let xx = (row % 2 ? 60 : 0); xx < W + 60; xx += 120) { x.save(); x.translate(xx, yy); x.rotate(-.2); x.fillText("✦", 0, 0); x.restore(); }
  x.restore();
  // card + hard violet shadow
  const cx = 64, cy = 140, cw = W - 128, ch = 1640;
  x.fillStyle = C.violet; rr(x, cx + 18, cy + 18, cw, ch, 64); x.fill();
  x.fillStyle = C.bg; rr(x, cx, cy, cw, ch, 64); x.fill();
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  // wordmark
  setFont(x, 800, 104, DISP);
  const wm = ["bunk", "3", "d"], widths = wm.map(t => x.measureText(t).width), tw = widths.reduce((a, b) => a + b, 0);
  let wx = W / 2 - tw / 2; x.textAlign = "left";
  wm.forEach((t, i) => { x.fillStyle = i === 1 ? C.lime : C.ink; x.fillText(t, wx, cy + 150); wx += widths[i]; });
  x.textAlign = "center";
  setFont(x, 800, 26, SANS); x.fillStyle = C.muted;
  const now = new Date();
  const mon = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", month: "short" }).format(now).toUpperCase() + " " + istNow(now).getUTCFullYear();
  spacing(x, 6);
  x.fillText(`WAITLIST REPORT CARD · ${mon}`, W / 2, cy + 205);
  spacing(x, 0);

  // photo / initials
  const px = cx + 56, py = cy + 260, pw = 420, ph = 440;
  x.save(); x.translate(px + pw / 2, py + ph / 2); x.rotate(-.035); x.translate(-(px + pw / 2), -(py + ph / 2));
  rr(x, px, py, pw, ph, 44); x.save(); x.clip();
  if (F.photo) {
    const im = F.photo, r = Math.max(pw / im.width, ph / im.height), iw = im.width * r, ih = im.height * r;
    x.drawImage(im, px + (pw - iw) / 2, py + (ph - ih) / 2, iw, ih);
  } else {
    x.fillStyle = C.anon; x.fillRect(px, py, pw, ph);
    const ini = (F.name || "You").trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
    setFont(x, 800, 180, DISP); x.fillStyle = C.violet; x.fillText(ini, px + pw / 2, py + ph / 2 + 64);
  }
  x.restore(); x.lineWidth = 8; x.strokeStyle = C.lime; rr(x, px, py, pw, ph, 44); x.stroke(); x.restore();

  // bunk meter ring
  const bm = bunkMeter();
  const rx = cx + cw - 56 - 210, ry = py + 200, R = 145;
  setFont(x, 800, 26, SANS); x.fillStyle = C.muted; spacing(x, 5);
  x.fillText("BUNK METER", rx, py + 36); spacing(x, 0);
  x.lineWidth = 36; x.lineCap = "round";
  x.strokeStyle = C.raised; x.beginPath(); x.arc(rx, ry, R, 0, Math.PI * 2); x.stroke();
  const pv = bm ?? 50;
  x.strokeStyle = C.lime; x.beginPath(); x.arc(rx, ry, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pv / 100); x.stroke();
  setFont(x, 800, bm == null ? 72 : 108, DISP); x.fillStyle = C.ink;
  x.fillText(bm == null ? "skip" : String(bm), rx - (bm == null ? 0 : 22), ry + (bm == null ? 24 : 36));
  if (bm != null) { setFont(x, 800, 44, DISP); x.fillStyle = C.lime; x.fillText("%", rx + 86, ry + 34); }
  // pill
  const pill = "EARLY MEMBER"; setFont(x, 800, 30, SANS); const plw = x.measureText(pill).width + 64;
  x.fillStyle = C.lime; rr(x, rx - plw / 2, py + 380, plw, 64, 32); x.fill();
  x.fillStyle = C.bg; x.fillText(pill, rx, py + 424);
  const best = store.get("b3d-best");
  setFont(x, 600, 26, SANS); x.fillStyle = C.muted;
  x.fillText(best ? `bunked lecture 4 in ${best.time.toFixed(1)}s` : "skipped the bunk game", rx, py + 470);

  // title
  const title = `${T_DEADLINE[F.deadline ?? 1]} ${T_SPOT[F.spot ?? 2]} ${T_ROLE[F.role ?? 0]}`;
  let ts = 46; setFont(x, 800, ts, DISP); while (x.measureText(title).width > cw - 120 && ts > 26) { ts -= 2; setFont(x, 800, ts, DISP); }
  x.fillStyle = C.ink; x.fillText(title, W / 2, py + ph + 108);

  // stat tiles
  const st = stats(), labels = ["TEA SPILLER", "CANTEEN REGULAR", "MAIN CHARACTER", "HUSTLER"];
  const gx = cx + 56, gy = py + ph + 148, gw = (cw - 112 - 28) / 2, gh = 170;
  labels.forEach((lb, i) => {
    const tx = gx + (i % 2) * (gw + 28), ty = gy + Math.floor(i / 2) * (gh + 28);
    x.fillStyle = C.surface; rr(x, tx, ty, gw, gh, 36); x.fill();
    x.lineWidth = 3; x.strokeStyle = C.line; x.stroke();
    setFont(x, 800, 26, SANS); x.fillStyle = C.muted; spacing(x, 4);
    x.fillText(lb, tx + gw / 2, ty + 58); spacing(x, 0);
    setFont(x, 800, 84, DISP); x.fillStyle = i % 2 ? C.violet : C.lime; x.fillText(st[i] + "%", tx + gw / 2, ty + 140);
  });

  // answers
  const ay = gy + 2 * gh + 28 + 70;
  setFont(x, 600, 30, SANS); x.fillStyle = C.ink;
  x.fillText(`11 AM status: ${F.spot != null ? SPOTS[F.spot] : "TBD"}`, W / 2, ay);
  x.fillStyle = C.muted; x.fillText(`Group chat role: ${F.role != null ? ROLES[F.role] : "TBD"}`, W / 2, ay + 48);

  // name
  const nm = (F.name || "Your name").trim();
  let ns = 110; setFont(x, 800, ns, DISP); while (x.measureText(nm).width > cw - 120 && ns > 48) { ns -= 4; setFont(x, 800, ns, DISP); }
  x.fillStyle = C.lime; x.fillText(nm, W / 2, ay + 150);
  // college pill
  const cl = (F.college || "Your college").toUpperCase();
  let cs = 28; setFont(x, 800, cs, SANS); while (x.measureText(cl).width > cw - 220 && cs > 18) { cs -= 1; setFont(x, 800, cs, SANS); }
  const clw = x.measureText(cl).width + 70;
  x.fillStyle = C.raised; rr(x, W / 2 - clw / 2, ay + 186, clw, 60, 30); x.fill();
  x.fillStyle = C.ink; x.fillText(cl, W / 2, ay + 226);
  setFont(x, 600, 26, SANS); x.fillStyle = C.muted;
  x.fillText(F.college ? `help ${F.college.length > 30 ? "my college" : F.college} hit ${CONFIG.GOAL} this month` : `${CONFIG.GOAL} sign-ups = a Bunk3d event on campus`, W / 2, ay + 292);

  // footer on lime
  setFont(x, 800, 40, DISP); x.fillStyle = C.bg;
  x.fillText("get yours on " + CONFIG.SITE_URL.replace(/^https?:\/\//, ""), W / 2, H - 64);
}

let miniQueued = false;
export function refreshMini(bump?: boolean) {
  if (miniQueued) return; miniQueued = true;
  requestAnimationFrame(() => { miniQueued = false; fontsReady.then(() => drawStory($<HTMLCanvasElement>("mini"))); });
  if (bump) { const m = document.querySelector<HTMLElement>(".miniwrap")!; m.classList.remove("bump"); void m.offsetWidth; m.classList.add("bump"); }
}

/* ---------- share / save ---------- */
const storyFile = () => new Promise<Blob | null>(res => $<HTMLCanvasElement>("story").toBlob(b => res(b), "image/png"));
const fileName = () => `bunk3d-${(F.name || "me").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "me"}.png`;

export async function saveStory() {
  const blob = await storyFile(); if (!blob) return toast("Couldn't make the image. Try again.");
  try {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileName();
    document.body.append(a); a.click(); a.remove();
    track("story_save");
    toast("Downloading your story card");
  } catch { toast("Long-press the card and save the image."); }
}

export async function shareStory() {
  const blob = await storyFile(); if (!blob) return toast("Couldn't make the image. Try again.");
  const file = new File([blob], fileName(), { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "My Bunk3d report card", text: `Get yours on ${siteLink("story_card", "share", store.get("b3d-signup")?.ref)}` });
      track("story_share");
      return;
    }
  } catch (err) { if ((err as Error)?.name === "AbortError") return; }
  toast("Sharing isn't available here, so we'll save it instead.");
  saveStory();
}
