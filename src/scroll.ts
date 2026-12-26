import { isRM, sfx } from "./ui";
import { $, clamp, esc } from "./util";

const T1 = ["bunk3d", "college happens outside class", "verified students only", "open to every college"];
const T2 = ["500 sign-ups = we come to your campus", "giveaways for the list", "something classified is coming", "the waitlist gets in first"];
const fillTrack = (el: HTMLElement, words: string[]) => { const one = words.map(w => `<span>${w}</span><em>✦</em>`).join(""); el.innerHTML = one + one + one + one; };

/* ============ A DAY OUTSIDE CLASS (pinned) ============ */
const DAY = [
  { t: "09:12", tag: "Tea", title: "Spill the Tea", desc: "Your campus feed. Posts, polls and confessions from verified students at your college. Anonymous posting is a real choice.", g: "var(--lime)" },
  { t: "11:40", tag: "Study", title: "Notes, PYQs, attendance", desc: "Previous year papers and notes from people in your own courses, plus your timetable and how many classes you can still miss.", g: "var(--info)" },
  { t: "14:05", tag: "The Crew", title: "Your clubs, levelled up", desc: "Join clubs, pick up tasks, run Side Quests, and see how your club stacks up on campus.", g: "var(--violet)" },
  { t: "17:30", tag: "What’s Poppin’", title: "Every event worth going to", desc: "Fests, hackathons, tournaments and workshops on your campus and across your city. Register and find teammates.", g: "var(--lime)" },
  { t: "20:15", tag: "The Hustle", title: "Paid gigs on the side", desc: "Event crew, creator work and brand campaigns near you. Pay terms shown up front, earnings tracked in My Bag.", g: "var(--violet)" },
  { t: "23:59", tag: "Classified", title: "▓▓▓▓▓ · ▓▓▓▓▓", desc: "Something for the hours between classes. The waitlist sees it first.", g: "var(--anon-ink)" },
];
let scrs: HTMLElement[] = [], dayStep = -1;
function renderDay(k: number) {
  if (k === dayStep) return;
  dayStep = k; const d = DAY[k];
  $("daypin").style.setProperty("--g", d.g);
  $("dlabel").textContent = `A day outside class · ${String(k + 1).padStart(2, "0")} / 06`;
  const dt = $("dtime"); dt.classList.remove("anim"); dt.innerHTML = d.t.split("").map((c, i) => `<span style="--i:${i}">${c}</span>`).join(""); void dt.offsetWidth; dt.classList.add("anim");
  const ti = $("dtitle"); ti.classList.remove("anim");
  let n = 0;
  const chars = (s: string) => s.split("").map(c => c === " " ? " " : `<span class="c" style="--i:${n++}">${esc(c)}</span>`).join("");
  ti.innerHTML = `<span class="tag">${chars(d.tag)}</span><br>${chars(d.title)}`;
  void ti.offsetWidth; ti.classList.add("anim");
  $("ddesc").textContent = d.desc;
  scrs.forEach((s, i) => s.classList.toggle("on", i === k));
  $("phone").classList.toggle("flip", k % 2 === 1);
  sfx.tick();
}

/* ============ SCROLL ENGINE ============ */
export function initScroll() {
  fillTrack($("trk1"), T1); fillTrack($("trk2"), T2);

  /* statement words */
  const accents = ["75%.", "25%"];
  $("bigtxt").innerHTML = $("bigtxt").textContent!.trim().split(/\s+/).map(w => `<span class="sw${accents.includes(w) ? " acc" : ""}">${esc(w)}</span>`).join(" ");

  $("dticks").innerHTML = DAY.map(() => "<i></i>").join("");
  scrs = [...document.querySelectorAll<HTMLElement>(".scr")];
  renderDay(0);

  /* scroll cue: hidden while the game or form is on screen (it covered their buttons), then stays until there's (almost) nothing left to scroll */
  const onScroll = () => {
    const left = document.documentElement.scrollHeight - innerHeight - scrollY;
    $("cue").classList.toggle("gone", left < 160 || $("play").getBoundingClientRect().bottom > 0);
  };
  addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll); onScroll();

  const tickets = [...document.querySelectorAll<HTMLElement>(".ticket")];
  const sws = [...document.querySelectorAll<HTMLElement>(".sw")];
  let lastY = scrollY, vel = 0, tx1 = 0, tx2 = 0, litN = -1;

  function frame() {
    requestAnimationFrame(frame);
    /* Nothing to animate in a background tab; keep lastY fresh so returning doesn't read as a huge scroll burst. */
    if (document.hidden) { lastY = scrollY; return; }
    const y = scrollY, vh = innerHeight;
    const dy = y - lastY; lastY = y;
    vel += (dy - vel) * .12;
    const max = Math.max(1, document.documentElement.scrollHeight - vh);
    const p = clamp(y / max, 0, 1);
    $("pbar").style.transform = `scaleX(${p})`;
    $("sem").textContent = String(Math.round(p * 100)).padStart(3, "0");

    /* tapes: base drift + scroll velocity */
    if (!isRM()) {
      const boost = clamp(vel * .6, -30, 30);
      tx1 -= .6 + boost; tx2 += .5 + boost;
      const w1 = $("trk1").scrollWidth / 4, w2 = $("trk2").scrollWidth / 4;
      if (w1) tx1 = ((tx1 % w1) - w1) % w1;
      if (w2) tx2 = ((tx2 % w2) - w2) % w2;
      const sk = clamp(vel * .25, -8, 8);
      $("trk1").style.transform = `translateX(${tx1}px) skewX(${-sk}deg)`;
      $("trk2").style.transform = `translateX(${tx2}px) skewX(${sk}deg)`;
    }

    /* statement: light words as it crosses the viewport */
    const sr = $("bigtxt").getBoundingClientRect();
    const sp = clamp((vh * .85 - sr.top) / (sr.height + vh * .35), 0, 1);
    const n = isRM() ? sws.length : Math.round(sp * sws.length);
    if (n !== litN) { litN = n; sws.forEach((w, i) => w.classList.toggle("lit", i < n)); }

    /* pinned day */
    const dr = $("day").getBoundingClientRect();
    const span = dr.height - $("daypin").offsetHeight;
    const dp = clamp(-dr.top / Math.max(1, span), 0, .9999);
    renderDay(Math.floor(dp * DAY.length));
    const ticks = $("dticks").children as HTMLCollectionOf<HTMLElement>;
    for (let i = 0; i < ticks.length; i++) ticks[i].style.setProperty("--f", String(clamp(dp * DAY.length - i, 0, 1)));

    /* stacking tickets */
    for (let i = 0; i < tickets.length - 1; i++) {
      const a = tickets[i].getBoundingClientRect(), b = tickets[i + 1].getBoundingClientRect();
      const cov = clamp((a.bottom - b.top) / a.height, 0, 1);
      tickets[i].style.transform = isRM() ? "" : `scale(${1 - cov * .07}) rotate(${(i % 2 ? 1 : -1) * cov * 1.5}deg)`;
      tickets[i].style.filter = `brightness(${1 - cov * .45})`;
    }
  }
  requestAnimationFrame(frame);
}
