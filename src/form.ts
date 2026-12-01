import { ApiError, fetchColleges, postSignup, verifyOtp, type SignupPayload, type SignupResult } from "./api";
import { track } from "./analytics";
import { CONFIG } from "./config";
import { loadBoard, setMine, standing } from "./leaderboard";
import { F, ROLES, SPOTS, referredBy } from "./state";
import { drawStory, fontsReady, refreshMini, saveStory, shareStory } from "./story";
import { confetti, sfx } from "./ui";
import { $, clamp, esc, fmt, store, toast } from "./util";

const steps = [...document.querySelectorAll<HTMLElement>(".step")];
/* Steps 0-5 are questions, 6 is contact + consent (sends the OTP), 7 is the OTP check. */
const CONTACT_STEP = 6, OTP_STEP = 7, NSTEPS = steps.length, SHOWN = CONTACT_STEP + 1;

/* ---------- validation: mirrored server-side in supabase/functions/_shared/validate.ts ---------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function check(n: number): string {
  if (n === 0 && !F.name) return "Tell us your name first.";
  if (n === 1 && !F.college) return "Pick your college, or type its full name.";
  if (n === 1 && !F.year) return "Tap your graduation year.";
  if (n === 1 && !/^\d{1,3}$/.test(F.age)) return "Enter your age.";
  if (n === 1 && +F.age < 18) return "Bunk3d sign-ups are for ages 18 and above.";
  if (n === 2 && F.spot == null) return "Pick one. Be honest.";
  if (n === 3 && F.role == null) return "Pick your role.";
  if (n === 4 && F.deadline == null) return "Pick one. No judgement.";
  if (n === 5 && F.fest == null) return "Pick one. We'll know if you're lying.";
  return "";
}

function showErr(msg: string, step = F.step) {
  $("err").textContent = msg; $("err").hidden = false;
  track("form_error", { step: step + 1 });
}

function goStep(n: number, back?: boolean) {
  F.step = clamp(n, 0, NSTEPS - 1);
  steps.forEach((s, i) => { s.classList.toggle("on", i === F.step); s.classList.toggle("backwards", !!back); });
  $("stepLbl").textContent = F.step === OTP_STEP ? "Last check · verify" : `Admission form · ${F.step + 1} / ${SHOWN}`;
  $("fprog").style.width = (Math.min(F.step + 1, SHOWN) / SHOWN * 100) + "%";
  $("backBtn").hidden = F.step === 0;
  $("err").hidden = true;
  const inp = steps[F.step].querySelector<HTMLInputElement>("input:not([type=file])");
  if (inp && matchMedia("(pointer:fine)").matches) inp.focus({ preventScroll: true });
  sfx.tick();
  track("form_step_view", { step: F.step + 1 });
}

function next() {
  if (F.step >= CONTACT_STEP) return;
  const m = check(F.step);
  if (m) return showErr(m);
  goStep(F.step + 1);
}

/* ---------- Turnstile (only when VITE_TURNSTILE_SITEKEY is set) ---------- */
interface Turnstile { render(el: string, o: Record<string, unknown>): string; reset(id?: string): void }
let tsId: string | undefined, tsToken = "", tsLoaded = false;
function initTurnstile() {
  if (!CONFIG.TURNSTILE_SITEKEY || tsLoaded) return;
  tsLoaded = true;
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true;
  s.onload = () => {
    const ts = (window as unknown as { turnstile?: Turnstile }).turnstile;
    tsId = ts?.render("#turnstile", {
      sitekey: CONFIG.TURNSTILE_SITEKEY, theme: "dark", appearance: "interaction-only",
      callback: (t: string) => { tsToken = t; }, "expired-callback": () => { tsToken = ""; }, "error-callback": () => { tsToken = ""; },
    });
  };
  document.head.append(s);
}
function resetTurnstile() { tsToken = ""; try { (window as unknown as { turnstile?: Turnstile }).turnstile?.reset(tsId); } catch {} }

/** Called when the game is won or skipped and the form is on screen. */
let viewed = false;
export function onUnlocked() {
  initTurnstile();
  if (!viewed && !store.get("b3d-signup")) { viewed = true; track("form_step_view", { step: F.step + 1 }); }
}

