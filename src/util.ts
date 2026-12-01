export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export const store = {
  get<T = any>(k: string): T | null { try { return JSON.parse(localStorage.getItem(k) as string); } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
export const session = {
  get(k: string): string | null { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { sessionStorage.setItem(k, v); } catch {} },
};

export const fmt = (n: number) => n.toLocaleString("en-IN");
export const norm = (s: string) => s.trim().toLowerCase().replace(/[’']/g, "'");
export const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** IST has no DST, so a fixed +5:30 shift gives IST calendar fields via the getUTC* getters. */
export const istNow = (now = new Date()) => new Date(now.getTime() + 19800000);

export function toast(t: string) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast"; el.setAttribute("role", "status"); el.textContent = t;
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}
