import { CONFIG } from "./config";
import { track } from "./analytics";
import { $, store, esc, rand } from "./util";

/* ---------- reduced motion (system or toggle) ---------- */
const mq = matchMedia("(prefers-reduced-motion: reduce)");
let rmUser = store.get("b3d-rm") === true;
export const isRM = () => mq.matches || rmUser;
function applyRM() {
  document.documentElement.classList.toggle("rm", rmUser);
  $("motion").textContent = isRM() ? "MOTION OFF" : "MOTION ON";
  $("motion").setAttribute("aria-pressed", String(isRM()));
}

/* ---------- roll text ---------- */
export function roll(el: HTMLElement) {
  const t = el.textContent!.trim();
  el.innerHTML = `<span class="rl"><span>${esc(t)}</span><span aria-hidden="true">${esc(t)}</span></span>`;
}

/* ---------- sound (WebAudio, off by default) ---------- */
let actx: AudioContext | null = null, soundOn = false;
export function tone(f: number, d = .08, type: OscillatorType = "square", v = .04, f2?: number) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || (window as any).webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + .02);
  } catch {}
}
export const sfx = {
  step() { tone(rand(120, 170), .05, "triangle", .05); },
  ahem() { tone(180, .12, "sawtooth", .04, 140); setTimeout(() => tone(150, .18, "sawtooth", .04, 110), 140); },
  caught() { tone(300, .5, "sawtooth", .06, 60); },
  beep() { tone(660, .09, "square", .04); },
  go() { tone(990, .18, "square", .05); },
  tick() { tone(1200, .03, "square", .02); },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, .22, "square", .05), i * 90)); },
};

/* ---------- confetti ---------- */
export function confetti() {
  if (isRM()) return;
  const c = $<HTMLCanvasElement>("confetti"); c.hidden = false;
  const x = c.getContext("2d")!, dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cols = ["#D4FF3A", "#B49CFF", "#F5F5F0", "#0D0D0F"];
  const P = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + rand(-80, 80), y: innerHeight * .45, vx: rand(-9, 9), vy: rand(-15, -5), r: rand(4, 9), a: rand(0, 6), va: rand(-.3, .3), c: cols[Math.floor(rand(0, 4))], s: Math.random() < .5 }));
  const t0 = performance.now();
  (function f(now: number) {
    const el = now - t0; x.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of P) {
      p.vy += .38; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.globalAlpha = Math.max(0, 1 - el / 2400);
      p.s ? x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2) : (x.beginPath(), x.arc(0, 0, p.r / 2.4, 0, 7), x.fill()); x.restore();
    }
    if (el < 2400) requestAnimationFrame(f); else c.hidden = true;
  })(t0);
}

/* ---------- reveals: only for things below the fold at load ---------- */
export function initReveals(onBoardVisible: () => void) {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target as HTMLElement; el.classList.add("in"); el.classList.remove("pre", "hide"); io.unobserve(el);
    if (el.id === "boardCard") onBoardVisible();
  }), { threshold: .15 });
  const below = (el: Element) => el.getBoundingClientRect().top > innerHeight;
  document.querySelectorAll<HTMLElement>(".rv").forEach((el, i) => {
    if (!isRM() && below(el)) { el.classList.add("pre"); el.style.setProperty("--d", ((i % 4) * .08) + "s"); }
    io.observe(el);
  });
  document.querySelectorAll<HTMLElement>(".split,#giant").forEach(el => { if (!isRM() && below(el)) el.classList.add("hide"); io.observe(el); });
}

/* ---------- cursor (fine pointers only) ---------- */
function initCursor() {
  if (!matchMedia("(pointer:fine)").matches) return;
  const cur = $("cur"); let cx = -100, cy = -100, mx = -100, my = -100;
  addEventListener("pointermove", e => {
    mx = e.clientX; my = e.clientY; cur.classList.add("show");
    const t = (e.target as Element).closest?.<HTMLElement>("[data-cur]");
    if (t) { $("curTxt").textContent = t.dataset.cur!; cur.classList.add("big"); } else cur.classList.remove("big");
  });
  document.addEventListener("pointerleave", () => cur.classList.remove("show"));
  (function mv() {
    if (!document.hidden) { const k = isRM() ? 1 : .2; cx += (mx - cx) * k; cy += (my - cy) * k; cur.style.transform = `translate(${cx}px,${cy}px)`; }
    requestAnimationFrame(mv);
  })();
}

export function initUI() {
  $("motion").addEventListener("click", () => {
    rmUser = !rmUser; store.set("b3d-rm", rmUser); applyRM();
    if (isRM()) track("motion_off");
  });
  applyRM();

  document.querySelectorAll<HTMLElement>("[data-roll]").forEach(roll);

  $("sound").addEventListener("click", () => {
    soundOn = !soundOn;
    document.body.classList.toggle("sound-on", soundOn);
    $("sound").setAttribute("aria-pressed", String(soundOn));
    $("soundTxt").textContent = soundOn ? "SOUND ON" : "SOUND OFF";
    if (soundOn) { sfx.beep(); track("sound_on"); }
  });

  $<HTMLAnchorElement>("followIg").href = CONFIG.INSTAGRAM_URL;
  $("socials").innerHTML = CONFIG.SOCIALS.map(s => `<a class="soc" href="${esc(s.url)}" target="_blank" rel="noopener" data-cur="FOLLOW" data-network="${esc(s.name)}"><span class="rl"><span>Follow on ${esc(s.name)}</span><span aria-hidden="true">Follow on ${esc(s.name)}</span></span><small>${esc(s.handle)}</small></a>`).join("");
  $("socials").addEventListener("click", e => {
    const a = (e.target as Element).closest<HTMLElement>("[data-network]");
    if (a) track("social_click", { network: a.dataset.network! });
  });

  /* split headings */
  document.querySelectorAll<HTMLElement>(".split").forEach(h => {
    h.innerHTML = h.textContent!.trim().split(/\s+/).map((w, i) => `<span class="w"><span style="--i:${i}">${esc(w)}</span></span>`).join(" ");
  });

  $("giant").querySelector(".three")!.addEventListener("click", () => { sfx.win(); confetti(); });
  initCursor();
}


