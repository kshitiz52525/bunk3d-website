import { defineConfig, loadEnv } from "vite";

/** Without these the page builds fine but every sign-up fails, so a hosted (CI) build must stop instead. */
function checkEnv(env: Record<string, string>) {
  const bad: string[] = [];
  if (!/^https:\/\/[^/]+\/?$/.test(env.VITE_SUPABASE_URL || "") || /YOUR-PROJECT/.test(env.VITE_SUPABASE_URL)) bad.push("VITE_SUPABASE_URL");
  if (!env.VITE_SUPABASE_ANON_KEY) bad.push("VITE_SUPABASE_ANON_KEY");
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
  const site = (env.VITE_SITE_URL || "https://bunk3d.in").replace(/\/+$/, "");
  return {
    // index.html uses %VITE_SITE_URL% for canonical and OG tags; default it so they are never literal.
    plugins: [{
      name: "site-url-default",
      transformIndexHtml: { order: "pre", handler: (html: string) => html.replaceAll("%VITE_SITE_URL%", site) },
    }],
    build: { target: "es2022", sourcemap: false },
  };
});
