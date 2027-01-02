import robotsParser from "robots-parser";

export const BOT_NAME = "NudgeAuditBot";

export interface RobotsPolicy {
  isAllowed(url: string): boolean;
  crawlDelayMs: number | null;
}

/** Fetches /robots.txt and answers for our bot name. A missing or broken file allows everything. */
export async function loadRobots(origin: string, userAgent: string, timeoutMs = 8000): Promise<RobotsPolicy> {
  const robotsUrl = new URL("/robots.txt", origin).toString();
  let body = "";
  try {
    const res = await fetch(robotsUrl, {
      headers: { "user-agent": userAgent },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
    });
    if (res.ok) body = (await res.text()).slice(0, 500_000);
  } catch {
    body = "";
  }
  const robots = robotsParser(robotsUrl, body);
  const delay = robots.getCrawlDelay(BOT_NAME);
  return {
    isAllowed: (url) => robots.isAllowed(url, BOT_NAME) !== false,
    crawlDelayMs: typeof delay === "number" ? Math.min(delay, 20) * 1000 : null,
  };
}
