/** Six-digit codes from an authenticator app (RFC 6238: SHA-1, 30 seconds). */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_MS = 30_000;

/** 20 random bytes as base32 (32 characters), the form authenticator apps accept. */
export const newTotpSecret = () => base32(randomBytes(20));

export function base32(buf: Buffer): string {
  let bits = "";
  for (const b of buf) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((g) => ALPHABET[parseInt(g.padEnd(5, "0"), 2)]).join("");
}

function unbase32(s: string): Buffer {
  const bits = [...s].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", unbase32(secret)).update(counter).digest();
  const at = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const totpStep = (now: Date) => Math.floor(now.getTime() / STEP_MS);

/**
 * The time step a code belongs to, or null if it is wrong. Allows a phone clock 30 seconds off either way.
 * Steps up to `lastStep` are refused, so a code that was already used can't be used again.
 */
export function checkTotp(secret: string, code: string, now: Date, lastStep = 0): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = totpStep(now);
  for (const step of [current, current - 1, current + 1]) {
    if (step > lastStep && timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}
