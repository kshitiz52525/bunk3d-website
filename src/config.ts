const env = import.meta.env;
const trim = (s: string | undefined) => (s || "").replace(/\/+$/, "");

const SUPABASE_URL = trim(env.VITE_SUPABASE_URL);

const INSTAGRAM_URL: string = env.VITE_INSTAGRAM_URL || "https://www.instagram.com/bunk3d.app/";
/** "https://x.com/bunk3d" -> "@bunk3d"; LinkedIn company pages have no @. */
const handleOf = (url: string) => {
  const last = decodeURIComponent(new URL(url).pathname).split("/").filter(Boolean).pop() || "Bunk3d";
  return /linkedin\./.test(url) ? last : "@" + last.replace(/^@/, "");
};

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
  /** PostHog project key (starts phc_). Empty = off. */
  POSTHOG_KEY: (env.VITE_POSTHOG_KEY as string | undefined) || "",
  POSTHOG_HOST: trim(env.VITE_POSTHOG_HOST) || "https://eu.i.posthog.com",
  /** Meta Pixel ID (digits). Empty = off, and no consent banner. */
  META_PIXEL_ID: (env.VITE_META_PIXEL_ID as string | undefined) || "",
  INSTAGRAM_URL,
  /** Instagram is confirmed. The others only appear once their real address is set, so nobody is sent to a stranger's page. */
  SOCIALS: [
    { name: "Instagram", url: INSTAGRAM_URL },
    { name: "WhatsApp", url: env.VITE_WHATSAPP_URL },
    { name: "YouTube", url: env.VITE_YOUTUBE_URL },
    { name: "LinkedIn", url: env.VITE_LINKEDIN_URL },
    { name: "X", url: env.VITE_X_URL },
  ].filter((s): s is { name: string; url: string } => /^https:\/\//.test(s.url || ""))
    .map(s => ({ ...s, handle: s.name === "WhatsApp" ? "Bunk3d" : handleOf(s.url) })),
};

/** Every link to the site that we hand out carries UTM tags, plus the inviter's code when there is one. */
export function siteLink(source: string, medium: string, ref = "") {
  const q = new URLSearchParams({ ...(ref ? { ref } : {}), utm_source: source, utm_medium: medium, utm_campaign: "invite" });
  return `${CONFIG.SITE_URL}/?${q}`;
}
