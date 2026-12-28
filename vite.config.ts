import { defineConfig, loadEnv } from "vite";

/** Without these the page builds fine but sign-ups fail or the privacy page has no contact, so a hosted (CI) build must stop instead. */
function checkEnv(env: Record<string, string>) {
  const bad: string[] = [];
  if (!/^https:\/\/[^/]+\/?$/.test(env.VITE_SUPABASE_URL || "") || /YOUR-PROJECT/.test(env.VITE_SUPABASE_URL)) bad.push("VITE_SUPABASE_URL");
  if (!env.VITE_SUPABASE_ANON_KEY) bad.push("VITE_SUPABASE_ANON_KEY");
  if (!/^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]{2,}$/.test(env.VITE_PRIVACY_EMAIL || "")) bad.push("VITE_PRIVACY_EMAIL");
  if (bad.length) {
    const msg = `Missing or placeholder build variables: ${bad.join(", ")}. See .env.example.`;
    if (process.env.CI) throw new Error(msg);
    console.warn(`\nWARNING: ${msg} Do not deploy this build.\n`);
  }
  if (!env.VITE_TURNSTILE_SITEKEY) console.warn("\nWARNING: VITE_TURNSTILE_SITEKEY is not set: sign-ups have no bot check.\n");
}

export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, ".", "VITE_");
  if (command === "build" && !isPreview) checkEnv(env);
  const site = (env.VITE_SITE_URL || "https://bunk3d.com").replace(/\/+$/, "");
  const uses: Record<string, unknown> = { TURNSTILE: env.VITE_TURNSTILE_SITEKEY, PLAUSIBLE: env.VITE_PLAUSIBLE_DOMAIN, POSTHOG: env.VITE_POSTHOG_KEY, META_PIXEL: env.VITE_META_PIXEL_ID };
  return {
    // %VITE_SITE_URL% is used for canonical and OG tags; default it so they are never literal.
    // privacy.html only names third parties when this build actually uses them (<!--if:NAME-->, <!--ifnot:NAME-->).
    plugins: [{
      name: "html-values",
      transformIndexHtml: {
        order: "pre",
        handler: (html: string) => html
          .replace(/<!--(if|ifnot):(\w+)-->([\s\S]*?)<!--\/if-->/g, (_, op: string, k: string, body: string) => (!!uses[k] === (op === "if") ? body : ""))
          .replaceAll("%VITE_SITE_URL%", site)
          .replaceAll("%SITE_HOST%", site.replace(/^https?:\/\//, ""))
          .replaceAll("%PRIVACY_EMAIL%", env.VITE_PRIVACY_EMAIL || "[VITE_PRIVACY_EMAIL not set]"),
      },
    }],
    build: { target: "es2022", sourcemap: false, rolldownOptions: { input: ["index.html", "privacy.html"] } },
  };
});
