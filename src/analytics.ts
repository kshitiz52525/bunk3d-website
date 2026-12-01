import { CONFIG } from "./config";

type Props = Record<string, string | number | boolean>;
declare global { interface Window { plausible?: ((e: string, o?: { props: Props }) => void) & { q?: unknown[] } } }

/** Plausible (cookieless). No-op unless VITE_PLAUSIBLE_DOMAIN is set. Never pass names, contacts or colleges. */
export function initAnalytics() {
  if (!CONFIG.PLAUSIBLE_DOMAIN) return;
  window.plausible = window.plausible || Object.assign(function (...a: unknown[]) { (window.plausible!.q = window.plausible!.q || []).push(a); }, {});
  const s = document.createElement("script");
  s.defer = true; s.dataset.domain = CONFIG.PLAUSIBLE_DOMAIN; s.src = "https://plausible.io/js/script.js";
  document.head.append(s);
}

export function track(event: string, props?: Props) {
  try { window.plausible?.(event, props ? { props } : undefined); } catch {}
}
