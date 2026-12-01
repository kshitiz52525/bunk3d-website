import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "VITE_");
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