/* ---------- done state ---------- */
export function showDone(me: { name: string; college: string; ref: string; answers?: Record<string, unknown> }, quiet = false, already = false) {
  if (me.answers) Object.assign(F, me.answers);
  $("form").hidden = true; $("done").hidden = false;
  document.querySelector<HTMLElement>(".miniwrap")!.hidden = true;
  document.querySelector(".okbadge")!.textContent = already ? "✓ YOU'RE ALREADY ON THE LIST" : "✓ YOU'RE ON THE LIST";
  $("doneTitle").textContent = already ? `Welcome back, ${me.name.split(" ")[0]}. You're already on the list.` : `You're in, ${me.name.split(" ")[0]}. Here's your card.`;
  fontsReady.then(() => drawStory($<HTMLCanvasElement>("story")));

  /* The campus count is real: it comes from the server and is redrawn once the board has loaded. */
  const renderCount = () => {
    const st = standing(), name = st?.college || me.college;
    if (!st) { $("doneText").textContent = "Post the card, send the link."; $("doneCount").textContent = ""; return; }
    const left = Math.max(0, CONFIG.GOAL - st.count);
    $("doneText").textContent = left
      ? `${name} needs ${fmt(left)} more sign-ups this month to unlock a Bunk3d event on campus. Post the card, send the link.`
      : `${name} has hit ${CONFIG.GOAL}. Your campus event is unlocked, and we'll be in touch with your clubs.`;
    $("doneBar").style.width = Math.min(100, st.count / CONFIG.GOAL * 100) + "%";
    $("doneCount").textContent = `${fmt(st.count)} / ${CONFIG.GOAL} this month`;
  };
  renderCount();
  loadBoard().then(renderCount);

  const link = `${CONFIG.SITE_URL}/?ref=${me.ref}`;
  $("ref").textContent = link;
  const best = store.get("b3d-best");
  const brag = best ? `I bunked the class in ${best.time.toFixed(1)}s and got on the Bunk3d waitlist.` : `I just joined the Bunk3d waitlist.`;
  $<HTMLAnchorElement>("wa").href = "https://wa.me/?text=" + encodeURIComponent(`${brag} If ${me.college} gets ${CONFIG.GOAL} sign-ups this month, they host an offline event on our campus. Beat my time: ${link}`);
  $("shareHint").textContent = typeof navigator.canShare === "function" ? "Opens your phone's share sheet. Pick Instagram, then Story." : "On a phone this opens the share sheet. Here, it saves the image for you to post.";
  if (!quiet) confetti();
}

/* ---------- submit ---------- */
function errorMessage(err: unknown): string {
  const e = err instanceof ApiError ? err : null;
  switch (e?.code) {
    case "validation": return e.message && e.message !== "validation" ? e.message : "Something in the form needs another look.";
    case "otp_invalid": return "That code isn't right, or it has expired. Check it or tap “Send a new code”.";
    case "otp_send_failed": return "We couldn't send your code. Check the email address and try again.";
    case "no_signup": return "We couldn't find that sign-up. Go back and start again.";
    case "captcha": return "We couldn't confirm you're a person. Give it another go.";
    case "rate_limited": return "Too many tries. Wait a minute, then try again.";
    case "not_configured": return "Sign-ups aren't open yet. Check back soon.";
    default: return "We couldn't save your spot. Check your connection and try again.";
  }
}

/* ---------- finish: show the done state for a verified sign-up ---------- */
function finish(res: SignupResult, already: boolean) {
  const answers = { name: F.name, college: F.college, spot: F.spot, role: F.role, deadline: F.deadline, fest: F.fest, year: F.year };
  const me = { name: F.name, college: F.college, collegeName: res.college_name ?? F.college, ref: res.ref_code, answers };
  store.set("b3d-signup", me);
  if (res.college_name && res.college_count > 0) setMine({ college: res.college_name, count: res.college_count, rank: res.rank });
  /* A college someone just brought to the race joins the dropdown for the next person. */
  if (res.college_name) addCollegeOption(res.college_name);
  track(already ? "signup_duplicate" : "signup_success");
  sfx.win(); showDone(me, false, already);
}

function addCollegeOption(name: string) {
  const dl = $("colleges");
  if (![...dl.children].some(o => (o as HTMLOptionElement).value.toLowerCase() === name.toLowerCase())) dl.insertAdjacentHTML("beforeend", `<option value="${esc(name)}"></option>`);
}

let pendingPayload: SignupPayload | null = null, pendingContact = "";

function otpStep(sentTo: string) {
  $("otpSent").textContent = `Sent to ${sentTo}.`;
  $<HTMLInputElement>("otp").value = "";
  goStep(OTP_STEP);
}

async function sendCode(): Promise<boolean> {
  const res = await postSignup(pendingPayload!);
  if (res.status === "done") { finish(res, true); return false; }
  otpStep(res.sent_to);
  return true;
}

