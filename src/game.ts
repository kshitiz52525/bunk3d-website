import { track } from "./analytics";
import { showDone, onUnlocked } from "./form";
import { confetti, isRM, roll, sfx } from "./ui";
import { $, esc, rand, store, toast } from "./util";

const LINES = ["Lecture 4: Thermodynamics", "ΔU = Q − W", "Q → heat added to the system", "W → work done BY the system", "entropy always increases", "!! ATTENDANCE IS MANDATORY !!", "next week: surprise quiz"];
type State = "intro" | "count" | "play" | "caught" | "won";
type Prof = "back" | "warn" | "front" | "sleep";
const G = { state: "intro" as State, prog: 0, moving: false, catches: 0, t: 0, prof: "back" as Prof, pt: 0, grace: 0, chars: 0, stepT: 0, trailT: 0, last: 0 };
let profEl: HTMLElement, playerEl: HTMLElement, stage: HTMLElement, hold: HTMLButtonElement;

function setProf(mode: Prof) {
  G.prof = mode;
  const chip = $("profChip"), b = $("bubble");
  profEl.classList.remove("back", "front", "warn", "sleep");
  stage.classList.toggle("watch", mode === "front");
  chip.classList.remove("warn", "alert", "sleep");
  b.classList.remove("show", "hot");
  if (mode === "back") { profEl.classList.add("back"); $("profTxt").textContent = "PROF: WRITING"; G.pt = rand(1.3, 2.6); }
  if (mode === "warn") { profEl.classList.add("back", "warn"); chip.classList.add("warn"); $("profTxt").textContent = "PROF: ...AHEM"; b.textContent = "ahem."; b.classList.add("show"); G.pt = .55; sfx.ahem(); }
  if (mode === "front") { profEl.classList.add("front"); profEl.classList.remove("turning"); void profEl.offsetWidth; profEl.classList.add("turning"); chip.classList.add("alert"); $("profTxt").textContent = "PROF: WATCHING"; b.textContent = "!"; b.classList.add("show", "hot"); G.pt = rand(1, 1.6); G.grace = .16; }
  if (mode === "sleep") { profEl.classList.add("sleep", "back"); chip.classList.add("sleep"); $("profTxt").textContent = "PROF: ASLEEP"; G.pt = 1e9; }
}

function renderBoard() {
  let left = Math.floor(G.chars); const out: [string, string][] = [];
  for (const ln of LINES) { if (left <= 0) break; out.push([ln.slice(0, left), ln]); left -= ln.length; }
  const vis = out.slice(-4);
  $("board").innerHTML = vis.map(([s, full], i) => `<div class="ln ${full.startsWith("!!") ? "u" : ""}">${esc(s)}${i === vis.length - 1 && G.prof !== "front" ? '<span class="caret"></span>' : ""}</div>`).join("");
  if (Math.floor(G.chars) >= LINES.join("").length) G.chars = 0;
}

function chalkDust() {
  const r = profEl.getBoundingClientRect(), s = stage.getBoundingClientRect();
  const d = document.createElement("span"); d.className = "chalkdust";
  d.style.left = (r.right - s.left) + "px"; d.style.top = (r.top - s.top + r.height * .25) + "px";
  d.style.setProperty("--dx", rand(-12, 12) + "px"); d.style.setProperty("--dy", rand(10, 30) + "px");
  stage.append(d); setTimeout(() => d.remove(), 900);
}

function drawPlayer() {
  playerEl.style.left = (5 + G.prog * 80) + "%";
  $("progFill").style.width = (G.prog * 100) + "%";
  $("progTxt").textContent = Math.floor(G.prog * 100) + "%";
  playerEl.classList.toggle("moving", G.moving && G.state === "play");
  playerEl.classList.toggle("frozen", !G.moving && G.prof === "front" && G.state === "play");
}

/* The loop only runs while G.state is "play"; anything that returns to "play" calls ensureLoop(). */
let looping = false;
function ensureLoop() { if (looping) return; looping = true; G.last = 0; requestAnimationFrame(gameLoop); }
function gameLoop(ts: number) {
  if (G.state !== "play") { looping = false; return; }
  const dt = Math.min(.05, (ts - (G.last || ts)) / 1000); G.last = ts;
  G.t += dt; $("timeChip").textContent = G.t.toFixed(1) + "s";
  G.pt -= dt;
  if (G.prof === "back" || G.prof === "sleep") { G.chars += dt * 16; if (Math.random() < .25) chalkDust(); renderBoard(); }
  if (G.pt <= 0) { setProf(G.prof === "back" ? "warn" : G.prof === "warn" ? "front" : "back"); renderBoard(); }
  if (G.prof === "front") G.grace -= dt;
  if (G.moving) {
    G.prog = Math.min(1, G.prog + dt * .17);
    G.stepT -= dt; if (G.stepT <= 0) { sfx.step(); G.stepT = .24; }
    G.trailT -= dt; if (G.trailT <= 0) { G.trailT = .12; const t = document.createElement("span"); t.className = "trail"; t.style.left = (6 + G.prog * 80) + "%"; stage.append(t); setTimeout(() => t.remove(), 1000); }
    if (G.prof === "front" && G.grace <= 0 && G.prog < 1) caught(); // at the door already: that's a win
  }
  if (G.prog >= 1) win(false);
  drawPlayer();
  requestAnimationFrame(gameLoop);
}

