export function corsHeaders(req: Request, allowed?: string): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const list = (allowed || "").split(",").map((s) => s.trim()).filter(Boolean);
  const allow = !list.length ? "*" : list.includes(origin) ? origin : list[0];
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization, apikey, x-client-info",
    "access-control-max-age": "86400",
    ...(list.length ? { vary: "Origin" } : {}),
  };
}

export function json(req: Request, allowed: string | undefined, status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...corsHeaders(req, allowed), ...extra } });
}

export function clientIp(req: Request): string | null {
  const ip = req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  return ip || null;
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
