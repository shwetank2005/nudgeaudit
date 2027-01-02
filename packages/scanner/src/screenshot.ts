import type { Page } from "playwright";

/**
 * Captures the viewport with the marked element outlined and numbered, then removes
 * the overlay. Returns false if the element is gone or has no size.
 */
export async function captureFinding(page: Page, mark: string | undefined, label: string, file: string): Promise<boolean> {
  try {
    if (mark) {
      const loc = page.locator(`[data-na-mark="${mark}"]`).first();
      if ((await loc.count()) === 0) return false;
      await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => undefined);
      await page.waitForTimeout(300);
      const placed = await page.evaluate(
        ({ mark, label }) => {
          const el = document.querySelector(`[data-na-mark="${mark}"]`);
          if (!el) return false;
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return false;
          const box = document.createElement("div");
          box.id = "__na_highlight";
          const pad = 6;
          Object.assign(box.style, {
            position: "fixed",
            left: `${r.left - pad}px`,
            top: `${r.top - pad}px`,
            width: `${r.width + pad * 2}px`,
            height: `${r.height + pad * 2}px`,
            border: "3px solid #B42318",
            borderRadius: "6px",
            boxShadow: "0 0 0 4px rgba(180,35,24,.18)",
            zIndex: "2147483647",
            pointerEvents: "none",
          });
          const tag = document.createElement("div");
          tag.textContent = label;
          Object.assign(tag.style, {
            position: "absolute",
            top: "-14px",
            right: "-14px",
            minWidth: "26px",
            height: "26px",
            padding: "0 6px",
            borderRadius: "13px",
            background: "#B42318",
            color: "#fff",
            font: "700 14px/26px Inter, Arial, sans-serif",
            textAlign: "center",
          });
          if (label) box.appendChild(tag);
          document.documentElement.appendChild(box);
          return true;
        },
        { mark, label },
      );
      if (!placed) return false;
    }
    await page.screenshot({ path: file, type: "jpeg", quality: 80, animations: "disabled", timeout: 15000, ...(mark ? { clip: await clipAround(page, mark) } : {}) });
    return true;
  } catch {
    return false;
  } finally {
    await page.evaluate(() => document.getElementById("__na_highlight")?.remove()).catch(() => undefined);
  }
}

const CLIP_W = 900;
const CLIP_H = 560;

/** A readable crop centred on the element, kept inside the viewport. Falls back to the full viewport. */
async function clipAround(page: Page, mark: string) {
  const vp = page.viewportSize() ?? { width: 1366, height: 900 };
  const r = await page
    .evaluate((m) => {
      const el = document.querySelector(`[data-na-mark="${m}"]`);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left, y: b.top, w: b.width, h: b.height };
    }, mark)
    .catch(() => null);
  const w = Math.min(vp.width, CLIP_W);
  const h = Math.min(vp.height, CLIP_H);
  if (!r) return { x: 0, y: 0, width: vp.width, height: vp.height };
  // Large elements such as full-screen pop-ups: show the whole viewport.
  if (r.w > w * 0.9 || r.h > h * 0.9) return { x: 0, y: 0, width: vp.width, height: vp.height };
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const x = Math.max(0, Math.min(vp.width - w, cx - w / 2));
  const y = Math.max(0, Math.min(vp.height - h, cy - h / 2));
  return { x: Math.round(x), y: Math.round(y), width: w, height: h };
}