async function submitContact() {
  for (let n = 0; n < CONTACT_STEP; n++) { const m = check(n); if (m) { goStep(n); showErr(m, n); return; } }
  const contact = $<HTMLInputElement>("contact").value.trim();
  if (!EMAIL_RE.test(contact)) return showErr("Enter a valid email address.");
  if (!$<HTMLInputElement>("consent").checked) return showErr("Tick the box to confirm you're 18 or older.");
  if (CONFIG.TURNSTILE_SITEKEY && !tsToken) return showErr("One sec, we're checking you're a person. Try again in a moment.");

  const best = store.get("b3d-best");
  pendingContact = contact;
  pendingPayload = {
    name: F.name, college: F.college, grad_year: +F.year, age: +F.age, spot: F.spot!, role: F.role!, deadline: F.deadline!, fest: F.fest!, contact,
    bunk_time: best ? +best.time.toFixed(1) : null, catches: best ? best.catches : null, skipped_game: !best,
    referred_by: referredBy, consent: true, consent_version: CONFIG.CONSENT_VERSION, turnstile_token: tsToken,
  };
  const btn = $<HTMLButtonElement>("submit");
  btn.disabled = true; btn.textContent = "Sending your code…";
  try { await sendCode(); }
  catch (err) { showErr(errorMessage(err)); resetTurnstile(); }
  finally { btn.disabled = false; btn.textContent = "Send my code →"; }
}

async function submitOtp() {
  const code = $<HTMLInputElement>("otp").value.replace(/\D/g, "");
  if (code.length !== 6) return showErr("Enter the 6-digit code we sent you.");
  const btn = $<HTMLButtonElement>("verifyBtn");
  btn.disabled = true; btn.textContent = "Checking…";
  try { finish(await verifyOtp(pendingContact, code), false); }
  catch (err) { showErr(errorMessage(err)); }
  finally { btn.disabled = false; btn.textContent = "Verify and join →"; }
}

async function resend() {
  if (!pendingPayload) return;
  const btn = $<HTMLButtonElement>("resend"); btn.disabled = true;
  try { pendingPayload.turnstile_token = tsToken; if (await sendCode()) toast("New code sent"); }
  catch (err) { showErr(errorMessage(err)); }
  finally { setTimeout(() => { btn.disabled = false; }, 30000); }
}

function submit(e: Event) {
  e.preventDefault();
  if (F.step < CONTACT_STEP) return next();
  return F.step === CONTACT_STEP ? submitContact() : submitOtp();
}

export async function initForm() {
  fetchColleges().then(list => { $("colleges").innerHTML = list.map(c => `<option value="${esc(c)}"></option>`).join(""); });
  fontsReady.then(() => refreshMini());

  document.querySelectorAll(".nextbtn").forEach(b => b.addEventListener("click", next));
  $("backBtn").addEventListener("click", () => goStep(F.step - 1, true));
  $("name").addEventListener("input", e => { F.name = (e.target as HTMLInputElement).value.trim(); refreshMini(); });
  $("college").addEventListener("input", e => { F.college = (e.target as HTMLInputElement).value.trim(); refreshMini(); });
  $("age").addEventListener("input", e => { F.age = (e.target as HTMLInputElement).value.trim(); });
  $("resend").addEventListener("click", resend);
  $("contact").addEventListener("input", e => { F.contact = (e.target as HTMLInputElement).value.trim(); });
  ["name", "college", "age"].forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); next(); } }));
  document.querySelectorAll<HTMLElement>(".chips").forEach(group => {
    group.addEventListener("click", e => {
      const b = (e.target as Element).closest<HTMLElement>(".ch"); if (!b) return;
      group.querySelectorAll(".ch").forEach(c => c.classList.toggle("sel", c === b));
      const key = group.dataset.key as "year" | "spot" | "role" | "deadline" | "fest", v = b.dataset.v!;
      if (key === "year") F.year = v; else F[key] = +v;
      refreshMini(true); sfx.beep();
      if (group.hasAttribute("data-auto")) setTimeout(next, 380);
    });
  });
  $("photo").addEventListener("change", e => {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    if (!f.type.startsWith("image/")) { toast("That file isn't an image. Try a JPG or PNG."); return; }
    /* Photos never leave the device: this URL is local and the image is only ever drawn onto the canvas. */
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => { F.photo = im; $("phIc").style.backgroundImage = `url(${url})`; $("phIc").textContent = ""; $("phTxt").textContent = "Looking good. Tap to change it."; refreshMini(true); };
    im.onerror = () => toast("Couldn't read that photo. Try another one.");
    im.src = url;
  });

  $("shareStory").addEventListener("click", shareStory);
  $("saveStory").addEventListener("click", saveStory);
  $("wa").addEventListener("click", () => track("whatsapp_share"));
  $("copy").addEventListener("click", () => {
    const text = $("ref").textContent!;
    const fallback = () => { const r = document.createRange(); r.selectNodeContents($("ref")); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); toast("Link selected. Copy it from here."); };
    try { navigator.clipboard.writeText(text).then(() => { track("invite_copy"); toast("Invite link copied"); }, fallback); } catch { fallback(); }
  });
  $("form").addEventListener("submit", submit);
}
