const env = import.meta.env;
const trim = (s: string | undefined) => (s || "").replace(/\/+$/, "");

const SUPABASE_URL = trim(env.VITE_SUPABASE_URL);

export const CONFIG = {
  SITE_URL: trim(env.VITE_SITE_URL) || "https://bunk3d.com",
  GOAL: 500,
  SUPABASE_URL,
  SUPABASE_ANON_KEY: (env.VITE_SUPABASE_ANON_KEY as string | undefined) || "",
  /** Edge Functions live at <project>/functions/v1/<name>. Empty until VITE_SUPABASE_URL is set. */
  API_BASE: SUPABASE_URL ? `${SUPABASE_URL}/functions/v1` : "",
  TURNSTILE_SITEKEY: (env.VITE_TURNSTILE_SITEKEY as string | undefined) || "",
  PLAUSIBLE_DOMAIN: (env.VITE_PLAUSIBLE_DOMAIN as string | undefined) || "",
  /** Bump when the consent wording changes. The server rejects unknown versions. */
  CONSENT_VERSION: "2026-10-v2-18plus",
  SOCIALS: [
    { name: "Instagram", handle: "@bunk3d.app", url: env.VITE_INSTAGRAM_URL || "https://www.instagram.com/bunk3d.app/" },
    { name: "YouTube", handle: "@bunk3d", url: env.VITE_YOUTUBE_URL || "https://youtube.com/@bunk3d" },
    { name: "LinkedIn", handle: "Bunk3d", url: env.VITE_LINKEDIN_URL || "https://linkedin.com/company/bunk3d" },
    { name: "X", handle: "@bunk3d", url: env.VITE_X_URL || "https://x.com/bunk3d" },
  ],
};

