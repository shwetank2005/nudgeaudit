import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Accepts "brand.in", "www.brand.in/", "https://brand.in/products/x"; returns the site's origin URL. */
export function normalizeStoreUrl(input: string): URL {
  let s = input.trim();
  if (!s) throw new Error("Empty URL");
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = new URL(s);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http and https URLs can be scanned");
  if (u.username || u.password) throw new Error("URLs with credentials are not allowed");
  if (u.port && u.port !== "80" && u.port !== "443" && process.env.ALLOW_PRIVATE_HOSTS !== "1") throw new Error("Only standard ports can be scanned");
  if (!u.hostname.includes(".")) throw new Error("Enter a public domain, such as yourstore.in");
  u.hash = "";
  return u;
}

function isPrivateV4(ip: string): boolean {
  const p = ip.split(".").map(Number) as [number, number, number, number];
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return isPrivateV4(ip);
  const v6 = ip.toLowerCase();
  if (v6 === "::1" || v6 === "::") return true;
  if (v6.startsWith("::ffff:")) return isPrivateV4(v6.slice(7));
  return v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb");
}

const cache = new Map<string, { ok: boolean; at: number }>();

/**
 * True if every address the host resolves to is public. The scanner is reachable
 * from the internet, so this keeps it from being pointed at the server's own network.
 * Set ALLOW_PRIVATE_HOSTS=1 for local tests.
 */
export async function isPublicHost(hostname: string): Promise<boolean> {
  if (process.env.ALLOW_PRIVATE_HOSTS === "1") return true;
  const hit = cache.get(hostname);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.ok;
  let ok = false;
  try {
    if (isIP(hostname)) ok = !isPrivateAddress(hostname);
    else {
      const addrs = await lookup(hostname, { all: true });
      ok = addrs.length > 0 && addrs.every((a) => !isPrivateAddress(a.address));
    }
  } catch {
    ok = false;
  }
  cache.set(hostname, { ok, at: Date.now() });
  return ok;
}

/** Never navigate into checkout or payment: the scanner must not start an order. */
const CHECKOUT = [
  /\/checkouts?(\/|$|\?)/i,
  /\/checkout\b/i,
  /\/(cart\/)?(proceed|payment|pay)(\/|$|\?)/i,
  /\/orders?\/(new|place)/i,
];
const PAYMENT_HOSTS = /(^|\.)(gokwik\.co|fastrr\.com|pickrr\.com|shiprocket\.(in|co)|shopflo\.(co|com|in)|razorpay\.com|cashfree\.com|payu\.in|paytm\.(in|com)|phonepe\.com|juspay\.in|simpl\.in|getsimpl\.com|zecpe\.com|breeze\.in|checkout\.shopify\.com|shop\.app|pay\.shopify\.com)$/i;

/**
 * A static file or read-only API call from a payment host (a GoKwik or Shiprocket widget script,
 * its stylesheet or images). Allowed so the store's side cart renders as shoppers see it.
 * Documents, frames and anything other than GET stay blocked.
 */
export function isPaymentAsset(u: string, method: string, resourceType: string): boolean {
  try {
    const url = new URL(u);
    if (!PAYMENT_HOSTS.test(url.hostname) || CHECKOUT.some((re) => re.test(url.pathname))) return false;
    return method === "GET" && ["script", "stylesheet", "image", "font", "fetch", "xhr"].includes(resourceType);
  } catch {
    return false;
  }
}

export function isCheckoutUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return CHECKOUT.some((re) => re.test(url.pathname)) || PAYMENT_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}