function caught() {
  G.state = "caught"; G.moving = false; G.catches++;
  track("game_caught", { catches: G.catches });
  $("caughtChip").textContent = "CAUGHT " + G.catches;
  sfx.caught();
  stage.classList.remove("shake"); void stage.offsetWidth; if (!isRM()) stage.classList.add("shake");
  playerEl.classList.add("hit");
  const pity = G.catches >= 2;
  $("stampSub").textContent = pity ? "...PROF IS GETTING SLEEPY" : "BACK TO CHECKPOINT";
  $("stamp").classList.remove("show"); void $("stamp").offsetWidth; $("stamp").classList.add("show");
  setTimeout(() => {
    playerEl.classList.remove("hit");
    G.prog = Math.floor(G.prog * 3) / 3;
    setProf(pity ? "sleep" : "back");
    if (pity) toast("Prof dozed off. Go, go, go.");
    G.state = "play"; drawPlayer(); renderBoard(); ensureLoop();
  }, 1100);
}

function setMoving(v: boolean) {
  if (G.state !== "play") { G.moving = false; hold.classList.remove("on"); return; }
  G.moving = v; hold.classList.toggle("on", v);
  hold.textContent = v ? "SNEAKING…" : "HOLD TO SNEAK";
}

function resetGame() {
  Object.assign(G, { prog: 0, moving: false, catches: 0, t: 0, chars: 0, stepT: 0, trailT: 0 });
  $("caughtChip").textContent = "CAUGHT 0"; $("timeChip").textContent = "0.0s";
  $("door").classList.remove("open");
  setProf("back"); renderBoard(); drawPlayer();
}

function startGame() {
  if (G.state !== "intro") return;
  track("game_start");
  G.state = "count"; resetGame();
  $("intro").classList.add("off"); $("countOv").classList.remove("off");
  const seq = ["3", "2", "1", "GO"]; let i = 0;
  const step = () => {
    const n = $("countNum"); n.textContent = seq[i]; n.classList.remove("go"); void n.offsetWidth; n.classList.add("go");
    i === 3 ? sfx.go() : sfx.beep();
    if (++i < seq.length) setTimeout(step, isRM() ? 350 : 650);
    else setTimeout(() => { $("countOv").classList.add("off"); G.state = "play"; hold.disabled = false; hold.focus({ preventScroll: true }); ensureLoop(); }, isRM() ? 300 : 500);
  };
  step();
}

function win(skipped: boolean) {
  if (G.state === "won") return;
  const time = G.t, catches = G.catches;
  G.state = "won"; G.moving = false; hold.disabled = true; hold.classList.remove("on");
  track(skipped ? "game_skip" : "game_win", skipped ? undefined : { time: +time.toFixed(1), catches });
  const prev = store.get("b3d-best");
  if (!skipped && (!prev || time < prev.time)) store.set("b3d-best", { time, catches });
  store.set("b3d-bunked", true);
  if (!skipped) { $("door").classList.add("open"); sfx.win(); }
  const r = (skipped ? $("startBtn") : $("door")).getBoundingClientRect();
  const w = $("wipe");
  w.style.setProperty("--x", (r.left + r.width / 2) + "px");
  w.style.setProperty("--y", (r.top + r.height / 2) + "px");
  $("wipeSub").textContent = skipped ? "THE DOOR WAS OPEN ANYWAY" : `ESCAPED IN ${time.toFixed(1)}s · CAUGHT ${catches}×`;
  setTimeout(() => {
    w.classList.remove("out"); w.classList.add("in");
    setTimeout(() => {
      showUnlocked({ time: skipped ? null : time, catches });
      $("play").scrollIntoView({ behavior: "auto", block: "start" });
      confetti();
      w.classList.remove("in"); w.classList.add("out");
      setTimeout(() => { w.classList.remove("out"); }, 750);
    }, isRM() ? 400 : 1500);
  }, skipped || isRM() ? 0 : 450);
}

/* ---------- unlocked hero ---------- */
function megaHTML() {
  return [["college", ""], ["happens", ""], ["outside", "hl"], ["class", "hl"]].map(([w, c], i) => `<span class="w"><span class="${c}" style="animation-delay:${.15 + i * .09}s">${w}</span></span>`).join(" ");
}

