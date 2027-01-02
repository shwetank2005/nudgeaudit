/** Server-only settings for talking to the scanner service. */
export const SCANNER_URL = process.env.SCANNER_URL ?? "http://localhost:8787";
export const SCANNER_API_KEY = process.env.SCANNER_API_KEY ?? "";
export const SESSION_COOKIE = "na_session";
/** Readable by page scripts, holds no secret: only tells the header to say "Your account" instead of "Sign in". */
export const SIGNED_IN_COOKIE = "na_signed_in";

export function clientIp(req: Request): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
}
