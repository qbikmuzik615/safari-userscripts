// ==UserScript==
// @name         OverDrive web reader auto paginate + pull text
// @description  Auto edge-tap paginate + copy visible text for OverDrive web reader in Safari
// @version      1.0.0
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
  const DIRECTION = 'right';  // 'right' advances pages in OverDrive web reader
  const DELAY_MS  = 1500;     // ms to wait before auto-tapping next page
  const MAX_PAGES = 500;      // safety stop per session
  // ────────────────────────────────────────────────────────────────────────────

  const KEY = '__od_auto_paginate_page_count';
  let count = Number(sessionStorage.getItem(KEY) || '0');

  if (count >= MAX_PAGES) {
    console.warn('[OD-Paginate] Max page limit reached; stopping.');
    return;
  }

  function getPageText() {
    const el =
      document.querySelector('main, [class*="reader"], #content') ||
      document.body;
    return el ? el.innerText : '';
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return Promise.reject(new Error('Clipboard API unavailable'));
  }

  function simulateEdgeTap(direction) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const x = direction === 'right' ? w - 5 : 5;
    const y = h / 2;

    const el = document.elementFromPoint(x, y);
    if (!el) {
      console.warn('[OD-Paginate] No element at edge tap point; stopping.');
      return false;
    }

    const evOpts = { bubbles: true, cancelable: true, clientX: x, clientY: y };

    try {
      const touchObj = new Touch({
        identifier: Date.now(),
        target: el,
        clientX: x,
        clientY: y,
        radiusX: 1,
        radiusY: 1,
        rotationAngle: 0,
        force: 0.5
      });
      el.dispatchEvent(new TouchEvent('touchstart', {
        bubbles: true, cancelable: true,
        touches: [touchObj], targetTouches: [touchObj], changedTouches: [touchObj]
      }));
      el.dispatchEvent(new TouchEvent('touchend', {
        bubbles: true, cancelable: true,
        touches: [], targetTouches: [], changedTouches: [touchObj]
      }));
    } catch (e) {
      el.dispatchEvent(new MouseEvent('mousedown', evOpts));
      el.dispatchEvent(new MouseEvent('mouseup', evOpts));
      el.dispatchEvent(new MouseEvent('click', evOpts));
    }
    return true;
  }

  async function processPage() {
    count += 1;
    sessionStorage.setItem(KEY, String(count));

    const text = getPageText().trim();
    if (text) {
      try { await copy(text); } catch { /* clipboard may fail on iOS; console backup below */ }
      console.log(
        `=== OVERDRIVE PAGE ${count} START ===\n` + text +
        `\n=== OVERDRIVE PAGE ${count} END ===`
      );
    } else {
      console.warn('[OD-Paginate] No text found on this page.');
    }

    setTimeout(() => {
      if (!simulateEdgeTap(DIRECTION)) {
        console.warn('[OD-Paginate] Could not paginate; stopping.');
      }
    }, DELAY_MS);
  }

  // Confirm once per session
  if (count === 0) {
    if (!confirm('Start OverDrive auto paginate + text capture in this tab?')) return;
  }

  processPage();

})();
