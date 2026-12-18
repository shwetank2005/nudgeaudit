/** Parses the remaining time shown by a countdown, in seconds. Returns null if it is not a countdown. */
export function parseCountdownSeconds(text: string): number | null {
  const t = text.toLowerCase();
  // Label before the number ("Days 0 Hours 9 Minutes 28 Seconds 52") only when the first
  // number in the text comes after a time label; otherwise "02 Hours 13 Mins 45 Secs 10 items"
  // would be misread.
  const labelFirst = /^\D*\b(days?|hours?|hrs?|minutes?|mins?)\s*:?\s*\d/.test(t);
  if (labelFirst) {
    let l = t.match(/(?:days?\s*:?\s*(\d{1,3})\s*)?(?:hours?|hrs?)\s*:?\s*(\d{1,2})\s*(?:minutes?|mins?)\s*:?\s*(\d{1,2})\s*(?:seconds?|secs?)\s*:?\s*(\d{1,2})/);
    if (l) return Number(l[1] ?? 0) * 86400 + Number(l[2]) * 3600 + Number(l[3]) * 60 + Number(l[4]);
    l = t.match(/(?:minutes?|mins?)\s*:?\s*(\d{1,2})\s*(?:seconds?|secs?)\s*:?\s*(\d{1,2})/);
    if (l) return Number(l[1]) * 60 + Number(l[2]);
    return null;
  }
  // 02:13:45, 2h 13m 45s, "04 Days : 01 Hrs : 25 Mins : 29 Secs"
  let m = t.match(/(?:(\d{1,3})\s*(?:d|days?)\b\s*:?\s*)?(\d{1,2})\s*(?::|h\b|hrs?\b|hours?\b)\s*:?\s*(\d{1,2})\s*(?::|m\b|mins?\b|minutes?\b)\s*:?\s*(\d{1,2})/);
  if (m) {
    const [, d, h, mi, s] = m;
    return Number(d ?? 0) * 86400 + Number(h) * 3600 + Number(mi) * 60 + Number(s);
  }
  // Digit boxes rendered as "02 Hours 13 Mins 45 Secs" without separators.
  m = t.match(/(\d{1,2})\s*(?:hours?|hrs?)\s*(\d{1,2})\s*(?:minutes?|mins?)\s*(\d{1,2})\s*(?:seconds?|secs?)/);
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  // "4m 55s", "4m : 55s", "04 min : 55 sec"
  m = t.match(/(\d{1,2})\s*(?::|m\b|mins?\b|minutes?\b)\s*:?\s*(\d{1,2})\s*(?:s\b|secs?\b|seconds?\b)/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  // Two-part "09:58" with countdown wording nearby (cart reservation timers). Clock times ("10:30 am") are excluded.
  m = t.match(/\b(\d{1,2}):([0-5]\d)\b(?!\s*(?:am|pm|:))/);
  if (m && /\b(left|remaining|reserved|expires?|ends?|ending|hurry|checkout|min|mins|minutes)\b/.test(t)) return Number(m[1]) * 60 + Number(m[2]);
  return null;
}

export type TimerVerdict = "ticking" | "static" | "unknown";

/** Compares two readings `elapsedMs` apart. A countdown that moved down by roughly the elapsed time is ticking. */
export function judgeTimer(before: string, after: string | null, elapsedMs: number): TimerVerdict {
  if (after == null) return "unknown";
  const a = parseCountdownSeconds(before);
  const b = parseCountdownSeconds(after);
  if (a != null && b != null) {
    const drop = a - b;
    const expected = elapsedMs / 1000;
    if (drop > 0 && drop <= expected + 3) return "ticking";
    if (drop === 0) return "static";
    return "unknown";
  }
  return before !== after && /\d/.test(after) ? "ticking" : "static";
}

/**
 * A fresh visitor seeing more time left than an earlier visitor (after allowing for
 * the time that passed) means the timer resets per visitor, i.e. the deadline is fake.
 */
export function timerReset(first: { seconds: number; at: number }, second: { seconds: number; at: number }): boolean {
  const expected = first.seconds - (second.at - first.at) / 1000;
  return second.seconds > expected + 10;
}
