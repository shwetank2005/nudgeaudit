// Runs inside the store's page via page.evaluate(). Plain JS on purpose: it is
// shipped to the browser as source text, so it must not depend on any helper
// a TypeScript or bundler transform might inject.
//
// Input:  { prefix: string, pageKind: string }
// Output: Signals (see signals.ts for the TypeScript shape).
//
// It only reads the page and adds `data-na-mark` attributes so the Node side
// can find elements again for screenshots. It never clicks or submits.
(function collectSignals(opts) {
  "use strict";
  var prefix = opts.prefix;
  var seq = 0;
  var vw = window.innerWidth;
  var vh = window.innerHeight;

  // Open shadow roots (GoKwik's side cart lives in one). The scan forces shadow roots open.
  var shadowRoots = [];
  (function collect(root, depth) {
    if (depth > 5) return;
    var all = root.querySelectorAll("*");
    for (var i = 0; i < all.length && i < 20000; i++) {
      if (all[i].shadowRoot) {
        shadowRoots.push(all[i].shadowRoot);
        collect(all[i].shadowRoot, depth + 1);
      }
    }
  })(document, 0);
  function deepQueryAll(sel) {
    var res = Array.prototype.slice.call(document.querySelectorAll(sel));
    for (var i = 0; i < shadowRoots.length; i++) res = res.concat(Array.prototype.slice.call(shadowRoots[i].querySelectorAll(sel)));
    return res;
  }
  function deepQuery(sel) {
    var r = document.querySelector(sel);
    if (r) return r;
    for (var i = 0; i < shadowRoots.length; i++) {
      r = shadowRoots[i].querySelector(sel);
      if (r) return r;
    }
    return null;
  }

  function mark(el) {
    var existing = el.getAttribute("data-na-mark");
    if (existing) return existing;
    var id = prefix + "-" + seq++;
    el.setAttribute("data-na-mark", id);
    return id;
  }

  // Values can be non-strings on some pages (for example SVG className is an SVGAnimatedString).
  function norm(s) {
    if (s && typeof s === "object" && typeof s.baseVal === "string") s = s.baseVal;
    return (s == null ? "" : String(s)).replace(/\s+/g, " ").trim();
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) < 0.1) return false;
    // Walk up for opacity/visibility tricks.
    var p = el.parentElement;
    var depth = 0;
    while (p && depth < 12) {
      var ps = getComputedStyle(p);
      if (ps.display === "none" || ps.visibility === "hidden" || parseFloat(ps.opacity) < 0.1) return false;
      p = p.parentElement;
      depth++;
    }
    return true;
  }

  // ---- Text blocks -------------------------------------------------------
  // Group visible text by the nearest element whose text is short enough to
  // be one "message", so a match points at a small, screenshot-able element.
  var blocks = [];
  var seen = new Set();
  var textRoots = [document.body].concat(shadowRoots);
  var node;
  var count = 0;
  for (var tr = 0; tr < textRoots.length; tr++) {
  var walker = document.createTreeWalker(textRoots[tr], NodeFilter.SHOW_TEXT);
  while ((node = walker.nextNode()) && count < 20000) {
    count++;
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    var el = node.parentElement;
    if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG)$/i.test(el.tagName)) continue;
    // Climb to a block of at most ~160 chars.
    var target = el;
    for (var i = 0; i < 4; i++) {
      var parent = target.parentElement;
      if (!parent || parent === document.body) break;
      var pt = norm(parent.innerText);
      if (pt.length > 160) break;
      target = parent;
    }
    if (seen.has(target)) continue;
    seen.add(target);
    var text = norm(target.innerText);
    if (!text || text.length > 400) continue;
    if (!isVisible(target)) continue;
    blocks.push({ el: target, text: text });
  }
  }

  var out = {
    url: location.href,
    title: document.title,
    platform: detectPlatform(),
    urgency: [],
    timers: [],
    scarcity: [],
    confirmShaming: [],
    preChecked: [],
    trickQuestions: [],
    modals: [],
    struckPrices: [],
    fees: [],
    sponsored: [],
    malware: [],
    grievance: { found: false, text: null, href: null },
    countryOfOrigin: { found: false, text: null },
    links: [],
    siblingLinks: [],
    bodyTextSample: norm(document.body.innerText).slice(0, 30000),
  };

  function detectPlatform() {
    if (window.Shopify || document.querySelector('link[href*="cdn.shopify.com"], script[src*="cdn.shopify.com"]')) return "shopify";
    if (document.querySelector('link[href*="wp-content/plugins/woocommerce"], body.woocommerce, body.woocommerce-page')) return "woocommerce";
    var gen = document.querySelector('meta[name="generator"]');
    if (gen && /woocommerce/i.test(gen.content)) return "woocommerce";
    return "unknown";
  }

  // Skip an element that sits inside, or wraps, one already in the list, so one
  // timer or counter built from nested elements is reported once.
  function overlaps(list, el) {
    for (var i = 0; i < list.length; i++) {
      var other = deepQuery('[data-na-mark="' + list[i].mark + '"]');
      if (other && (other === el || other.contains(el) || el.contains(other))) return true;
    }
    return false;
  }

  function push(list, el, text, extra) {
    var item = { mark: mark(el), text: text.slice(0, 220) };
    if (extra) for (var k in extra) item[k] = extra[k];
    list.push(item);
  }

  // ---- Urgency, scarcity, timers, fees, malware --------------------------
  var RE_VIEWERS = /\b\d[\d,]*\+?\s+(people|persons|customers|shoppers|others|users|visitors)\s+(are\s+)?(currently\s+|also\s+|now\s+)?(viewing|looking at|watching|checking out|browsing|have this in their (cart|bag))/i;
  var RE_VIEWERS_2 = /\b(viewing|watching|looking at)\s+(this|it)?\s*(product|item)?\s*(right\s+)?now\s*:?\s*\d+|\b\d+\s+(people|others|visitors)\b[^.]{0,20}\bright now\b/i;
  var RE_RECENT_SALES = /\b\d[\d,]*\+?\s+(people\s+|customers\s+)?(have\s+)?(bought|purchased|sold|ordered)\b[^.]{0,30}\b(in|within)\s+(the\s+)?(last|past)\s+\d+\s*(hours?|hrs?|minutes?|mins?|days?)/i;
  var RE_SOLD_RECENT = /\b(sold|bought|purchased)\s+\d[\d,]*\+?\s+(times\s+)?(in|within)\s+(the\s+)?(last|past)\s+\d+\s*(hours?|hrs?|minutes?|mins?)/i;
  var RE_HURRY = /\b(hurry(\s+up)?|selling fast|selling out fast|going fast|almost gone|almost sold out|limited time (only|offer)|don'?t miss out|last chance|offer ends (soon|tonight|today))\b/i;
  var RE_ENDS_IN = /\b(ends|expires|ending|closes|sale ends|offer ends|deal ends)\s+in\b/i;
  var RE_CLOCK = /\b(\d{1,2})\s*(?::|h\b|hrs?\b|hours?\b)\s*(\d{1,2})\s*(?::|m\b|mins?\b|minutes?\b)\s*(\d{1,2})\s*(s|secs?|seconds?)?\b/i;
  // Cart-reservation style timers: "20:00 min left to checkout", "Cart reserved for 09:58".
  var RE_MMSS_LEFT = /(\b\d{1,2}:[0-5]\d\b(?!\s*(am|pm|:))[^.]{0,30}\b(left|remaining|reserved|to checkout|expires?)\b)|(\b(left|remaining|reserved for|expires in|ends in)\b[^.]{0,20}\b\d{1,2}:[0-5]\d\b(?!\s*(am|pm|:)))/i;
  var RE_MS_LEFT = /(\b\d{1,2}\s*m(in)?s?\s*:?\s*\d{1,2}\s*s(ec)?s?\b[^.]{0,30}\b(left|remaining|reserved|expires?)\b)|(\b(left|remaining|reserved for|expires in|ends in)\b[^.]{0,20}\b\d{1,2}\s*m(in)?s?\s*:?\s*\d{1,2}\s*s(ec)?s?\b)/i;
  var RE_DAYS = /\b\d{1,2}\s*(d|days?)\b\s*:?\s*\d{1,2}\s*(h|hrs?|hours?)\b/i;
  var RE_SCARCITY = /\b(only\s+\d+\s+(left|remaining|in stock|pieces?\s+left|units?\s+left|items?\s+left)|(very\s+)?few\s+(items?|pieces|units)?\s*left|low\s+(in\s+)?stock|limited\s+stock|last\s+\d+\s+(pieces|units|items)|almost\s+sold\s+out)\b/i;
  var RE_FEE = /\b(platform|convenience|handling|packaging|processing|service|payment|gateway|cod|cash on delivery|small cart|surge|order processing)\s+(fee|fees|charge|charges)\b/i;
  var RE_MALWARE = /\b(your (device|phone|computer|system) (is|has been|may be) (infected|at risk|compromised)|virus(es)? (detected|found))\b/i;

  for (var b = 0; b < blocks.length; b++) {
    var blk = blocks[b];
    var t = blk.text;
    if (RE_VIEWERS.test(t) || RE_VIEWERS_2.test(t) || RE_RECENT_SALES.test(t) || RE_SOLD_RECENT.test(t)) {
      if (!overlaps(out.urgency, blk.el)) push(out.urgency, blk.el, t, { kind: "social_proof_counter" });
    } else if (RE_HURRY.test(t) && !overlaps(out.urgency, blk.el)) push(out.urgency, blk.el, t, { kind: "hurry_copy" });
    if ((RE_CLOCK.test(t) || RE_DAYS.test(t) || RE_MMSS_LEFT.test(t) || RE_MS_LEFT.test(t) || (RE_ENDS_IN.test(t) && /\d/.test(t))) && !overlaps(out.timers, blk.el)) push(out.timers, blk.el, t);
    // "Limited Stock" as a menu or footer link names a collection; it is not a stock claim.
    if (RE_SCARCITY.test(t) && !overlaps(out.scarcity, blk.el) && !blk.el.closest("nav, footer, header, [role='navigation'], [role='menu']") && !(blk.el.closest("a") && !/\d/.test(t)))
      push(out.scarcity, blk.el, t);
    if (RE_FEE.test(t) && t.length < 200) push(out.fees, blk.el, t);
    if (RE_MALWARE.test(t)) push(out.malware, blk.el, t);
  }

  // Timers built from separate digit boxes rarely match as text; catch them by class/id.
  var timerEls = deepQueryAll('[class*="countdown" i], [id*="countdown" i], [class*="timer" i]:not(body):not(html), [data-countdown]');
  for (var te = 0; te < timerEls.length && te < 10; te++) {
    var tel = timerEls[te];
    var ttxt = norm(tel.innerText);
    if (!ttxt || ttxt.length > 160 || !/\d/.test(ttxt) || !isVisible(tel)) continue;
    if (overlaps(out.timers, tel)) continue;
    push(out.timers, tel, ttxt);
  }

  // ---- Buttons and links: confirm shaming --------------------------------
  var RE_SHAME = [
    /^no,?\s*(thanks|thank you),?\s*i\b/i,
    /\bi\s*(don'?t|do not)\s+(want|like|need|care)\b/i,
    /\bi('?d| would)?\s*(rather|prefer|like to)\s*(pay|paying)\s*(full|more)/i,
    /\bi('?ll| will)\s+pay\s+(full|more)/i,
    /\b(no|nah),?\s*i\s+(hate|don'?t like)\s+(saving|discounts|deals|money)/i,
    /\bnot interested in (saving|discounts|deals|free)/i,
    /\bi('?m| am)\s+(ok|okay|fine)\s+(with\s+)?(paying|missing out)/i,
    /\b(no|nope),?\s*i\s+(like|love|enjoy)\s+paying/i,
  ];
  var clickables = document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]');
  for (var c = 0; c < clickables.length && c < 3000; c++) {
    var ce = clickables[c];
    var ct = norm(ce.innerText || ce.value || ce.getAttribute("aria-label"));
    if (!ct || ct.length > 120) continue;
    // FAQ questions ("Can I return it if I don't like it?") are not decline buttons.
    if (/\?\s*$/.test(ct) || /^(can|how|what|why|do|does|is|are|will|where|when|which|who|should|could)\b/i.test(ct)) continue;
    for (var r = 0; r < RE_SHAME.length; r++) {
      if (RE_SHAME[r].test(ct)) {
        if (isVisible(ce)) push(out.confirmShaming, ce, ct);
        break;
      }
    }
  }

  // ---- Checkboxes and radios ---------------------------------------------
  function labelFor(input) {
    var txt = "";
    var root = input.getRootNode && input.getRootNode().querySelector ? input.getRootNode() : document;
    if (input.id) {
      var l = root.querySelector('label[for="' + CSS.escape(input.id) + '"]');
      if (l) txt = l.innerText;
    }
    if (!txt) {
      var cl = input.closest("label");
      if (cl) txt = cl.innerText;
    }
    if (!txt) txt = input.getAttribute("aria-label") || "";
    if (!txt && input.parentElement) txt = input.parentElement.innerText;
    return norm(txt).slice(0, 220);
  }
  function visibleProxy(input) {
    // Custom-styled boxes hide the real input; use its label or parent for screenshots.
    if (isVisible(input)) return input;
    var rt = input.getRootNode && input.getRootNode().querySelector ? input.getRootNode() : document;
    var l = input.id && rt.querySelector('label[for="' + CSS.escape(input.id) + '"]');
    if (l && isVisible(l)) return l;
    var cl = input.closest("label");
    if (cl && isVisible(cl)) return cl;
    if (input.parentElement && isVisible(input.parentElement)) return input.parentElement;
    return null;
  }

  var inputs = deepQueryAll('input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="switch"]');
  for (var n = 0; n < inputs.length && n < 500; n++) {
    var inp = inputs[n];
    var isRole = !(inp instanceof HTMLInputElement);
    var checked = isRole ? inp.getAttribute("aria-checked") === "true" : inp.checked;
    var label = labelFor(inp);
    var proxy = visibleProxy(inp);
    if (!proxy) continue;
    var type = isRole ? "checkbox" : inp.type;
    var negations = (label.match(/\b(not|don'?t|do not|no|never|uncheck|untick|opt out|unsubscribe)\b/gi) || []).length;
    if (type === "checkbox" && negations >= 2) push(out.trickQuestions, proxy, label);
    if (!checked || !label) continue;
    // Collection filters ("Men (468)") are ticked because the page is already filtered.
    if (opts.pageKind === "collection" && (/\(\d+\)\s*$/.test(label) || inp.closest('[class*="filter" i], [id*="filter" i], form[action*="collections" i]'))) continue;
    push(out.preChecked, proxy, label, { inputType: type });
  }

  // ---- Modals and pop-ups ------------------------------------------------
  var RE_CLOSE = /^(×|✕|✖|x|close|close dialog|close popup|close modal|dismiss|no thanks|no,? thanks|not now|maybe later|later|skip|skip for now|cancel|go back|back|continue (in|on|with) (the )?(web|browser|website|site)|stay (on|in) (the )?(web|browser|website|site)|continue shopping|continue browsing|i'?ll pass|not interested)$/i;
  // Buttons that commit the visitor (share details, sign up, install). These are not a way out.
  var RE_COMMIT = /\b(submit|sign ?up|subscribe|register|log ?in|login|sign ?in|get (my |the )?(code|coupon|offer|discount|otp)|send otp|verify|claim|unlock|spin|download|install|open (the )?app|get (the )?app|join|apply|redeem)\b/i;
  // A consent banner is dismissed by answering it, so these count as a way out there.
  var RE_CONSENT = /\b(cookies?|consent|dpdp|gdpr)\b/i;
  var RE_CONSENT_ANSWER = /^(decline|decline all|reject|reject all|reject non-?essential|reject optional|deny|accept|accept all|accept non-?essential|allow|allow all|allow selection|agree|i agree|got it|ok|okay|i understand|continue|necessary only|only necessary|essential only|customi[sz]e|manage (preferences|settings|cookies)|preferences|settings)$/i;
  function hasInteractiveChild(root) {
    var kids = root.querySelectorAll('button, a[href], [role="button"], input, select, textarea');
    for (var i = 0; i < kids.length; i++) {
      var pe = getComputedStyle(kids[i]).pointerEvents;
      if (pe !== "none" && isVisible(kids[i])) return true;
    }
    return false;
  }
  var candidates = document.querySelectorAll('body *');
  var modalEls = [];
  for (var m = 0; m < candidates.length && m < 15000; m++) {
    var me = candidates[m];
    var role = me.getAttribute("role");
    var ariaModal = me.getAttribute("aria-modal") === "true";
    var ms = getComputedStyle(me);
    if (!(ms.position === "fixed" || role === "dialog" || role === "alertdialog" || ariaModal)) continue;
    if (!isVisible(me)) continue;
    // Closed drawers (cart, menu) often stay in the DOM full-size but inert or
    // aria-hidden, with pointer-events off. They are not on screen for the buyer.
    if (me.closest('[inert], [aria-hidden="true"]')) continue;
    if (ms.pointerEvents === "none" && !hasInteractiveChild(me)) continue;
    var mr = me.getBoundingClientRect();
    var area = (Math.min(mr.right, vw) - Math.max(mr.left, 0)) * (Math.min(mr.bottom, vh) - Math.max(mr.top, 0));
    if (area < vw * vh * 0.2) continue; // headers, chat bubbles, sticky bars
    // Site navigation, headers and footers (including open mega-menus) are not pop-ups.
    if (me.matches('header, nav, footer, [role="navigation"], [role="banner"], [role="contentinfo"], [role="menu"], [role="menubar"]')) continue;
    if (me.closest('header, nav, footer, [role="navigation"], [role="banner"], [role="contentinfo"]')) continue;
    var navLinks = me.querySelectorAll('a[href]');
    if (navLinks.length >= 8 && !me.querySelector('input[type="email"], input[type="tel"], form')) {
      var linkChars = 0;
      for (var nl = 0; nl < navLinks.length; nl++) linkChars += norm(navLinks[nl].innerText).length;
      if (linkChars / Math.max(1, norm(me.innerText).length) > 0.6) continue; // mostly links: a menu
    }
    var mtext = norm(me.innerText);
    if (mtext.length < 8) continue; // empty overlays/backdrops
    // Skip elements nested inside an already-found modal.
    if (modalEls.some(function (x) { return x.contains(me); })) continue;
    modalEls.push(me);
  }
  for (var k = 0; k < modalEls.length && k < 5; k++) {
    var md = modalEls[k];
    var closeEl = null;
    var closeSize = null;
    var isConsent = RE_CONSENT.test(norm(md.innerText));
    var consentFallback = null; // an "accept"-type answer, used only if nothing better turns up
    var ctrls = md.querySelectorAll('button, a, [role="button"], [aria-label], [class*="close" i]');
    for (var q = 0; q < ctrls.length; q++) {
      var ctl = ctrls[q];
      var lab = norm(ctl.getAttribute("aria-label") || ctl.getAttribute("title") || ctl.innerText || "");
      var cls = (typeof ctl.className === "string" ? ctl.className : "") + " " + (ctl.id || "");
      var isClose = RE_CLOSE.test(lab) || /close|dismiss/i.test(cls) || /close|dismiss/i.test(lab);
      var isAnswer = isConsent && RE_CONSENT_ANSWER.test(lab);
      if (!isClose && !isAnswer) continue;
      if (!isVisible(ctl)) continue;
      // Prefer a real close or a decline, so dismissing a consent banner never opts in.
      if (isClose || /^(decline|reject|deny|necessary|only|essential)/i.test(lab)) {
        closeEl = ctl;
        break;
      }
      if (!consentFallback) consentFallback = ctl;
    }
    if (!closeEl) closeEl = consentFallback;
    // Any other visible control that does not commit the visitor is still a way out,
    // for example a Men / Women chooser or a language picker.
    var otherExit = null;
    if (!closeEl) {
      var opts2 = md.querySelectorAll('button, a[href], [role="button"], input[type="button"]');
      for (var o = 0; o < opts2.length; o++) {
        var ol = norm(opts2[o].getAttribute("aria-label") || opts2[o].innerText || opts2[o].value || "");
        if (!ol || RE_COMMIT.test(ol) || !isVisible(opts2[o])) continue;
        otherExit = opts2[o];
        break;
      }
    }
    // Does it actually sit over the middle of the screen? Bars and toasts at an edge do not block browsing.
    var hit = document.elementFromPoint(vw / 2, vh / 2);
    var blocksCenter = !!(hit && (md === hit || md.contains(hit)));
    if (closeEl) {
      var cr = closeEl.getBoundingClientRect();
      closeSize = { w: Math.round(cr.width), h: Math.round(cr.height) };
    }
    var hasCommit = false;
    var cbtns = md.querySelectorAll('button, a[href], [role="button"], input[type="submit"], input[type="button"]');
    for (var cb = 0; cb < cbtns.length; cb++) {
      if (RE_COMMIT.test(norm(cbtns[cb].getAttribute("aria-label") || cbtns[cb].innerText || cbtns[cb].value || "")) && isVisible(cbtns[cb])) {
        hasCommit = true;
        break;
      }
    }
    var hasPhoneOrEmail = !!md.querySelector('input[type="tel"], input[type="email"], input[name*="phone" i], input[name*="mobile" i], input[name*="email" i]');
    out.modals.push({
      mark: mark(md),
      text: norm(md.innerText).slice(0, 300),
      closeMark: closeEl ? mark(closeEl) : null,
      closeSize: closeSize,
      otherExitMark: otherExit ? mark(otherExit) : null,
      hasCommit: hasCommit,
      blocksCenter: blocksCenter,
      asksContact: hasPhoneOrEmail,
    });
  }

  // ---- Struck-through prices ---------------------------------------------
  var RE_MONEY = /(₹|rs\.?|inr|\$)\s?\d|\d[\d,]*(\.\d{1,2})?\s?(₹|rs)/i;
  var struckEls = document.querySelectorAll('s, del, strike, [class*="compare" i], [class*="was-price" i], [class*="old-price" i], [class*="regular-price" i], [class*="price--strike" i], [class*="strike" i]');
  for (var s = 0; s < struckEls.length && out.struckPrices.length < 6; s++) {
    var se = struckEls[s];
    var stx = norm(se.innerText);
    if (!stx || stx.length > 40 || !RE_MONEY.test(stx) || !isVisible(se)) continue;
    var deco = getComputedStyle(se).textDecorationLine || "";
    var tag = se.tagName;
    if (!(tag === "S" || tag === "DEL" || tag === "STRIKE" || deco.indexOf("line-through") >= 0)) continue;
    push(out.struckPrices, se, stx);
  }

  // ---- Sponsored labels --------------------------------------------------
  for (var a = 0; a < blocks.length; a++) {
    if (/^(sponsored|promoted|ad|advertisement)$/i.test(blocks[a].text)) {
      var fs = parseFloat(getComputedStyle(blocks[a].el).fontSize);
      push(out.sponsored, blocks[a].el, blocks[a].text, { fontSize: fs });
    }
  }

  // ---- Grievance officer and country of origin ---------------------------
  var bodyText = document.body.innerText || "";
  // Disclosures often sit in collapsed accordions or tabs (display:none), which innerText skips.
  // Read all text nodes outside scripts and styles for those checks only.
  var fullText = (function () {
    var parts = [];
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var nd;
    var total = 0;
    while ((nd = w.nextNode()) && total < 400000) {
      var pe = nd.parentElement;
      if (!pe || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i.test(pe.tagName)) continue;
      var v = nd.nodeValue;
      if (!v || !v.trim()) continue;
      parts.push(v.trim());
      total += v.length;
    }
    return parts.join("\n");
  })();
  var gm = fullText.match(/[^\n]{0,60}grievance[^\n]{0,80}/i);
  var gLink = document.querySelector('a[href*="grievance" i]');
  if (gm || gLink) {
    out.grievance = {
      found: true,
      text: gm ? norm(gm[0]) : norm(gLink.innerText),
      href: gLink ? gLink.href : null,
    };
  }
  var com = fullText.match(/[^\n]{0,20}(country\s+of\s+(origin|manufacture)|made\s+in\s+[a-z]+|product\s+of\s+[a-z]+|manufactured\s+in\s+[a-z]+|origin\s*:)[^\n]{0,40}/i);
  if (com) out.countryOfOrigin = { found: true, text: norm(com[0]) };

  // ---- Same-site links, for discovering collection/product/cart pages -----
  var anchors = document.querySelectorAll("a[href]");
  var linkSet = new Set();
  for (var x = 0; x < anchors.length && linkSet.size < 400; x++) {
    var href = anchors[x].href;
    if (typeof href !== "string") {
      // SVG <a> elements expose href as an SVGAnimatedString.
      try {
        href = new URL(anchors[x].getAttribute("href") || "", location.href).href;
      } catch (e) {
        continue;
      }
    }
    if (!href || href.indexOf(location.origin) !== 0) continue;
    linkSet.add(href.split("#")[0]);
  }
  out.links = Array.from(linkSet);

  // ---- Forced action in page text (prices or buying gated behind sign-up or an app) ----
  // Keep in step with FORCED_TEXT in analyze.ts.
  var RE_FORCED_TEXT = /\b((log ?in|login|sign ?in|sign ?up|register)\s+to\s+(see|view|unlock)\s+(the\s+)?(price|prices)|(buy|order|purchase|shop|ordering|checkout)\s+(is\s+)?(only|exclusively)\s+(available\s+)?on\s+(our|the)\s+app|download\s+(the|our)\s+app\s+to\s+(buy|order|purchase|continue))\b/i;
  out.forcedText = [];
  for (var ft = 0; ft < blocks.length && out.forcedText.length < 2; ft++) {
    if (RE_FORCED_TEXT.test(blocks[ft].text)) push(out.forcedText, blocks[ft].el, blocks[ft].text);
  }

  // ---- Notification permission requested without a click (counted by an init script) ----
  out.notificationRequests = window.__naNotificationRequests || 0;

  // ---- Rule 4(2) entity details: legal name, address, customer care ----
  out.entity = {
    // Keep in step with entityFromText() in analyze.ts. "Limited" alone must follow a capitalised
    // name and end the phrase, so "Limited stock" or "Limited Edition" do not count.
    legalName:
      /(private\s+limited|pvt\.?\s*ltd|\bllp\b)/i.test(fullText) ||
      /\b[A-Z][\w&'-]+\s+(Limited|Ltd\.?|LIMITED|LTD\.?)(?=\s*($|[\n,.;)|©]|\s+(CIN|GST|All rights|\d)))/m.test(fullText),
    address:
      /\b[1-9]\d{2}\s?\d{3}\b/.test(fullText) &&
      /\b(india|road|rd\.?|street|st\.|nagar|sector|floor|plot|marg|lane|colony|layout|vihar|phase|enclave|block|tower|building|bldg|complex|estate|park|bazaar?|chowk|cross|main|ward|district|taluk|mumbai|delhi|bengaluru|bangalore|gurugram|gurgaon|noida|pune|hyderabad|chennai|kolkata|jaipur|ahmedabad|surat|lucknow|indore|kochi|chandigarh|karnataka|maharashtra|haryana|gujarat|tamil nadu|telangana|kerala|uttar pradesh|west bengal|rajasthan|punjab|madhya pradesh|odisha|bihar|assam|goa)\b/i.test(fullText),
    contact: /(\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b|\b1800[\s-]?\d{3}[\s-]?\d{4}\b|[\w.+-]+@[\w-]+\.[\w.]+/.test(fullText),
  };

  // Links to a sibling subdomain (brand.in -> shop.brand.in). Some brands keep a
  // landing page on the bare domain and the actual store on a subdomain.
  var baseHost = location.hostname.replace(/^www\./, "");
  var sib = new Set();
  for (var y = 0; y < anchors.length && sib.size < 20; y++) {
    try {
      var su = new URL(anchors[y].href);
      if (su.hostname !== location.hostname && su.hostname.slice(-(baseHost.length + 1)) === "." + baseHost && /^https?:$/.test(su.protocol)) sib.add(su.origin + "/");
    } catch (e) {
      /* ignore malformed hrefs */
    }
  }
  out.siblingLinks = Array.from(sib);

  return out;
})
