import { CONFIG } from "./config";
import { session, store } from "./util";

type Props = Record<string, string | number | boolean>;
type Fbq = ((...a: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[][]; loaded: boolean; version: string; push: unknown };
declare global { interface Window { plausible?: ((e: string, o?: { props: Props }) => void) & { q?: unknown[] }; fbq?: Fbq; _fbq?: Fbq } }

/* ---------- UTM tags on the link this visitor arrived with, kept for the session ---------- */
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
function readUtm(): Record<string, string> {
  const q = new URLSearchParams(location.search), out: Record<string, string> = {};
  for (const k of UTM_KEYS) { const v = q.get(k); if (v) out[k] = v.slice(0, 100); }
  if (Object.keys(out).length) { session.set("b3d-utm", JSON.stringify(out)); return out; }
  try { return JSON.parse(session.get("b3d-utm") || "{}"); } catch { return {}; }
}

/* ---------- PostHog: no cookies, nothing stored on the device, only the events sent through track() ---------- */
let ph: { capture(e: string, p?: Props): unknown } | null = null;
let phQueue: [string, Props | undefined][] | null = CONFIG.POSTHOG_KEY ? [] : null;
async function initPostHog() {
  try {
    const { default: posthog } = await import("posthog-js/dist/module.slim.no-external");
    posthog.init(CONFIG.POSTHOG_KEY, {
      api_host: CONFIG.POSTHOG_HOST, persistence: "memory", person_profiles: "identified_only",
      /* Autocapture and replay would pick up form answers, names and emails. Keep them off. */
      autocapture: false, disable_session_recording: true, disable_surveys: true, capture_pageview: false, capture_pageleave: true,
      advanced_disable_flags: true,
    });
    posthog.register(readUtm());
    posthog.capture("$pageview");
    ph = posthog;
    phQueue?.forEach(([e, p]) => posthog.capture(e, p));
  } catch { /* blocked or offline: the page works without it */ }
  phQueue = null;
}

/* ---------- Meta Pixel: sets advertising cookies, so it only loads after the visitor says yes ---------- */
const META_EVENTS: Record<string, string> = { signup_success: "Lead" };
let pixelOn = false;
function initPixel() {
  pixelOn = true;
  if (window.fbq) { window.fbq("consent", "grant"); return; }
  const f = function (...a: unknown[]) { f.callMethod ? f.callMethod(...a) : f.queue.push(a); } as Fbq;
  f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
  window.fbq = window._fbq = f;
  const s = document.createElement("script"); s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.append(s);
  /* autoConfig would report button text and form fields by itself. Keep it off. */
  f("set", "autoConfig", false, CONFIG.META_PIXEL_ID);
  f("init", CONFIG.META_PIXEL_ID);
  f("track", "PageView");
}
function stopPixel() {
  pixelOn = false;
  window.fbq?.("consent", "revoke");
  const host = location.hostname.replace(/^www\./, "");
  for (const c of ["_fbp", "_fbc"]) for (const d of ["", `;domain=.${host}`]) document.cookie = `${c}=;path=/;max-age=0${d}`;
}

function initConsent() {
  const box = document.getElementById("adsConsent"), open = document.getElementById("adsChoices");
  if (!box || !CONFIG.META_PIXEL_ID) return;
  const saved = store.get<boolean>("b3d-ads");
  if (saved === true) initPixel();
  box.hidden = typeof saved === "boolean";
  open?.addEventListener("click", () => { box.hidden = false; box.scrollIntoView({ block: "center" }); box.querySelector("button")?.focus(); });
  box.addEventListener("click", e => {
    const v = (e.target as Element).closest<HTMLElement>("[data-ads]")?.dataset.ads; if (!v) return;
    store.set("b3d-ads", v === "yes"); box.hidden = true;
    if (v === "yes") { if (!pixelOn) initPixel(); } else stopPixel();
  });
}

/** Each tool is off until its VITE_ variable is set. Never pass names, contacts or colleges to track(). */
export function initAnalytics() {
  readUtm(); // remember the tags even if the visitor opens another page first
  if (CONFIG.POSTHOG_KEY) initPostHog();
  initConsent();
  if (!CONFIG.PLAUSIBLE_DOMAIN) return;
  window.plausible = window.plausible || Object.assign(function (...a: unknown[]) { (window.plausible!.q = window.plausible!.q || []).push(a); }, {});
  const s = document.createElement("script");
  s.defer = true; s.dataset.domain = CONFIG.PLAUSIBLE_DOMAIN; s.src = "https://plausible.io/js/script.js";
  document.head.append(s);
}

export function track(event: string, props?: Props) {
  try { window.plausible?.(event, props ? { props } : undefined); } catch {}
  try { ph ? ph.capture(event, props) : phQueue?.push([event, props]); } catch {}
  try { if (pixelOn && META_EVENTS[event]) window.fbq?.("track", META_EVENTS[event]); } catch {}
}