export function showUnlocked(run: { time: number | null; catches: number } | null, quiet?: boolean) {
  $("gameView").hidden = true; $("unlockView").hidden = false;
  $("mega").innerHTML = megaHTML();
  const best = store.get("b3d-best");
  const t = run && run.time != null ? run.time : best ? best.time : null;
  $("ulabel").textContent = t != null ? `Sign-up unlocked · you bunked in ${t.toFixed(1)}s` : "Sign-up unlocked";
  $("escape").innerHTML = t != null ? `<div class="stat"><b>${t.toFixed(1)}s</b><span>YOUR BUNK TIME</span></div><div class="stat"><b>${run ? run.catches : best.catches}×</b><span>CAUGHT</span></div>` : "";
  document.body.classList.add("unlocked-state");
  document.querySelectorAll<HTMLElement>(".gocta").forEach(b => { b.textContent = "Join the waitlist →"; roll(b); });
  const uv = $("unlockView"); uv.classList.remove("reveal"); if (!quiet) { void uv.offsetWidth; uv.classList.add("reveal"); }
  onUnlocked();
  const me = store.get("b3d-signup"); if (me) showDone(me, true);
}

/** Space only starts the game when the classroom is in view; anywhere else it should scroll the page as usual. */
function stageOnScreen() {
  const r = stage.getBoundingClientRect();
  return r.height > 0 && r.bottom > 0 && r.top < innerHeight;
}

export function initGame() {
  profEl = $("prof"); playerEl = $("player"); stage = $("stage"); hold = $<HTMLButtonElement>("hold");

  /* desks and the kids on them */
  const rows: [number, number[]][] = [[47, [10, 30, 56, 76]], [64, [4, 24, 62, 82]]];
  const skins = ["#C68A6B", "#A9705A", "#D9A27F", "#8E5B44", "#B98262"];
  let html = "", k = 0;
  rows.forEach(([top, lefts]) => lefts.forEach(l => {
    html += `<div class="desk" style="top:${top}%;left:${l}%">` + ([["a", skins[k % 5]], ["b", skins[(k + 2) % 5]]] as const).map(([c, s], j) => `<span class="kid ${c} ${k === 2 && j === 0 ? "nod" : ""} ${k === 5 && j === 1 ? "phone" : ""}" style="background:${s}"></span>`).join("") + `</div>`;
    k++;
  }));
  $("desks").innerHTML = html;

  $("introTitle").innerHTML = "BUNK THIS CLASS".split("").map((c, i) => c === " " ? " " : `<span class="l" style="animation-delay:${i * 45}ms">${c}</span>`).join("");

  hold.addEventListener("pointerdown", e => { e.preventDefault(); hold.setPointerCapture?.(e.pointerId); setMoving(true); });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => hold.addEventListener(ev, () => setMoving(false)));
  hold.addEventListener("contextmenu", e => e.preventDefault());
  stage.addEventListener("pointerdown", e => { if (G.state === "play" && !(e.target as Element).closest("button")) { e.preventDefault(); stage.setPointerCapture?.(e.pointerId); setMoving(true); } });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => stage.addEventListener(ev, () => { if (G.state === "play") setMoving(false); }));
  addEventListener("keydown", e => {
    if ((e.code === "Space" || e.code === "ArrowRight") && G.state === "play") { e.preventDefault(); if (!e.repeat) setMoving(true); }
    else if (e.code === "Space" && G.state === "intro" && document.activeElement === document.body && stageOnScreen()) { e.preventDefault(); startGame(); }
  });
  addEventListener("keyup", e => { if (e.code === "Space" || e.code === "ArrowRight") setMoving(false); });
  addEventListener("blur", () => setMoving(false));
  /* Let go of the hold if the tab is hidden mid-sneak, so the player isn't caught by a loop that can't see them. */
  document.addEventListener("visibilitychange", () => { if (document.hidden) setMoving(false); });

  $("startBtn").addEventListener("click", startGame);
  $("skipBtn").addEventListener("click", () => win(true));

  $("replay").addEventListener("click", () => {
    $("unlockView").hidden = true; $("gameView").hidden = false;
    G.state = "intro"; resetGame(); $("intro").classList.remove("off");
    $("play").scrollIntoView({ behavior: isRM() ? "auto" : "smooth" });
  });
  document.querySelectorAll<HTMLElement>(".gocta").forEach(b => {
    roll(b);
    b.addEventListener("click", () => {
      const target = document.body.classList.contains("unlocked-state") ? $("join") : $("play");
      target.scrollIntoView({ behavior: isRM() ? "auto" : "smooth", block: "start" });
    });
  });

  setProf("back"); renderBoard(); drawPlayer();
}

/** Returning winners skip straight to the form. */
export function bootGame() { if (store.get("b3d-bunked")) showUnlocked(null, true); }
