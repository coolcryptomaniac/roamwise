/* Shop search helpers (24 Dec 2026 weekly health check). Pure functions, no DOM, so tests can load them.
 *  - normalise(): two-word spellings shoppers type ("sweat shirt", "track pants") -> the one word our titles use
 *  - correct(): Amazon / Flipkart-style "Showing results for": when a word matches nothing, swap it for the
 *    closest word in the catalogue (1 typo for 4-6 letters, 2 for 7+), most common word on a tie
 *  - festivalChip(): a search chip for the next festival we have designs for, only while delivery still lands in time
 * Loaded before shop.js; shop.js and find.js use it through window.RWSpell when it is there. */
(function (root) {
  'use strict';
  const PHRASES = [
    ['sweat shirts', 'sweatshirt'], ['sweat shirt', 'sweatshirt'], ['track pants', 'bottoms'], ['track pant', 'bottoms'], ['jogger pants', 'bottoms'],
    ['phone cases', 'phone'], ['phone case', 'phone'], ['phone cover', 'phone'], ['mobile cover', 'phone'], ['mobile case', 'phone'],
    ['tote bag', 'tote'], ['tee shirt', 'tee'], ['t shirts', 'tee'], ['t shirt', 'tee'], ['coffee cup', 'mug'], ['tea cup', 'mug'],
    ['makar sankranti', 'ghughuti'], ['kale kauva', 'kauva'], ['kale kauwa', 'kauva'], ['ghughutiya tyar', 'ghughuti']
  ];
  function normalise(q) {
    let s = ' ' + String(q || '').toLowerCase().replace(/\s+/g, ' ').trim() + ' ';
    for (const [from, to] of PHRASES) s = s.split(' ' + from + ' ').join(' ' + to + ' ');
    return s.trim();
  }
  /* Edit distance, giving up early once it is over max. */
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < low) low = cur[j];
      }
      if (low > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  const allow = (w) => (w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0);
  /* words: the shopper's words after synonyms; vocab: Map word -> count; has(w): does any product match w?
     Returns the corrected word list, or null when nothing needed or nothing close enough. */
  function correct(words, vocab, has) {
    let changed = false;
    const out = words.map((w) => {
      if (has(w)) return w;
      const max = allow(w); if (!max) return w;
      let best = null, bestD = max + 1, bestN = -1;
      for (const [v, n] of vocab) {
        const d = lev(w, v, max);
        if (d < bestD || (d === bestD && d <= max && n > bestN)) { best = v; bestD = d; bestN = n; }
      }
      if (best && bestD <= max) { changed = true; return best; }
      return w;
    });
    return changed && out.every(has) ? out : null;
  }
  /* Build the vocabulary from catalogue text (titles, types): words of 4+ letters with how often they appear. */
  function vocabulary(texts) {
    const m = new Map();
    for (const t of texts) for (const w of String(t || '').toLowerCase().split(/[^a-z]+/)) if (w.length >= 4) m.set(w, (m.get(w) || 0) + 1);
    return m;
  }
  /* Festivals we have designs for: [month-day, search term, label]. Shown from 30 days before, and only while
     arrivalWindow (the product sheet's own promise) still has the latest arrival before the day. */
  const FESTIVALS = [['01-14', 'ghughuti', 'Ghughutiya · Makar Sankranti']];
  function festivalChip(now, arrivalWindow) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    for (const [md, term, name] of FESTIVALS) {
      const [m, d] = md.split('-').map(Number);
      let day = new Date(today.getFullYear(), m - 1, d);
      if (day < today) day = new Date(today.getFullYear() + 1, m - 1, d);
      if (day - today > 30 * 864e5) continue;
      if (typeof arrivalWindow === 'function') { const w = arrivalWindow(now); if (!w || !(w.late < day)) continue; }
      const date = day.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
      return { term, label: '🎉 ' + name + ' (' + date + ')', day };
    }
    return null;
  }
  const api = { normalise, correct, vocabulary, lev, festivalChip, PHRASES, FESTIVALS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RWSpell = api;
})(typeof window !== 'undefined' ? window : null);
