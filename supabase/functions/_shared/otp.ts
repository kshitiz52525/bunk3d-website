import type { Otp } from "./signup.ts";

// Minimal shape of the supabase-js auth client we use, so this file has no npm import and runs under Node tests too.
interface AuthClient {
  auth: {
    signInWithOtp(a: Record<string, unknown>): Promise<{ error: { message: string; status?: number; code?: string } | null }>;
    verifyOtp(a: Record<string, unknown>): Promise<{ error: { message: string } | null }>;
  };
}

/** OTP via Supabase Auth (6-digit code by email or SMS). Created users are only a side effect; sign-ups live in public.signups. */
export function supabaseOtp(sb: AuthClient): Otp {
  return {
    async send(contact, type) {
      const { error } = await sb.auth.signInWithOtp(type === "email" ? { email: contact, options: { shouldCreateUser: true } } : { phone: contact, options: { shouldCreateUser: true } });
      if (!error) return { ok: true };
      console.error("otp send failed", type, error.status, error.code, error.message);
      if (error.status === 429 || /rate limit|too many|seconds/i.test(error.message)) return { ok: false, reason: "rate_limited" };
      if (type === "phone" && /provider|sms|twilio|phone/i.test(error.message)) return { ok: false, reason: "sms_unavailable" };
      return { ok: false, reason: "failed" };
    },
    async check(contact, type, code) {
      const { error } = await sb.auth.verifyOtp(type === "email" ? { email: contact, token: code, type: "email" } : { phone: contact, token: code, type: "sms" });
      return !error;
    },
  };
}
