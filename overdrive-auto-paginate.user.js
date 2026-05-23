// ==UserScript==
// @name         OverDrive web reader auto paginate + pull text
// @description  Auto edge-tap paginate + copy visible text for OverDrive web reader in Safari
// @version      1.1.0
// @author       qbikmuzik615
// @match        https://*.read.overdrive.com/*
// @run-at       document-idle
// @grant        none
// @homepage     https://github.com/qbikmuzik615/safari-userscripts
// @downloadURL  https://raw.githubusercontent.com/qbikmuzik615/safari-userscripts/main/overdrive-auto-paginate.user.js
// @updateURL    https://raw.githubusercontent.com/qbikmuzik615/safari-userscripts/main/overdrive-auto-paginate.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ── CONFIG ──────────────────────────────────────────────────────────────────
  const DIRECTION  = 'right'; // 'right' = next page, 'left' = previous
  const DELAY_MS   = 2000;    // ms to wait after page turn before capturing + tapping
  const MAX_PAGES  = 500;     // safety stop
  const COOKIE_KEY = 'od_pg'; // cookie name for persistent page count
  // ────────────────────────────────────────────────────────────────────────────

  // ── Persistent counter via cookie (survives SPA navigation) ─────────────────
  function getCount() {
    const match = document.cookie.match(new RegExp('(?:^|; )' + COOKIE_KEY + '=([^;]*)'));
    return match ? Number(decodeURIComponent(match[1])) : 0;
  }

  function setCount(n) {
    // expires in 1 day
    const exp = new Date(Date.now() + 86400000).toUTCString();
    document.cookie = COOKIE_KEY + '=' + encodeURIComponent(n) + '; expires=' + exp + '; path=/; SameSite=Lax';
  }

  function resetCount() {
    document.cookie = COOKIE_KEY + '=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  }

  // ── Get text: try iframe first, fall back to outer doc ───────────────────────
  function getPageText() {
    // OverDrive renders book content inside an iframe
    const frames = Array.from(document.querySelectorAll('iframe'));
    for (const f of frames) {
      try {
        const doc = f.contentDocument || f.contentWindow.document;
        if (doc && doc.body && doc.body.innerText.trim().length > 20) {
          return doc.body.innerText;
        }
      } catch (e) {
        // cross-origin iframe — skip
      }
    }
    // fallback: visible text in outer document
    const el =
      document.querySelector('main, [class*="reader"], [class*="book"], #content') ||
      document.body;
    return el ? el.innerText : '';
  }

  // ── Copy to clipboard ────────────────────────────────────────────────────────
  async function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    }
    // Always console-log as backup regardless of clipboard success
  }

  // ── Simulate edge tap ────────────────────────────────────────────────────────
  function simulateEdgeTap(direction) {
    const w  = window.innerWidth;
    const h  = window.innerHeight;
    const x  = direction === 'right' ? w - 10 : 10;
    const y  = h / 2;

    // Target element at tap point — check iframe first
    let targetEl = null;
    let targetDoc = document;

    const frames = Array.from(document.querySelectorAll('iframe'));
    for (const f of frames) {
      try {
        const doc = f.contentDocument || f.contentWindow.document;
        if (doc) {
          const rect = f.getBoundingClientRect();
          // Convert outer coords to iframe-relative coords
          const ix = x - rect.left;
          const iy = y - rect.top;
          const el = doc.elementFromPoint(ix, iy);
          if (el) {
            targetEl  = el;
            targetDoc = doc;
            break;
          }
        }
      } catch (e) { /* cross-origin */ }
    }

    // Fallback to outer document
    if (!targetEl) {
      targetEl = document.elementFromPoint(x, y);
    }

    if (!targetEl) {
      console.warn('[OD-Paginate] No element at tap point; stopping.');
      return false;
    }

    const evOpts = { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window };

    try {
      const touchObj = new Touch({
        identifier: Date.now(),
        target: targetEl,
        clientX: x,
        clientY: y,
        radiusX: 2,
        radiusY: 2,
        rotationAngle: 0,
        force: 1
      });
      const startEv = new TouchEvent('touchstart', {
        bubbles: true, cancelable: true, view: window,
        touches: [touchObj], targetTouches: [touchObj], changedTouches: [touchObj]
      });
      const endEv = new TouchEvent('touchend', {
        bubbles: true, cancelable: true, view: window,
        touches: [], targetTouches: [], changedTouches: [touchObj]
      });
      targetEl.dispatchEvent(startEv);
      targetEl.dispatchEvent(endEv);
    } catch (e) {
      // TouchEvent constructor not available — fall back to click
      targetEl.dispatchEvent(new MouseEvent('mousedown', evOpts));
      targetEl.dispatchEvent(new MouseEvent('mouseup',   evOpts));
      targetEl.dispatchEvent(new MouseEvent('click',     evOpts));
    }

    return true;
  }

  // ── Main page processor ──────────────────────────────────────────────────────
  let processing = false;

  async function processPage() {
    if (processing) return;
    processing = true;

    const count = getCount() + 1;
    setCount(count);

    if (count > MAX_PAGES) {
      console.warn('[OD-Paginate] Max page limit reached; stopping.');
      processing = false;
      return;
    }

    // Wait a moment for OverDrive SPA to finish rendering the page content
    await new Promise(r => setTimeout(r, 600));

    const text = getPageText().trim();

    if (text) {
      try { await copy(text); } catch { /* clipboard failure is non-fatal */ }
      console.log(`=== OVERDRIVE PAGE ${count} START ===\n${text}\n=== OVERDRIVE PAGE ${count} END ===`);
    } else {
      console.warn(`[OD-Paginate] Page ${count}: no text found.`);
    }

    // Advance to next page after delay
    setTimeout(() => {
      if (!simulateEdgeTap(DIRECTION)) {
        console.warn('[OD-Paginate] Could not paginate; stopping.');
      }
      processing = false;
    }, DELAY_MS);
  }

  // ── Watch for OverDrive SPA page changes via MutationObserver ────────────────
  function watchForPageChanges() {
    let lastText = '';

    const observer = new MutationObserver(() => {
      const currentText = getPageText().trim().slice(0, 200);
      if (currentText && currentText !== lastText) {
        lastText = currentText;
        processPage();
      }
    });

    // Observe the whole document for subtree changes (OverDrive updates iframe content)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    // Also watch inside each iframe if same-origin
    document.querySelectorAll('iframe').forEach(f => {
      try {
        const doc = f.contentDocument || f.contentWindow.document;
        if (doc && doc.body) {
          observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
        }
      } catch (e) { /* cross-origin */ }
    });
  }

  // ── Entry point ──────────────────────────────────────────────────────────────
  const currentCount = getCount();

  if (currentCount === 0) {
    // First run — ask once
    if (!confirm('Start OverDrive auto paginate + text capture?\n\nText will be copied to clipboard and logged to console.')) {
      return;
    }
    processPage();
    watchForPageChanges();
  } else {
    // Resuming in same session — continue automatically
    console.log(`[OD-Paginate] Resuming from page ${currentCount}`);
    processPage();
    watchForPageChanges();
  }

  // Expose a stop function to the console for manual override
  window.__odPaginateStop = () => {
    resetCount();
    console.log('[OD-Paginate] Stopped and counter reset.');
  };

  console.log('[OD-Paginate] Running. Call window.__odPaginateStop() to stop.');

})();
