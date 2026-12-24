import { fairRange } from "./fairRange.js"
import { tradeTools } from "./tradeTools.js"
/*! Midnight Café copy of https://dalekcoffee.github.io/cafecarrdsite/Trade/embed.js
 * The list address is read from data-src on the mount div (fallback: data-src on the script tag); it is never
 * stored in this file and must be https:// (a relative address only works on the preview page, github.io, localhost
 * or a local file). The mount div is optional: without it the widget is inserted right after the script tag.
 * data-title (optional, text only, 40 characters at most) is the title on the pick sheet.
 *
 * Available stock is picked by printing and condition. Only a matching market price is a trade value.
 * Played stock can have a Near Mint reference price. Store offers are never used for trades.
 * When the list also has a `need` part (the cards still missing from the master set), a second tab "Cards I Am Looking For"
 * lets visitors pick cards they bring (up to 4 each); the bar and the sheet then compare both sides by market value.
 * Read only: the only network calls are one GET of the list and the card art. Personal picks are saved locally.
 * Data text only ever goes in through textContent / createTextNode; the static shell is the only markup string.
 */
(function () {
  'use strict';

  var ART = 'https://resopal-proxy.dalek.workers.dev/img/';
  var PAGE = 24;
  var MAX_CARDS = 5000;
  var BRING_MAX = 4;
  var CONDITIONS = { NM: 'Near Mint', LP: 'Lightly Played', MP: 'Moderately Played', HP: 'Heavily Played', DMG: 'Damaged' };
  var GRADES = Object.keys(CONDITIONS);
  var OFFER_ONLY = ['SP', 'SSP', 'TSP', 'SSS'];
  var TIMEOUT = 10000;
  var RETRY = [15, 30, 60, 120, 300];
  var GIVE_UP = 30 * 60 * 1000;
  var STALE = 6 * 60 * 60 * 1000;
  var DEFAULT_TITLE = 'Trade pick list';

  var COLOURS = { Red: '#e06a6a', Blue: '#6aa8e0', Green: '#7cc98a', Purple: '#b38be0', Colorless: '#b9bfd0' };
  var COLOUR_ORDER = ['Red', 'Blue', 'Green', 'Purple', 'Colorless'];
  // Lowest to highest. OSR and TSR share a tier, and so do TD and S (same order as the Inventory embed).
  var RARITY_NAMES = {
    TD: 'Trial Deck', S: 'Soul', C: 'Common', U: 'Uncommon', R: 'Rare', TDR: 'Trial Deck Rare',
    PR: 'Promo', RR: 'Double Rare', TSR: 'Trial Deck Super Rare', SR: 'Super Rare'
  };
  var RARITIES = ['TD', 'S', 'C', 'U', 'R', 'TDR', 'PR', 'RR', 'TSR', 'OSR', 'SR', 'SP', 'SSP', 'TSP', 'SSS'];
  var TIER = { TD: 0, S: 0, C: 1, U: 2, R: 3, TDR: 3, PR: 4, RR: 5, TSR: 6, OSR: 6, SR: 7, SP: 8, SSP: 9, TSP: 10, SSS: 11 };
  var SORTS_NEED = [
    ['rarity-low', 'Rarity (lowest first)'],
    ['rarity', 'Rarity (highest first)'],
    ['code', 'Card number'],
    ['name', 'Name A to Z'],
    ['high', 'TCGplayer market: high to low'],
    ['low', 'TCGplayer market: low to high']
  ];
  var SORTS = SORTS_NEED.concat([
    ['condition-best', 'Condition (best first)'],
    ['condition-worst', 'Condition (worst first)'],
    ['copies', 'Copies on hand']
  ]);
  var NEED_LINE = 'I’m always looking for OSR, SP, SSP, TSP and SSS cards, even if I already have them.';
  var NO_PRICE = 'No TCGplayer market price';
  var FOOTNOTE = 'Prices are TCGplayer market prices, used as trade values. Store prices on other sites include platform fees and shipping.';

  var CSS = `
.dct{--t:.2s;--bg:var(--panel);--bg2:#211c17;--bg3:#32261c;--b1:#48392d;display:block;max-width:100%;color:#f7ecdc;font-family:'DM Sans Variable',sans-serif;font-size:14px;line-height:1.4;color-scheme:dark;-webkit-text-size-adjust:100%}
.dct *,.dct *::before,.dct *::after{box-sizing:border-box}
.dct-fr{background:var(--bg);color:#f7ecdc;border:1px solid var(--line);border-radius:16px;overflow:hidden}
.dct-hd{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;padding:14px 16px;border-bottom:1px solid var(--line)}
.dct-h{margin:0;font-family:var(--serif);font-weight:600;font-size:30px;line-height:1;letter-spacing:-.02em;color:#f7ecdc}
.dct-st{margin:0;font-size:12px;color:#c9bcae}
.dct-msg{margin:0;padding:18px 16px;font-size:14px;color:#c9bcae;border-bottom:1px solid var(--line)}
.dct-out{padding:24px 16px;border-bottom:1px solid var(--line)}
.dct-out-t{margin:0 0 8px;font-family:var(--serif);font-weight:600;font-size:26px;line-height:1.1;letter-spacing:-.02em}
.dct-out-p{margin:0 0 6px;font-size:14px;color:#c9bcae}
.dct-out-s{margin:0 0 14px;font-size:13px;color:#c9bcae}
.dct-tb{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;padding:12px 16px;border-bottom:1px solid var(--line)}
.dct-tb .dct-q{grid-column:1/-1}
@media(min-width:1000px){.dct-tb.dct-has-conditions{grid-template-columns:repeat(3,1fr) 1.6fr 1.9fr}}
.dct input,.dct select,.dct button{font-family:'DM Sans Variable',sans-serif;color:#f7ecdc;margin:0}
.dct input,.dct select{width:100%;min-width:0;background:var(--bg2);border:1px solid var(--b1);padding:10px;font-size:16px;line-height:1.2}
.dct input::placeholder{color:rgba(255,255,255,.4)}
.dct button{cursor:pointer;background:var(--bg2);border:1px solid var(--b1)}
.dct input:hover,.dct select:hover,.dct button:hover,.dct input:active,.dct select:active,.dct button:active{background:var(--bg3)}
.dct input:focus-visible,.dct select:focus-visible,.dct button:focus-visible{outline:2px solid var(--gold);outline-offset:-2px}
.dct-cr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 16px;border-bottom:1px solid var(--line);font-size:13px;color:#c9bcae}
.dct .dct-clr{background:none;border:0;padding:4px 0;font-size:13px;text-decoration:underline;color:#f7ecdc}
.dct .dct-clr:hover,.dct .dct-clr:active{background:none;text-decoration:none}
.dct-sc{max-height:560px;max-height:min(70vh,640px);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:var(--line)}
.dct-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,148px),1fr));gap:10px;padding:12px;background:#100e0d}
.dct-t{display:flex;flex-direction:column;gap:5px;min-width:0;padding:8px;background:var(--bg);border:1px solid var(--b1)}
.dct-t:hover{border-color:#947451}
.dct-t.dct-on,.dct-t.dct-on:hover{border-color:#f7ecdc;background:var(--bg3)}
.dct-art{position:relative;width:100%;padding-top:140%;background:var(--bg2);border:1px solid var(--b1);overflow:hidden}
.dct-art img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;display:block}
.dct-tg{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;font-size:12px;color:#c9bcae}
.dct-r{border:1px solid var(--gold);color:#f7ecdc;padding:0 4px;font-weight:700;font-size:12px}
.dct-n{font-size:14px;font-weight:700;overflow-wrap:anywhere}
.dct-condition{display:block;font:600 13px/1.3 'DM Sans Variable',sans-serif;letter-spacing:normal;color:#a6eac4}
.dct-condition.played{color:#f5c17f}
.dct-oh{font-size:13px;color:#c9bcae}
.dct-pr{font-size:13px;color:#f7ecdc}
.dct-sp{display:grid;grid-template-columns:36px 1fr 36px;align-items:stretch;margin-top:auto;border:1px solid var(--b1)}
.dct-sp button{height:36px;border:0;font-family:var(--serif);font-size:22px;line-height:1;padding:0}
.dct-sp button[aria-disabled="true"]{opacity:.35;cursor:default}
.dct-sp button[aria-disabled="true"]:hover,.dct-sp button[aria-disabled="true"]:active{background:var(--bg2)}
.dct-qn{display:flex;align-items:center;justify-content:center;font-family:var(--serif);font-size:20px;background:var(--bg)}
.dct-sel{padding:10px 16px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:var(--bg);display:flex;flex-wrap:wrap;gap:8px}
.dct-sum{flex:1 1 100%;margin:0;font-size:14px;font-weight:700}
.dct-sel button{padding:9px 12px;font-size:13px;font-weight:700}
.dct-sel button[aria-disabled="true"]{opacity:.35;cursor:default}
.dct-sel button[aria-disabled="true"]:hover,.dct-sel button[aria-disabled="true"]:active{background:var(--bg2)}
.dct-note{flex:1 1 100%;margin:0;font-size:13px;color:#c9bcae}
.dct-fn{margin:0;padding:12px 16px;font-size:12px;color:#c9bcae}
.dct-tabs{display:flex;border-bottom:1px solid var(--line)}
.dct .dct-tab{flex:0 0 auto;background:none;border:0;border-bottom:2px solid transparent;padding:12px 16px;font-size:13px;font-weight:700;color:#c9bcae}
.dct .dct-tab:hover,.dct .dct-tab:active{background:var(--bg3);color:#f7ecdc}
.dct .dct-tab[aria-selected="true"]{color:#f7ecdc;background:none;border-bottom-color:#f7ecdc}
.dct-nl{margin:0;padding:10px 16px 0;font-size:13px;color:#c9bcae}
.dct-sum span{display:block}
.dct .dct-zb{position:absolute;top:0;left:0;width:100%;height:100%;padding:0;border:0;background:none;cursor:zoom-in}
.dct .dct-zb:hover,.dct .dct-zb:active{background:none}
.dct-art:hover,.dct-art:active{border-color:#f7ecdc}
.dct-n{cursor:pointer}
.dct-zm{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;overscroll-behavior:contain;padding:16px;background:rgba(0,0,0,.85)}
.dct-zd{position:relative;width:100%;max-width:820px;margin:auto;background:var(--bg);border:1px solid var(--line);border-radius:16px;overflow:hidden;color:#f7ecdc}
.dct-zbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 8px 8px 16px;border-bottom:1px solid var(--line)}
.dct-zbar .dct-zc{font-size:12px;color:#c9bcae}
.dct-zbtn{display:flex;gap:8px}
.dct .dct-zbtn button{width:40px;height:40px;padding:0;font-family:var(--serif);font-size:26px;line-height:1}
.dct .dct-zbtn button[aria-disabled="true"]{opacity:.35;cursor:default}
.dct .dct-zbtn button[aria-disabled="true"]:hover,.dct .dct-zbtn button[aria-disabled="true"]:active{background:var(--bg2)}
.dct-zbody{display:flex;flex-wrap:wrap;gap:16px;padding:16px;align-items:flex-start}
.dct-zp{position:relative;flex:0 1 auto;width:100%;width:min(100%,calc(80vh*.716));max-width:340px;margin:0 auto;aspect-ratio:63/88;background:var(--bg2);border:1px solid var(--b1);overflow:hidden}
@supports not (aspect-ratio:1/1){.dct-zp{height:0;padding-top:139.7%}}
.dct-zp img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;display:block}
.dct-zi{flex:1 1 240px;min-width:0;display:flex;flex-direction:column;gap:8px}
.dct-zn{margin:0;font-family:var(--serif);font-weight:600;font-size:34px;line-height:1.05;letter-spacing:-.02em;overflow-wrap:anywhere}
.dct-zl{font-size:14px;color:#c9bcae}
.dct-zl.dct-zpr{color:#f7ecdc;font-weight:700}
.dct-zi .dct-sp{margin-top:8px;max-width:240px}
.dct-zi .dct-sp button{height:44px}
.dct-hide{display:none!important}
@media (prefers-reduced-motion:no-preference){.dct input,.dct select,.dct button,.dct-t,.dct-art{transition:background var(--t),border-color var(--t)}}

#dc-trade{margin:32px 0;scroll-margin:20px}
.dct .dct-h{color:var(--gold);font-size:32px}
.dct-hd{padding:18px}
.dct :is(input,select,button,.dct-art,.dct-zp,.dct-sp){border-radius:8px}
.dct-t{border-radius:12px}
.dct-r{border-color:#765c40;color:var(--gold);border-radius:4px}
.dct-guide{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:12px 16px 0;color:#cebead;font-size:12px}
.dct-guide strong{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--gold)}
.dct-guide button{display:inline-flex;align-items:center;gap:5px;padding:5px 7px;min-height:34px;font-size:12px;color:inherit}
.dct-guide button:hover{border-color:var(--gold)}
.dct-guide button[aria-pressed=true]{border-color:var(--gold);background:#473421;color:#fff;box-shadow:inset 0 0 0 1px var(--gold)}
.dct-guide-entry{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}
.dct-r{display:inline-flex;align-items:center;justify-content:center;min-width:21px;padding:2px 5px;line-height:1.25;font-size:11px;letter-spacing:.04em}
.dct-r-TD{background:#253336;border-color:#58838a;color:#afe0e5}
.dct-r-S{background:#272740;border-color:#7978bd;color:#c7c5ff}
.dct-r-TDR{background:#163434;border-color:#519e97;color:#a3f1e1}
.dct-r-PR{background:#402530;border-color:#b96888;color:#ffbbd7}
.dct-r-C{background:#2a2925;border-color:#55524a;color:#c9c4b6}
.dct-r-U{background:#1e2c22;border-color:#4f8a62;color:#9fdcb1}
.dct-r-R{background:#1c2836;border-color:#4b7fb5;color:#9ccbf5}
.dct-r-RR{background:#2a2038;border-color:#8a63c2;color:#cfb1f2}
.dct-r-TSR{background:#3a2c12;border-color:#c9a961;color:#f0d58f}
.dct-r-SR{background:#c9a961;border-color:#e3c893;color:#14110c}
.dct-r-OSR{background:#e08a3c;border-color:#f3b06e;color:#14110c}
.dct-r-SP{background:#e0607a;border-color:#f39ab0;color:#14110c}
.dct-r-SSP{background:linear-gradient(90deg,#f39ab0,#f0d58f,#9fdcb1,#9ccbf5,#cfb1f2);border-color:white;color:#14110c}
.dct-r-TSP{background:linear-gradient(90deg,#d9a0a8,#f0d58f);border-color:white;color:#14110c}
.dct-r-SSS{background:linear-gradient(115deg,#c99a2e,#fffbe6 40%,#e8bd4e 58%,#fff0b8);border-color:#fff6d0;color:#2a1c04}
.dct-sp{overflow:hidden}
.dct .dct-sp button,.dct .dct-tab{border-radius:0}
.dct .dct-sp button,.dct .dct-qn,.dct .dct-zbtn button{font-family:inherit;color:var(--gold)}
.dct .dct-qn{font-size:16px;font-weight:600}
.dct .dct-sel button:last-of-type[aria-disabled=false]{background:var(--gold);color:#1b1008}
.dct .dct-clr,.dct .dct-pr{color:var(--gold)}
.dct .dct-sc{scrollbar-color:#70563f #100e0d;scrollbar-width:thin}
@media(max-width:540px){
 .dct-g{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;padding:6px}
 .dct-t{padding:5px}
 .dct-tb{grid-template-columns:repeat(2,minmax(0,1fr));padding:10px}
 .dct-tb select{font-size:14px;padding:9px 5px;text-overflow:ellipsis}
 .dct .dct-tab{flex:1;padding:12px 6px}
 .dct .dct-sel button{flex:auto}
}
`;

  // The pick sheet in the print window: system fonts only, 4 x 6 in, 0.1 in margins.
  var SHEET_CSS = `
@page{size:4in 6in;margin:.1in}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#000;font:9pt/1.25 Arial,Helvetica,sans-serif}
.sheet{width:3.8in;height:5.74in;padding-right:.1in;display:flex;flex-direction:column;overflow:hidden;background:#fff;break-after:page;page-break-after:always}
.sheet:last-child{break-after:auto;page-break-after:auto}
.ttl{flex:none;margin:0;padding-bottom:2pt;border-bottom:1.5pt solid #000;font:bold 15pt/1.15 Georgia,'Times New Roman',serif;overflow-wrap:anywhere}
.meta{flex:none;display:flex;justify-content:space-between;align-items:flex-end;gap:6pt;padding:3pt 0;border-bottom:.5pt solid #000}
.meta b{font-size:11pt}
.meta .r{font-size:8pt;text-align:right}
.rows{flex:1 1 auto;min-height:0;overflow:hidden}
.row{display:flex;gap:4pt;align-items:flex-start;padding:3pt 0;border-bottom:1px dotted #000}
.tick{flex:none;width:9pt;height:9pt;margin-top:1pt;border:.75pt solid #000}
.q{flex:none;width:22pt;font:bold 9pt 'Courier New',Courier,monospace}
.nm{flex:1 1 auto;min-width:0;font-weight:600;overflow-wrap:anywhere}
.nm small{display:block;font:normal 7.5pt 'Courier New',Courier,monospace;color:#444}
.pr{flex:none;width:78pt;text-align:right;font:bold 7.5pt 'Courier New',Courier,monospace}
.sech{padding:4pt 0 2pt;border-bottom:.5pt solid #000;font-weight:bold;font-size:10pt}
.sect{padding:3pt 0;border-bottom:.5pt solid #000;font-weight:bold;font-size:9pt}
.sdiff{padding:4pt 0;font-weight:bold;font-size:10pt}
.foot{flex:none;padding-top:4pt}
.tot{font-weight:bold;font-size:10pt}
.note{font-size:7.5pt}
.fl{margin-top:2pt;font-size:7pt;color:#444}
@media screen{body{background:#ddd;padding:12px}.sheet{margin:0 auto 12px;outline:1px solid #999}}
`;

  var script = document.currentScript;

  // ---- small helpers ----
  function money(cents) { return '$' + (cents / 100).toFixed(2); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function rarityPill(code) {
    var pill = el('span', 'dct-r dct-r-' + code, code);
    pill.title = RARITY_NAMES[code] || code;
    return pill;
  }
  function rarityGuide(rars, toggle) {
    var guide = el('div', 'dct-guide');
    guide.setAttribute('role', 'group');
    guide.setAttribute('aria-label', 'Filter by one or more rarities');
    guide.appendChild(el('strong', null, 'Rarity guide'));
    guide.appendChild(el('span', null, 'Select one or more'));
    var parallels = el('span', 'dct-guide-entry');
    RARITIES.forEach(function (code) {
      if (!rars[code]) return;
      var button = el('button');
      button.type = 'button';
      button.value = code;
      button.setAttribute('aria-pressed', 'false');
      button.appendChild(rarityPill(code));
      button.addEventListener('click', function () { toggle(code); });
      if (RARITY_NAMES[code]) {
        button.setAttribute('aria-label', code + ' ' + RARITY_NAMES[code]);
        button.append(el('span', 'dct-rarity-name', RARITY_NAMES[code]));
        guide.appendChild(button);
      } else {
        parallels.appendChild(button);
      }
    });
    if (parallels.childElementCount) {
      parallels.append(el('span', 'dct-rarity-name', 'Parallel chase cards'));
      guide.appendChild(parallels);
    }
    return guide;
  }
  function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  var collator = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('en', { numeric: true, sensitivity: 'base' }) : null;
  function cmpText(a, b) { return collator ? collator.compare(a, b) : cmp(a.toLowerCase(), b.toLowerCase()); }
  function plain(s) { return String(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ''); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  // Relative addresses (the preview page's sample.json) only work on github.io, localhost or a local file.
  function srcOk(src) {
    if (/^https:\/\//i.test(src)) return true;
    if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.slice(0, 2) === '//') return false;
    var h = location.hostname;
    return !h || h === 'localhost' || h === '127.0.0.1' || h === 'github.io' || h.slice(-10) === '.github.io';
  }
  // data-timeout is for tests only and is honoured on the preview page, localhost or a local file.
  function testTimeoutOk() {
    var p = location.pathname || '';
    var h = location.hostname;
    return /\/Trade\/(index\.html)?$/.test(p) || location.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1';
  }

  function validPrice(cents) {
    return Number.isInteger(cents) && cents >= 1 && cents <= 10000000 ? cents : null;
  }
  // Rebuild the list from allowed fields only; anything unexpected (stores included) is dropped.
  function clean(data, key) {
    var out = [], seen = {};
    var played = key === 'played';
    var list = data && Array.isArray(data[key]) ? data[key] : [];
    for (var i = 0; i < list.length && out.length < MAX_CARDS; i++) {
      var c = list[i];
      if (!c || typeof c.code !== 'string' || !/^[A-Z0-9-]{3,31}$/.test(c.code) || typeof c.name !== 'string') continue;
      if (played && GRADES.indexOf(c.condition) < 1) continue;
      var condition = played ? c.condition : key === 'cards' ? 'NM' : '';
      // Keep old pick links and browser storage valid. A dot cannot occur in a card code.
      var id = played ? c.code + '.' + condition : c.code;
      if (seen[id]) continue;
      var name = plain(c.name).slice(0, 120);
      if (!name) continue;
      seen[id] = 1;
      var dash = c.code.indexOf('-');
      var cnt = c.count;
      out.push({
        id: id,
        condition: condition,
        code: c.code,
        key: norm(c.code),
        num: dash >= 0 ? norm(c.code.slice(dash + 1)) : '',
        name: name,
        lname: name.toLowerCase(),
        rarity: typeof c.rarity === 'string' && /^[A-Z]{1,5}$/.test(c.rarity) ? c.rarity : '',
        colour: Object.prototype.hasOwnProperty.call(COLOURS, c.colour) ? c.colour : '',
        set: typeof c.set === 'string' && /^[A-Z0-9]{2,10}$/.test(c.set) ? c.set : '',
        count: Number.isInteger(cnt) && cnt >= 1 && cnt <= 999 ? cnt : null,
        market: played ? null : validPrice(c.market),
        marketNm: played ? validPrice(c.marketNm) : null
      });
    }
    return out;
  }

  function ago(at) {
    var mins = Math.round((Date.now() - at) / 60000);
    if (!(at > 0) || mins > 180) return 'Checked a while ago';
    if (mins < 2) return 'Checked just now';
    if (mins < 60) return 'Checked ' + mins + ' min ago';
    return 'Checked ' + Math.round(mins / 60) + ' h ago';
  }
  function rarityRank(r) { return !r ? -2 : Object.prototype.hasOwnProperty.call(TIER, r) ? TIER[r] : -1; }

  function compareCondition(a, b) { return GRADES.indexOf(a.condition) - GRADES.indexOf(b.condition); }
  function stockText(c) { return 'On hand: ' + (c.count ?? 'unknown'); }
  function accessibleName(c) { return c.condition ? c.name + ', ' + CONDITIONS[c.condition] : c.name; }
  function conditionLabel(c) {
    return el('span', 'dct-condition' + (c.condition === 'NM' ? '' : ' played'), c.condition + ' · ' + CONDITIONS[c.condition]);
  }
  function priceText(c) { return c.market ? 'TCGplayer market ' + money(c.market) : NO_PRICE; }
  function rowPrice(r) { return r.market ? 'TCGplayer market ' + money(r.market) + (r.qty > 1 ? ' each' : '') : NO_PRICE; }

  function whenText(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fileStamp(d) {
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // The card art, shared by the tiles and the zoom view. The official site's names carry a leading E (SOUL-011 is
  // ESOUL-011): ask for that name first, then the plain code. A picture that fails is removed (plain frame).
  function artImg(code, eager) {
    var img = el('img'); img.decoding = 'async'; img.alt = ''; if (!eager) img.loading = 'lazy';
    var urls = code.charAt(0) === 'E' ? [code] : ['E' + code, code];
    var at = 0;
    var artUrl = function (cd) { return ART + encodeURIComponent(cd) + '.png?src=official'; };
    img.onerror = function () {
      at++;
      if (at < urls.length) { img.src = artUrl(urls[at]); return; }
      if (img.parentNode) img.parentNode.removeChild(img);
    };
    img.src = artUrl(urls[0]);
    return img;
  }

  // ---- the pick sheet: totals shared by print and PNG ----
  function totals(rows) {
    var picked = 0, total = 0, nomkt = 0;
    rows.forEach(function (r) {
      picked += r.qty;
      if (r.market) total += r.market * r.qty; else nomkt += r.qty;
    });
    return { picked: picked, total: total, nomkt: nomkt };
  }
  function totalLine(t) {
    if (t.picked && t.nomkt === t.picked) return 'Unpriced';
    return (t.nomkt ? 'Priced cards only ' : 'TCGplayer market total ') + money(t.total);
  }
  function noteLine(n) { return n ? plural(n, 'unpriced card', 'unpriced cards') + ' excluded from totals' : ''; }
  var SHEET_FOOT = 'Prices are TCGplayer market prices.';

  // Positive means the visitor receives more value than they give.
  function balance(take, bring, cash, requester = 'you') {
    if (take.nomkt || bring.nomkt) return { text: 'Balance unavailable · Missing market prices' };
    var gap = take.total - bring.total - cash;
    var amount = Math.abs(gap);
    var limit = fairRange(take.total);
    var fair = amount <= limit;
    var text = fair ? 'Fair trade' : gap > 0 ? 'Favours ' + requester : 'Favours Dalek';
    text += amount ? ' · ' + money(amount) + ' difference' : ' · Equal value';
    // Reserve the middle fifth for the fair range. Beyond it, scale by the larger offer.
    var scale = Math.max(1, take.total, bring.total + cash);
    var offset = fair ? 10 * amount / limit : 12 + 36 * (amount - limit) / scale;
    return { text: text, limit: limit, position: 50 - Math.sign(gap) * offset };
  }

  function balanceMeter(result, requester = 'You') {
    var meter = el('div', 'dct-balance');
    meter.appendChild(el('strong', null, result.text));
    if (result.position == null) return meter;
    var track = el('div', 'dct-track');
    track.setAttribute('aria-hidden', 'true');
    track.style.setProperty('--position', result.position + '%');
    var labels = el('div', 'dct-scale');
    labels.append(el('span', null, requester), el('span', null, 'Fair ±' + money(result.limit)), el('span', null, 'Dalek'));
    meter.append(track, labels);
    return meter;
  }

  function sheetModel(take, bring, cash) {
    var tt = totals(take), bt = totals(bring);
    if (!bring.length && !cash) {
      return { plain: true, tt: tt, picked: tt.picked, note: noteLine(tt.nomkt), items: take.map(function (r) { return { k: 'row', r: r }; }) };
    }
    var items = [];
    [['You take', take, tt], ['You bring', bring, bt]].forEach(function (s) {
      if (!s[1].length) return;
      items.push({ k: 'head', text: s[0] });
      s[1].forEach(function (r) { items.push({ k: 'row', r: r, sec: s[0] }); });
      items.push({ k: 'tot', text: totalLine(s[2]), sec: s[0] });
    });
    if (cash) items.push({ k: 'tot', text: 'You offer ' + money(cash) + ' cash · Total with cards ' + money(bt.total + cash) });
    if (take.length) items.push({ k: 'diff', text: balance(tt, bt, cash).text });
    var nom = tt.nomkt + bt.nomkt;
    return { plain: false, picked: tt.picked + bt.picked, note: noteLine(nom), items: items };
  }

  // Print: one real-layout document in a new window. Rows that do not fit go on further pages (measured, not guessed).
  function printSheet(w, title, take, bring, d, cash) {
    var doc = w.document;
    doc.open();
    doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pick sheet</title><style>' + SHEET_CSS + '</style></head><body></body></html>');
    doc.close();
    function pe(tag, cls, text) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }
    var model = sheetModel(take, bring, cash);
    var when = whenText(d) + ' \u00b7 ' + plural(model.picked, 'card', 'cards');
    var sheets = [];
    function newSheet() {
      var s = pe('div', 'sheet');
      s.appendChild(pe('h1', 'ttl', title));
      var m = pe('div', 'meta');
      m.appendChild(pe('b', null, 'Pick list'));
      var r = pe('div', 'r');
      r.appendChild(pe('div', null, when));
      var pg = pe('div', 'pg', 'Page 1 of 1');
      r.appendChild(pg);
      m.appendChild(r);
      s.appendChild(m);
      var rw = pe('div', 'rows');
      s.appendChild(rw);
      s.__rows = rw; s.__pg = pg;
      doc.body.appendChild(s);
      sheets.push(s);
      return s;
    }
    function makeRow(r) {
      var row = pe('div', 'row');
      row.appendChild(pe('span', 'tick', ''));
      row.appendChild(pe('span', 'q', '\u00d7' + r.qty));
      var nm = pe('div', 'nm', r.name);
      nm.appendChild(pe('small', null, r.label));
      row.appendChild(nm);
      row.appendChild(pe('div', 'pr', rowPrice(r)));
      return row;
    }
    function make(it, text) {
      var n = it.k === 'row' ? makeRow(it.r) : pe('div', it.k === 'head' ? 'sech' : it.k === 'tot' ? 'sect' : 'sdiff', text || it.text);
      n.__k = it.k;
      return n;
    }
    function over(s) { return s.__rows.scrollHeight > s.__rows.clientHeight + 1; }
    var cur = newSheet();
    model.items.forEach(function (it) {
      var node = make(it);
      cur.__rows.appendChild(node);
      if (over(cur) && cur.__rows.children.length > 1) {
        cur.__rows.removeChild(node);
        var carry = null;
        var lastNode = cur.__rows.lastChild;
        if (lastNode && lastNode.__k === 'head') { cur.__rows.removeChild(lastNode); carry = lastNode; }
        cur = newSheet();
        if (carry) cur.__rows.appendChild(carry);
        else if (it.sec && it.k !== 'head') cur.__rows.appendChild(make({ k: 'head' }, it.sec + ' (continued)'));
        cur.__rows.appendChild(node);
      }
    });
    var foot = pe('div', 'foot');
    if (model.plain) foot.appendChild(pe('div', 'tot', totalLine(model.tt)));
    if (model.note) foot.appendChild(pe('div', 'note', model.note));
    foot.appendChild(pe('div', 'fl', SHEET_FOOT));
    cur.appendChild(foot);
    var guard = 0;
    while (over(cur) && cur.__rows.children.length > 1 && ++guard < 500) {
      cur.removeChild(foot);
      var last = cur.__rows.lastChild;
      cur.__rows.removeChild(last);
      cur = newSheet();
      cur.__rows.appendChild(last);
      cur.appendChild(foot);
    }
    sheets.forEach(function (s, i) { s.__pg.textContent = 'Page ' + (i + 1) + ' of ' + sheets.length; });
    var go = function () { try { w.focus(); w.print(); } catch (e) {} };
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { w.setTimeout(go, 150); }, function () { w.setTimeout(go, 300); });
    else w.setTimeout(go, 300);
  }

  // PNG: 4 x 6 in at 203 dpi (the label printer), laid out with canvas measureText. -> array of canvases
  function pngPages(title, take, bring, d, cash) {
    var DPI = 203, P = DPI / 72;
    var W = Math.round(4 * DPI), H = Math.round(6 * DPI);
    var M = Math.round(0.1 * DPI);
    var left = M, right = W - M - M, cw = right - left;
    var top = M, bottom = M + Math.round(5.74 * DPI);
    var SANS = 'Arial, Helvetica, sans-serif', SERIF = 'Georgia, "Times New Roman", serif', MONO = '"Courier New", Courier, monospace';
    function font(pt, weight, fam) { return weight + ' ' + (pt * P).toFixed(2) + 'px ' + fam; }
    var model = sheetModel(take, bring, cash);
    var when = whenText(d) + ' \u00b7 ' + plural(model.picked, 'card', 'cards');

    var probe = document.createElement('canvas').getContext('2d');

    function wrap(ctx, text, maxW, maxLines) {
      var words = text.split(/\s+/).filter(Boolean), lines = [], line = '';
      function pushPiece(word) {
        // hard split a word that is wider than the line
        var chunk = '';
        for (var i = 0; i < word.length; i++) {
          if (ctx.measureText(chunk + word[i]).width > maxW && chunk) { lines.push(chunk); chunk = ''; }
          chunk += word[i];
        }
        line = chunk;
      }
      words.forEach(function (w) {
        var trial = line ? line + ' ' + w : w;
        if (ctx.measureText(trial).width <= maxW) { line = trial; return; }
        if (line) lines.push(line);
        line = '';
        if (ctx.measureText(w).width > maxW) pushPiece(w); else line = w;
      });
      if (line || !lines.length) lines.push(line);
      if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
        var s = lines[maxLines - 1];
        while (s && ctx.measureText(s + '\u2026').width > maxW) s = s.slice(0, -1);
        lines[maxLines - 1] = s.replace(/\s+$/, '') + '\u2026';
      }
      return lines;
    }

    // geometry shared by measuring and drawing
    var boxS = 9 * P, qtyX = left + boxS + 4 * P, qtyW = 22 * P, nameX = qtyX + qtyW + 4 * P;
    var prW = 78 * P, prRight = right, nameW = prRight - prW - 4 * P - nameX;
    var nameLH = 9 * 1.25 * P, codeLH = 7.5 * 1.25 * P, prLH = 7.5 * 1.25 * P, rowPad = 3 * P;
    var textLH = { head: 10 * 1.25 * P, tot: 9 * 1.25 * P, diff: 10 * 1.25 * P };
    var textPad = { head: 6 * P, tot: 6 * P, diff: 8 * P };
    var textFont = { head: font(10, 'bold', SANS), tot: font(9, 'bold', SANS), diff: font(10, 'bold', SANS) };

    probe.font = font(15, 'bold', SERIF);
    var titleLines = wrap(probe, title, cw, 2);
    var titleLH = 15 * 1.15 * P;
    var headH = titleLines.length * titleLH + 2 * P + 1.5 * P;
    var metaLH = 8 * 1.25 * P;
    var metaH = 3 * P + Math.max(11 * 1.25 * P, 2 * metaLH) + 3 * P + 0.5 * P;

    function measure(it) {
      if (it.k === 'row') {
        var r = it.r;
        probe.font = font(9, 600, SANS);
        var nl = wrap(probe, r.name, nameW, 2);
        probe.font = font(7.5, 'bold', MONO);
        var pl = wrap(probe, rowPrice(r), prW, 3);
        return { k: 'row', sec: it.sec, r: r, nl: nl, pl: pl, h: rowPad * 2 + Math.max(nl.length * nameLH + codeLH, pl.length * prLH, boxS + P) + 2 };
      }
      probe.font = textFont[it.k];
      var lines = wrap(probe, it.text, cw, 2);
      return { k: it.k, sec: it.sec, lines: lines, h: textPad[it.k] + lines.length * textLH[it.k] + (it.k === 'diff' ? 0 : 1) };
    }
    var items = model.items.map(measure);
    var footLines = model.plain ? [totalLine(model.tt)] : [];
    var noteTxt = model.note;
    var footH = 4 * P + (model.plain ? 10 * 1.25 * P : 0) + (noteTxt ? 7.5 * 1.25 * P : 0) + 2 * P + 7 * 1.25 * P;
    var bodyTop = top + headH + metaH;

    var pages = [[]], y = bodyTop;
    items.forEach(function (it) {
      var pg = pages[pages.length - 1];
      if (y + it.h > bottom && pg.length) {
        var carry = [];
        var lastIt = pg[pg.length - 1];
        if (lastIt.k === 'head') { pg.pop(); y -= lastIt.h; carry.push(lastIt); }
        else if (it.sec && it.k !== 'head') carry.push(measure({ k: 'head', text: it.sec + ' (continued)' }));
        pages.push([]); y = bodyTop;
        carry.forEach(function (c) { pages[pages.length - 1].push(c); y += c.h; });
      }
      pages[pages.length - 1].push(it);
      y += it.h;
    });
    var guard = 0;
    while (y + footH > bottom && pages[pages.length - 1].length > 1 && ++guard < 500) {
      var moved = pages[pages.length - 1].pop();
      y -= moved.h;
      pages.push([moved]);
      y = bodyTop + moved.h;
    }

    return pages.map(function (page, pi) {
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#000'; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      var yy = top;
      ctx.font = font(15, 'bold', SERIF);
      titleLines.forEach(function (ln) { ctx.fillText(ln, left, yy); yy += titleLH; });
      yy += 2 * P;
      ctx.fillRect(left, yy, cw, Math.max(1, Math.round(1.5 * P)));
      yy += 1.5 * P + 3 * P;
      ctx.font = font(11, 'bold', SANS);
      ctx.fillText('Pick list', left, yy + (Math.max(11 * 1.25 * P, 2 * metaLH) - 11 * 1.25 * P));
      ctx.font = font(8, 'normal', SANS);
      ctx.textAlign = 'right';
      ctx.fillText(when, right, yy);
      ctx.fillText('Page ' + (pi + 1) + ' of ' + pages.length, right, yy + metaLH);
      ctx.textAlign = 'left';
      yy += Math.max(11 * 1.25 * P, 2 * metaLH) + 3 * P;
      ctx.fillRect(left, yy, cw, Math.max(1, Math.round(0.5 * P)));
      yy = bodyTop;
      page.forEach(function (it) {
        if (it.k !== 'row') {
          ctx.font = textFont[it.k];
          it.lines.forEach(function (ln, i) { ctx.fillText(ln, left, yy + textPad[it.k] / 2 + i * textLH[it.k]); });
          if (it.k !== 'diff') { ctx.fillRect(left, yy + it.h - 1, cw, Math.max(1, Math.round(0.5 * P))); }
          yy += it.h;
          return;
        }
        var ry = yy + rowPad;
        ctx.lineWidth = Math.max(1, Math.round(0.75 * P));
        ctx.strokeStyle = '#000';
        ctx.strokeRect(left + ctx.lineWidth / 2, ry + P + ctx.lineWidth / 2, boxS - ctx.lineWidth, boxS - ctx.lineWidth);
        ctx.font = font(9, 'bold', MONO);
        ctx.fillText('\u00d7' + it.r.qty, qtyX, ry);
        ctx.font = font(9, 600, SANS);
        it.nl.forEach(function (ln, i) { ctx.fillText(ln, nameX, ry + i * nameLH); });
        ctx.font = font(7.5, 'normal', MONO);
        ctx.fillStyle = '#444';
        ctx.fillText(it.r.label, nameX, ry + it.nl.length * nameLH, nameW);
        ctx.fillStyle = '#000';
        ctx.font = font(7.5, 'bold', MONO);
        ctx.textAlign = 'right';
        it.pl.forEach(function (ln, i) { ctx.fillText(ln, prRight, ry + i * prLH); });
        ctx.textAlign = 'left';
        // dotted divider
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(left, yy + it.h - 1); ctx.lineTo(right, yy + it.h - 1); ctx.stroke();
        ctx.setLineDash([]);
        yy += it.h;
      });
      if (pi === pages.length - 1) {
        var fy = yy + 4 * P;
        if (footLines.length) { ctx.font = font(10, 'bold', SANS); ctx.fillText(footLines[0], left, fy); fy += 10 * 1.25 * P; }
        if (noteTxt) { ctx.font = font(7.5, 'normal', SANS); ctx.fillText(noteTxt, left, fy); fy += 7.5 * 1.25 * P; }
        fy += 2 * P;
        ctx.font = font(7, 'normal', SANS);
        ctx.fillStyle = '#444';
        ctx.fillText(SHEET_FOOT, left, fy);
        ctx.fillStyle = '#000';
      }
      return cv;
    });
  }

  function mount() {
    if (!document.getElementById('dct-style')) {
      var s = document.createElement('style');
      s.id = 'dct-style'; s.textContent = CSS;
      document.head.appendChild(s);
    }

    var root = document.getElementById('dc-trade');
    if (!root) {
      root = document.createElement('div');
      root.id = 'dc-trade';
      if (script && script.parentNode) script.parentNode.insertBefore(root, script.nextSibling);
      else document.body.appendChild(root);
    }
    if (root.getAttribute('data-dct') === '1') return;
    root.setAttribute('data-dct', '1');
    var SRC = root.getAttribute('data-src') || (script && script.getAttribute('data-src')) || '';
    var TITLE = plain(root.getAttribute('data-title') || (script && script.getAttribute('data-title')) || '').trim().slice(0, 40) || DEFAULT_TITLE;
    var limit = TIMEOUT;
    if (testTimeoutOk()) {
      var dt = parseInt(root.getAttribute('data-timeout'), 10);
      if (dt > 0 && dt < 600000) limit = dt;
    }
    var parallels = JSON.parse(root.dataset.parallels || '{"cards":[]}');
    var shared = location.hash.startsWith('#pick=');
    root.className = 'dct';

    // ---- static shell ----
    var frame = el('section', 'dct-fr');
    frame.setAttribute('aria-labelledby', 'dct-h');
    var hd = el('div', 'dct-hd');
    var h = el('h2', 'dct-h', 'Palworld card trades'); h.id = 'dct-h';
    var stamp = el('p', 'dct-st', '');
    hd.appendChild(h); hd.appendChild(stamp);
    frame.appendChild(hd);

    var loading = document.getElementById('trade-loading');
    function showLoading(active) {
      if (!loading) return;
      loading.hidden = !active;
      frame.hidden = active;
    }
    var msg = el('p', 'dct-msg', 'Loading the trade list...');
    msg.setAttribute('role', 'status');
    frame.appendChild(msg);

    var out = el('div', 'dct-out dct-hide');
    out.setAttribute('role', 'alert');
    var outT = el('h4', 'dct-out-t', 'The trade list is offline for a moment');
    var outP = el('p', 'dct-out-p', 'It will come back by itself. You can also try again now.');
    var outS = el('p', 'dct-out-s', '');
    outS.setAttribute('role', 'status');
    var retryBtn = el('button', null, 'Try again now'); retryBtn.type = 'button';
    out.appendChild(outT); out.appendChild(outP); out.appendChild(outS); out.appendChild(retryBtn);
    frame.appendChild(out);

    var listWrap = el('div', 'dct-hide');
    frame.appendChild(listWrap);
    root.appendChild(frame);

    // ---- loading, outage and retry ----
    var state = 'loading', gen = 0, ctrl = null, loadTimer = null, retryTimer = null, tick = null;
    var fails = 0, firstFail = 0, nextAt = 0, waiting = false, built = false;
    var cards = [];
    var ui = null;

    function stopTimers() {
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      if (tick) { clearInterval(tick); tick = null; }
    }
    function showStatus() {
      var s = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000));
      outS.textContent = 'Trying again in ' + s + ' s';
    }
    function showOutage() {
      state = 'outage';
      msg.className = 'dct-msg dct-hide';
      out.className = 'dct-out';
      listWrap.className = 'dct-hide';
      var long = firstFail && Date.now() - firstFail >= GIVE_UP;
      outP.textContent = long ? 'The trade list is still offline. Please check back later.' : 'It will come back by itself. You can also try again now.';
    }
    function outage() {
      stopTimers();
      fails++;
      if (!firstFail) firstFail = Date.now();
      showOutage();
      var delay = RETRY[Math.min(fails - 1, RETRY.length - 1)] * 1000;
      nextAt = Date.now() + delay;
      showStatus();
      if (document.hidden) { waiting = true; return; }
      waiting = false;
      retryTimer = setTimeout(function () {
        retryTimer = null;
        if (document.hidden) { waiting = true; return; }
        attempt();
      }, delay);
      tick = setInterval(showStatus, reduced() ? 5000 : 1000);
    }

    function showMissingCard(card) {
      // Full-art promos share the PR rarity with regular promos.
      return card.rarity === 'SSS' || !/^(PR|SOUL)-/.test(card.code) || /^PR-\d+S$/.test(card.code);
    }

    function accept(data) {
      if (!data || typeof data !== 'object' || data.v !== 1 || !Array.isArray(data.cards)) return false;
      if (typeof data.at !== 'number' || !(data.at >= 0)) return false;
      var list = clean(data, 'cards').concat(clean(data, 'played'));
      // Stable sorts below keep the best condition first within a printing or rarity.
      list.sort(compareCondition);
      // Keep the live feed's values and add owned parallels once per printing.
      var wanted = new Map();
      function include(card) {
        if (!showMissingCard(card)) return;
        var existing = wanted.get(card.code);
        // A wanted printing never inherits a stock condition or its reference price.
        if (!existing) wanted.set(card.code, { ...card, id: card.code, condition: '', marketNm: null });
        else if (!existing.market && card.market) existing.market = card.market;
      }
      // Only the live missing list establishes master-set membership.
      clean(data, 'need').forEach(function (card) {
        card.masterNeeded = true;
        include(card);
      });
      list.filter(function (card) { return ['OSR','SP','SSP','TSP','SSS'].includes(card.rarity); }).forEach(include);
      clean(parallels, 'cards').forEach(include);
      var needList = Array.from(wanted.values());
      if (data.cards.length && !list.length) return false;
      if (!list.length && !(data.at > 0)) return false;
      // Sale-only printings can still be offered by visitors. Check codes as well
      // in case the inventory feed omits the rarity.
      list = list.filter(function (card) {
        return !OFFER_ONLY.includes(card.rarity) && !/\d(?:SSS|SSP|SP|TSP)$/.test(card.code);
      });
      stopTimers();
      state = 'ok'; waiting = false;
      out.className = 'dct-out dct-hide';
      var st = ago(data.at);
      if (data.at > 0 && Date.now() - data.at > STALE) st += ' \u00b7 This list may be out of date.';
      stamp.textContent = st;
      if (!list.length && !needList.length) {
        msg.className = 'dct-msg';
        msg.textContent = 'Nothing is in the trade list right now. Check back soon.';
        return true;
      }
      msg.className = 'dct-msg dct-hide';
      cards = list;
      if (!built) { built = true; ui = buildList(needList); }
      listWrap.className = '';
      ui.render();
      return true;
    }

    function attempt() {
      stopTimers();
      var my = ++gen;
      if (ctrl) { try { ctrl.abort(); } catch (e) {} }
      if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
      var c = window.AbortController ? new AbortController() : null;
      ctrl = c;
      state = 'loading'; waiting = false;
      showLoading(true);
      outS.textContent = 'Trying now...';
      var done = false;
      function finish(fn) {
        if (done || my !== gen) return;
        done = true;
        showLoading(false);
        if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
        fn();
      }
      loadTimer = setTimeout(function () {
        if (c) { try { c.abort(); } catch (e) {} }
        finish(outage);
      }, limit);
      var opts = { credentials: 'omit', cache: 'no-store' };
      if (c) opts.signal = c.signal;
      var p;
      try {
        p = fetch(SRC, opts).then(function (r) {
          if (!r.ok) throw new Error('status');
          return r.json();
        });
      } catch (e) { finish(outage); return; }
      p.then(function (data) {
        finish(function () {
          var ok = false;
          try { ok = accept(data); } catch (e) { ok = false; }
          if (!ok) outage();
        });
      }, function () { finish(outage); });
    }

    retryBtn.addEventListener('click', function () {
      fails = 0;
      attempt();
    });
    document.addEventListener('visibilitychange', function () {
      if (state !== 'outage') return;
      if (document.hidden) {
        stopTimers(); waiting = true;
      } else if (waiting) {
        waiting = false;
        attempt();
      }
    });

    // ---- the list, built once ----
    // `need` = the cards the owner still needs (may be empty: then there are no tabs and the view is the plain trade list).
    function buildList(need) {
      var picks = { take: {}, bring: {}, cash: 0 };
      var panes = {};
      var hasNeed = !shared && need.length > 0;

      var tabs = null, takeTab = null, needTab = null;
      if (hasNeed) {
        tabs = el('div', 'dct-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Trade lists');
        takeTab = el('button', 'dct-tab', 'Cards I Have Available'); takeTab.type = 'button'; takeTab.setAttribute('role', 'tab'); takeTab.id = 'dct-tab-take';
        needTab = el('button', 'dct-tab', 'Cards I Am Looking For'); needTab.type = 'button'; needTab.setAttribute('role', 'tab'); needTab.id = 'dct-tab-need';
        takeTab.setAttribute('aria-controls', 'dct-p-take'); needTab.setAttribute('aria-controls', 'dct-p-need');
        tabs.appendChild(takeTab); tabs.appendChild(needTab);
        listWrap.appendChild(tabs);
      }
      var takeHost = el('div'); takeHost.id = 'dct-p-take';
      var needHost = el('div', 'dct-hide'); needHost.id = 'dct-p-need';
      if (hasNeed) {
        takeHost.setAttribute('role', 'tabpanel'); takeHost.setAttribute('aria-labelledby', 'dct-tab-take');
        needHost.setAttribute('role', 'tabpanel'); needHost.setAttribute('aria-labelledby', 'dct-tab-need');
      }
      if (!shared) listWrap.appendChild(takeHost);
      if (hasNeed) listWrap.appendChild(needHost);

      var dock = el('div', 'dct-dock');
      var takeValue = el('strong'), giveValue = el('strong');
      var reviewButton = el('button');
      reviewButton.type = 'button';
      if (!shared) {
        var takeLabel = el('span', null, 'You take');
        var giveLabel = el('span', null, 'You give');
        takeLabel.append(takeValue);
        giveLabel.append(giveValue);
        dock.append(takeLabel, giveLabel, reviewButton);
        listWrap.append(dock);
      }
      var bar = el('div', 'dct-sel');
      var sum = el('div', 'dct-sum', ''); sum.setAttribute('role', 'status');
      var clearPicks = el('button', null, 'Clear picks'); clearPicks.type = 'button';
      var printBtn = el('button', null, 'Print pick sheet'); printBtn.type = 'button';
      var dlBtn = el('button', null, 'Download pick sheet (PNG)'); dlBtn.type = 'button';
      var note = el('p', 'dct-note dct-hide', '');
      var offer = el('button', 'dct-offer', 'Offer cash');
      offer.type = 'button';
      var editor = el('div', 'dct-cash');
      var field = el('input');
      field.type = 'text';
      field.inputMode = 'decimal';
      field.setAttribute('aria-label', 'Cash you offer in dollars');
      var exact = el('button', null, 'Match difference');
      var remove = el('button', null, 'Remove cash');
      exact.type = remove.type = 'button';
      var error = el('span', 'dct-error');
      error.setAttribute('role', 'alert');
      editor.append('You offer $', field, exact, remove, error);
      var editing = false;
      var autoCash = false;
      function matchCash() {
        editing = autoCash = true;
        refreshBar();
        field.focus();
        field.select();
      }
      offer.onclick = exact.onclick = matchCash;
      remove.onclick = function () {
        editing = autoCash = false;
        picks.cash = 0;
        refreshBar();
        offer.focus();
      };
      field.oninput = function () {
        autoCash = false;
        var value = field.value.trim().replace(',', '.');
        var valid = !value || /^(?:[0-9]{1,12}(?:[.][0-9]{0,2})?|[.][0-9]{1,2})$/.test(value);
        error.textContent = valid ? '' : 'Enter a positive dollar amount with up to two decimal places. Cash excluded.';
        field.setAttribute('aria-invalid', String(!valid));
        picks.cash = valid ? Math.round(Number(value) * 100) : 0;
        refreshBar();
      };
      if (!shared) bar.append(sum, offer, editor, clearPicks);
      bar.appendChild(printBtn); bar.appendChild(dlBtn); bar.appendChild(note);
      listWrap.appendChild(bar);
      listWrap.appendChild(el('p', 'dct-fn', (shared ? 'Card values use TCGplayer market prices.' : FOOTNOTE) +
        (parallels.date ? ' Supplemental prices from Palify as of ' + parallels.date + '.' : '')));

      function setBtn(b, off) { b.setAttribute('aria-disabled', off ? 'true' : 'false'); }
      function isOff(b) { return b.getAttribute('aria-disabled') === 'true'; }
      function setNote(text) { note.textContent = text; note.className = text ? 'dct-note' : 'dct-note dct-hide'; }

      function pickRows(kind) {
        return (kind === 'bring' ? need : cards).filter(function (c) { return picks[kind][c.id] > 0; })
          .sort(function (a, b) { return cmpText(a.code, b.code) || cmp(a.code, b.code); })
          .map(function (c) { return { ...c, qty: picks[kind][c.id], label: c.condition ? c.code + ' · ' + c.condition : c.code }; });
      }
      function requestColumn(title, rows, total, cash) {
        const column = el('div', 'request-side');
        const heading = el('div', 'request-heading');
        const caption = el('div');
        caption.append(el('h3', null, title), el('span', null,
          plural(total.picked, 'card', 'cards') + (cash ? ' + cash' : '')));
        const unpriced = total.picked && total.nomkt === total.picked && !cash;
        const amount = (total.nomkt ? 'Partial · ' : '') + money(total.total + cash);
        heading.append(caption, el('strong', null, unpriced ? 'Unpriced' : amount));
        column.append(heading);
        if (cash) {
          const line = el('div', 'request-cash');
          line.append(el('span', null, 'Cash offered'), el('strong', null, money(cash)));
          column.append(line);
        }
        if (!rows.length && !cash) column.append(el('div', 'request-empty', 'No ' + title.toLowerCase() + ' items'));
        for (const row of rows) {
          const item = el('div', 'request-item');
          const art = el('div', 'request-art');
          art.append(artImg(row.code, false), el('b', null, '×' + row.qty));
          const detail = el('div', 'request-detail');
          const code = el('div', 'request-code', row.code);
          if (row.rarity) code.append(rarityPill(row.rarity));
          detail.append(code, el('strong', null, row.name));
          if (row.condition) detail.append(conditionLabel(row));
          const value = el('div', 'request-value', row.market ? money(row.market * row.qty) : 'Unpriced');
          if (row.qty > 1 && row.market) value.append(el('span', null, money(row.market) + ' each'));
          item.append(art, detail, value);
          column.append(item);
        }
        return column;
      }

      function renderRequest() {
        const requested = pickRows('take'), offered = pickRows('bring');
        const left = totals(requested), right = totals(offered);
        const panel = el('div', 'request-panel');
        const columns = el('div', 'request-columns');
        columns.append(requestColumn('Requested', requested, left, 0),
          requestColumn('Offered', offered, right, picks.cash));
        panel.append(columns);
        if (left.picked && (right.picked || picks.cash)) {
          panel.prepend(balanceMeter(balance(left, right, picks.cash, 'requester'), 'Requester'));
        }
        listWrap.insertBefore(panel, bar);
        if (!left.picked && !right.picked) {
          setBtn(printBtn, true);
          setBtn(dlBtn, true);
        }
      }

      function sideLine(label, t) {
        var s = label + ': ' + plural(t.picked, 'card', 'cards') + ' · ' + totalLine(t);
        if (t.nomkt && t.nomkt < t.picked) s += ' · ' + t.nomkt + ' unpriced';
        return s;
      }
      function refreshBar() {
        var takeT = totals(pickRows('take')), bringT = totals(pickRows('bring'));
        var any = takeT.picked + bringT.picked;
        var priced = !takeT.nomkt && !bringT.nomkt;
        if (!takeT.picked) {
          editing = autoCash = false;
          picks.cash = 0;
        }
        if (!editing && picks.cash) {
          editing = true;
          field.value = (picks.cash / 100).toFixed(2);
        }
        if (autoCash) {
          picks.cash = priced ? Math.max(0, takeT.total - bringT.total) : 0;
          field.value = (picks.cash / 100).toFixed(2);
        }
        if (!editing || autoCash) {
          field.removeAttribute('aria-invalid');
          error.textContent = '';
        }
        dock.hidden = !any;
        takeValue.textContent = takeT.nomkt ? 'Unpriced' : money(takeT.total);
        giveValue.textContent = bringT.nomkt ? 'Unpriced' : money(bringT.total + picks.cash);
        reviewButton.textContent = 'Review (' + any + ')';
        exact.disabled = !priced;
        offer.disabled = !takeT.picked;
        offer.hidden = editing;
        editor.hidden = !editing;
        while (sum.firstChild) sum.removeChild(sum.firstChild);
        if (!any) {
          sum.appendChild(el('span', null, 'No cards picked yet'));
        } else {
          var lines = el('div', 'dct-values');
          lines.appendChild(el('span', null, sideLine('You take', takeT)));
          if (hasNeed || editing) lines.appendChild(el('span', null, sideLine('You bring', bringT)));
          if (editing) lines.appendChild(el('span', null, 'Cash ' + money(picks.cash) + ' · You give ' + money(bringT.total + picks.cash)));
          sum.appendChild(lines);
          if (takeT.picked && (bringT.picked || editing)) {
            sum.appendChild(balanceMeter(balance(takeT, bringT, picks.cash)));
          } else {
            sum.appendChild(el('span', 'dct-hint', takeT.picked ? 'Add cards or offer cash to compare values.' : 'Pick cards you want to compare values.'));
          }
        }
        setBtn(clearPicks, !any); setBtn(printBtn, !any); setBtn(dlBtn, !any);
        tools.update(any);
      }

      // ---- the zoom view: one dialog inside the embed, reused for every card ----
      var zoom = (function () {
        var ov = el('div', 'dct-zm dct-hide');
        var dlg = el('div', 'dct-zd');
        dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'dct-zn');
        var bar = el('div', 'dct-zbar');
        var pos = el('span', 'dct-zc', ''); pos.setAttribute('aria-live', 'polite');
        var bt = el('div', 'dct-zbtn');
        var prev = el('button', null, '\u2039'); prev.type = 'button'; prev.setAttribute('aria-label', 'Previous card');
        var next = el('button', null, '\u203a'); next.type = 'button'; next.setAttribute('aria-label', 'Next card');
        var close = el('button', null, '\u00d7'); close.type = 'button'; close.setAttribute('aria-label', 'Close');
        bt.appendChild(prev); bt.appendChild(next); bt.appendChild(close);
        bar.appendChild(pos); bar.appendChild(bt);
        var body = el('div', 'dct-zbody');
        var pic = el('div', 'dct-zp');
        var info = el('div', 'dct-zi');
        var tg = el('div', 'dct-tg');
        var cd = el('span', 'dct-cd', ''); var rr = el('span');
        tg.appendChild(cd); tg.appendChild(rr);
        var nm = el('h4', 'dct-zn', ''); nm.id = 'dct-zn';
        var setL = el('div', 'dct-zl', ''), colL = el('div', 'dct-zl', ''), ohL = el('div', 'dct-zl', ''), prL = el('div', 'dct-zl dct-zpr', '');
        var sp = el('div', 'dct-sp');
        var minus = el('button', null, '\u2212'); minus.type = 'button';
        var plus = el('button', null, '+'); plus.type = 'button';
        var qn = el('span', 'dct-qn', '0'); qn.setAttribute('aria-live', 'polite');
        sp.appendChild(minus); sp.appendChild(qn); sp.appendChild(plus);
        [tg, nm, setL, colL, ohL, prL, sp].forEach(function (n) { info.appendChild(n); });
        body.appendChild(pic); body.appendChild(info);
        dlg.appendChild(bar); dlg.appendChild(body);
        ov.appendChild(dlg);
        root.appendChild(ov);

        var cur = null, idx = 0, opener = null, isOpen = false, saved = null;

        function draw() {
          var list = cur.pane.list(), c = list[idx], bring = cur.pane.bring;
          while (pic.firstChild) pic.removeChild(pic.firstChild);
          pic.appendChild(artImg(c.code, true));
          cd.textContent = c.code;
          rr.replaceChildren(...(c.rarity ? [rarityPill(c.rarity)] : []));
          nm.textContent = c.name;
          if (!bring) nm.appendChild(conditionLabel(c));
          setL.textContent = c.set ? 'Set: ' + c.set : ''; setL.className = c.set ? 'dct-zl' : 'dct-hide';
          colL.textContent = c.colour ? 'Colour: ' + c.colour : ''; colL.className = c.colour ? 'dct-zl' : 'dct-hide';
          ohL.textContent = bring ? (c.masterNeeded ? 'Needed for my master sets' : 'Always looking for this card') : stockText(c);
          prL.textContent = priceText(c);
          if (c.marketNm) prL.append(el('div', 'dct-oh', 'Near Mint market ' + money(c.marketNm) + ' (reference only)'));
          pos.textContent = (idx + 1) + ' of ' + list.length;
          qty();
          setBtn(prev, idx <= 0); setBtn(next, idx >= list.length - 1);
          ov.scrollTop = 0;
        }
        function qty() {
          var c = cur.pane.list()[idx], n = cur.pane.qty(c);
          qn.textContent = String(n);
          minus.setAttribute('aria-label', cur.pane.bring ? 'One fewer ' + c.name : 'Remove one ' + accessibleName(c));
          plus.setAttribute('aria-label', cur.pane.bring ? 'You bring one more ' + c.name : 'Add one ' + accessibleName(c));
          setBtn(minus, n <= 0); setBtn(plus, n >= cur.pane.max(c));
        }
        function go(d) {
          var n = idx + d;
          if (n < 0 || n >= cur.pane.list().length) return;
          idx = n; draw();
        }
        function focusables() {
          return Array.prototype.filter.call(dlg.querySelectorAll('button'), function (b) { return b.offsetWidth || b.offsetHeight; });
        }
        function onKey(e) {
          if (!isOpen) return;
          if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); e.stopPropagation(); shut(); return; }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            var a = document.activeElement;
            if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
            e.preventDefault(); go(e.key === 'ArrowLeft' ? -1 : 1); return;
          }
          if (e.key === 'Tab') {
            var f = focusables();
            if (!f.length) { e.preventDefault(); return; }
            var first = f[0], last = f[f.length - 1], act = document.activeElement;
            if (!dlg.contains(act)) { e.preventDefault(); first.focus(); }
            else if (e.shiftKey && act === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && act === last) { e.preventDefault(); first.focus(); }
          }
        }
        function onFocusIn(e) {
          if (isOpen && !dlg.contains(e.target)) close.focus();
        }
        function shut() {
          if (!isOpen) return;
          isOpen = false;
          ov.className = 'dct-zm dct-hide';
          document.removeEventListener('keydown', onKey, true);
          document.removeEventListener('focusin', onFocusIn, true);
          document.body.style.overflow = saved.body;
          document.documentElement.style.overflow = saved.html;
          var c = cur.pane.list()[idx];
          var back = cur.pane.artBtn(c) || (opener && opener.isConnected ? opener : null);
          cur = null;
          if (back) { try { back.focus(); } catch (e) {} }
        }
        function open(pane, c, from) {
          var i = pane.list().indexOf(c);
          if (i < 0) return;
          cur = { pane: pane }; idx = i; opener = from;
          draw();
          if (!isOpen) {
            isOpen = true;
            saved = { body: document.body.style.overflow, html: document.documentElement.style.overflow };
            document.body.style.overflow = 'hidden';
            document.documentElement.style.overflow = 'hidden';
            ov.className = 'dct-zm';
            document.addEventListener('keydown', onKey, true);
            document.addEventListener('focusin', onFocusIn, true);
          }
          close.focus();
        }
        ov.addEventListener('click', function (e) { if (e.target === ov) shut(); });
        close.addEventListener('click', shut);
        prev.addEventListener('click', function () { if (!isOff(prev)) go(-1); });
        next.addEventListener('click', function () { if (!isOff(next)) go(1); });
        function step(d) {
          return function () {
            var b = d > 0 ? plus : minus;
            if (isOff(b) || !cur) return;
            cur.pane.change(cur.pane.list()[idx], d);
            qty();
          };
        }
        plus.addEventListener('click', step(1)); minus.addEventListener('click', step(-1));
        return { open: open };
      })();

      // One pane = a toolbar, a count line and a scrolling grid of tiles. kind 'take' = my trade list, 'bring' = cards I need.
      function makePane(kind, items, host) {
        var bring = kind === 'bring';
        var max = function (c) { return bring ? BRING_MAX : (c.count ?? 0); };
        var mine = picks[kind];
        var current = [], shown = 0;
        var deck = null; // inventory code -> copies the pasted deck needs

        function sel(label, first) {
          var n = el('select'); n.setAttribute('aria-label', label);
          var o = el('option', null, first); o.value = ''; n.appendChild(o);
          return n;
        }
        function opt(n, value, label) { var o = el('option', null, label); o.value = value; n.appendChild(o); }

        var masterOnly = false;
        if (bring) {
          var scope = el('div', 'dct-scope');
          scope.setAttribute('role', 'group');
          scope.setAttribute('aria-label', 'Filter by collection needs');
          var allCards = el('button', null, 'All');
          var missingCards = el('button', null, 'Needed for my master sets');
          allCards.type = missingCards.type = 'button';
          allCards.onclick = function () { masterOnly = false; render(); };
          missingCards.onclick = function () { masterOnly = true; render(); };
          scope.append(allCards, missingCards);
          var note = el('p', 'dct-nl', NEED_LINE);
          host.append(scope, note);
        }
        var tb = el('div', 'dct-tb');
        var q = el('input', 'dct-q'); q.type = 'search'; q.placeholder = 'Name or number';
        q.setAttribute('aria-label', 'Search name or card number'); q.autocomplete = 'off';
        var setSel = sel('Set', 'All sets'), raritySel = sel('Rarity', 'All rarities'), colourSel = sel('Colour', 'All colours');
        var conditionSel = sel('Condition', 'All conditions');
        if (!bring) GRADES.forEach(function (grade) {
          var option = new Option(grade + ' · ' + CONDITIONS[grade], grade);
          option.disabled = !items.some(c => c.condition === grade);
          conditionSel.add(option);
        });
        var sortSel = el('select'); sortSel.setAttribute('aria-label', 'Sort');
        (bring ? SORTS_NEED : SORTS).forEach(function (x) { opt(sortSel, x[0], x[1]); });
        sortSel.value = bring ? 'low' : 'rarity';
        var filters = el('button', 'dct-filters', 'Filters');
        filters.type = 'button';
        filters.setAttribute('aria-expanded', 'false');
        filters.addEventListener('click', function () {
          var expanded = tb.classList.toggle('dct-expanded');
          filters.setAttribute('aria-expanded', String(expanded));
          guide.classList.toggle('dct-expanded', expanded);
        });
        tb.append(q, filters); tb.appendChild(setSel); tb.appendChild(raritySel); tb.appendChild(colourSel);
        if (!bring) {
          tb.classList.add('dct-has-conditions');
          tb.appendChild(conditionSel);
        }
        tb.appendChild(sortSel);
        var controls = el('div', 'dct-controls');
        controls.append(tb);
        host.append(controls);

        var cr = el('div', 'dct-cr');
        var count = el('span', null, ''); count.setAttribute('role', 'status');
        var clear = el('button', 'dct-clr dct-hide', 'Clear filters'); clear.type = 'button';
        cr.appendChild(count); cr.appendChild(clear);
        host.appendChild(cr);

        var empty = el('p', 'dct-msg dct-hide', 'No card matches. Clear the filters to see everything.');
        host.appendChild(empty);
        var box = el('div', 'dct-sc');
        var grid = el('div', 'dct-g');
        box.appendChild(grid);
        host.appendChild(box);

        // filter menus: only values present
        var sets = {}, rars = {}, cols = {};
        items.forEach(function (c) { if (c.set) sets[c.set] = 1; if (c.rarity) rars[c.rarity] = 1; if (c.colour) cols[c.colour] = 1; });
        var selected = new Set();
        var guide = rarityGuide(rars, function (code) {
          if (selected.has(code)) selected.delete(code);
          else selected.add(code);
          render();
        });
        var buttons = guide.querySelectorAll('button');
        if (buttons.length) controls.prepend(guide);
        q.addEventListener('keydown', function (event) {
          if (event.key === 'Enter') q.blur();
        });
        var summary = el('option');
        summary.disabled = true;
        summary.value = 'multiple';
        raritySel.appendChild(summary);
        function syncRarities() {
          buttons.forEach(function (button) {
            button.setAttribute('aria-pressed', String(selected.has(button.value)));
          });
          summary.hidden = selected.size < 2;
          summary.textContent = selected.size + ' rarities';
          raritySel.value = selected.size > 1 ? summary.value : (selected.values().next().value || '');
        }
        raritySel.addEventListener('change', function () {
          selected.clear();
          if (raritySel.value) selected.add(raritySel.value);
          render();
        });
        Object.keys(sets).sort(cmpText).forEach(function (v) { opt(setSel, v, v); });
        RARITIES.slice().reverse().concat(Object.keys(rars).filter(function (r) { return RARITIES.indexOf(r) < 0; }).sort())
          .forEach(function (v) { if (rars[v]) opt(raritySel, v, v); });
        COLOUR_ORDER.forEach(function (v) { if (cols[v]) opt(colourSel, v, v); });

        function refreshTile(t) {
          var c = t.__c, n = mine[c.id] || 0;
          t.__qn.textContent = String(n);
          t.className = 'dct-t' + (n > 0 ? ' dct-on' : '');
          setBtn(t.__minus, n <= 0);
          setBtn(t.__plus, n >= max(c));
        }
        function tile(c) {
          var t = el('article', 'dct-t');
          t.__c = c;
          t.setAttribute('data-code', c.code);
          if (!bring) t.dataset.condition = c.condition;
          if (c.colour) t.style.setProperty('--c', COLOURS[c.colour]);
          var a = el('div', 'dct-art');
          var zb = el('button', 'dct-zb'); zb.type = 'button'; zb.setAttribute('aria-label', 'View ' + accessibleName(c) + ' bigger');
          zb.setAttribute('aria-haspopup', 'dialog');
          zb.appendChild(artImg(c.code));
          a.appendChild(zb);
          var tg = el('div', 'dct-tg');
          tg.appendChild(el('span', 'dct-cd', c.code));
          if (c.rarity) tg.appendChild(rarityPill(c.rarity));
          var sp = el('div', 'dct-sp');
          var minus = el('button', null, '\u2212'); minus.type = 'button'; minus.setAttribute('data-act', '-');
          minus.setAttribute('aria-label', bring ? 'One fewer ' + c.name : 'Remove one ' + accessibleName(c));
          var plus = el('button', null, '+'); plus.type = 'button'; plus.setAttribute('data-act', '+');
          plus.setAttribute('aria-label', bring ? 'You bring one more ' + c.name : 'Add one ' + accessibleName(c));
          var qn = el('span', 'dct-qn', '0'); qn.setAttribute('aria-live', 'polite');
          sp.appendChild(minus); sp.appendChild(qn); sp.appendChild(plus);
          t.appendChild(a); t.appendChild(tg);
          t.appendChild(el('div', 'dct-n', c.name));
          if (!bring) t.appendChild(conditionLabel(c));
          if (bring) { if (c.set) t.appendChild(el('div', 'dct-oh', c.set)); } else t.appendChild(el('div', 'dct-oh', stockText(c) + (deck ? ' \u00b7 Deck: ' + deck.get(c.code) : '')));
          t.appendChild(el('div', 'dct-pr', priceText(c)));
          t.appendChild(sp);
          t.__minus = minus; t.__plus = plus; t.__qn = qn;
          refreshTile(t);
          return t;
        }

        function tileOf(c) { return Array.prototype.find.call(grid.children, t => t.__c === c); }
        // One stepper rule for the tile and the zoom view: change the pick, then refresh the tile and the bar.
        function change(c, delta) {
          var n = Math.max(0, Math.min(max(c), (mine[c.id] || 0) + delta));
          if (n) mine[c.id] = n; else delete mine[c.id];
          var t = tileOf(c);
          if (t) refreshTile(t);
          setNote('');
          refreshBar();
        }
        var pane = {
          bring: bring,
          list: function () { return current; },
          qty: function (c) { return mine[c.id] || 0; },
          max: max,
          change: change,
          // The art button of a card, adding more tiles first when it is further down the list than what is built.
          artBtn: function (c) {
            var t = tileOf(c);
            while (!t && shown < current.length) { fill(); t = tileOf(c); }
            if (t) { try { t.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
            return t ? t.querySelector('.dct-zb') : null;
          }
        };

        grid.addEventListener('click', function (e) {
          var tg = e.target && e.target.closest ? e.target : null;
          if (!tg) return;
          var b = tg.closest('button[data-act]');
          if (!b) {
            var z = tg.closest('.dct-zb, .dct-n');
            var zt = z ? z.closest('.dct-t') : null;
            if (zt && zt.__c) zoom.open(pane, zt.__c, zt.querySelector('.dct-zb'));
            return;
          }
          if (isOff(b)) return;
          var t = b.closest('.dct-t');
          if (!t || !t.__c) return;
          change(t.__c, b.getAttribute('data-act') === '+' ? 1 : -1);
        });

        // The list scrolls inside its own box; the next cards are added as the reader nears the bottom.
        function fill() {
          var guard = 0;
          do {
            current.slice(shown, shown + PAGE).forEach(function (c) { grid.appendChild(tile(c)); });
            shown = Math.min(current.length, shown + PAGE);
          } while (shown < current.length && box.scrollHeight - box.scrollTop - box.clientHeight < 600 && ++guard < 50);
        }
        box.addEventListener('scroll', function () {
          if (shown < current.length && box.scrollHeight - box.scrollTop - box.clientHeight < 600) fill();
        });

        function matches(c, text, ntext, tokens) {
          if (!text) return true;
          if (c.lname.indexOf(text) >= 0) return true;
          if (ntext && (c.key.indexOf(ntext) >= 0 || c.num.indexOf(ntext) >= 0)) return true;
          var hay = c.lname + ' ' + c.code.toLowerCase() + ' ' + c.key + ' ' + c.num;
          return tokens.length > 1 && tokens.every(function (t) { return hay.indexOf(t) >= 0; });
        }
        function sorter(mode) {
          function mk(a, b, dir) {
            if (a.market == null && b.market == null) return 0;
            if (a.market == null) return 1;
            if (b.market == null) return -1;
            return dir * (a.market - b.market);
          }
          return function (a, b) {
            var r = 0;
            if (mode === 'name') r = cmpText(a.name, b.name);
            else if (mode === 'rarity' || mode === 'rarity-low') {
              var left = rarityRank(a.rarity), right = rarityRank(b.rarity);
              // Keep unknown and missing rarities last in either direction.
              r = mode === 'rarity-low' && left >= 0 && right >= 0 ? left - right : right - left;
            }
            else if (mode === 'high') r = mk(a, b, -1);
            else if (mode === 'low') r = mk(a, b, 1);
            else if (mode === 'condition-best') r = compareCondition(a, b);
            else if (mode === 'condition-worst') r = compareCondition(b, a);
            else if (mode === 'copies') r = b.count - a.count;
            return r || cmpText(a.code, b.code) || cmp(a.code, b.code);
          };
        }
        function render() {
          var text = q.value.trim().toLowerCase();
          var ntext = norm(text);
          var tokens = text.split(/\s+/).filter(Boolean).map(function (t) { return norm(t) || t; });
          if (bring) {
            allCards.setAttribute('aria-pressed', String(!masterOnly));
            missingCards.setAttribute('aria-pressed', String(masterOnly));
            note.textContent = masterOnly ? 'Only cards missing from my master sets.' : NEED_LINE;
          }
          syncRarities();
          var se = setSel.value, ra = selected.size, co = colourSel.value;
          var grade = conditionSel.value;
          var active = Number(!!se) + ra + Number(!!co) + Number(!!grade);
          filters.textContent = active ? 'Filters (' + active + ')' : 'Filters';
          var list = items.filter(function (c) {
            if (masterOnly && !c.masterNeeded) return false;
            if (deck && !deck.has(c.code)) return false;
            if (grade && grade !== c.condition) return false;
            if (se && c.set !== se) return false;
            if (ra && !selected.has(c.rarity)) return false;
            if (co && c.colour !== co) return false;
            return matches(c, text, ntext, tokens);
          });
          list.sort(sorter(sortSel.value));
          count.textContent = list.length + ' of ' + items.length + ' cards';
          clear.className = 'dct-clr' + (masterOnly || deck || text || se || ra || co || grade ? '' : ' dct-hide');
          while (grid.firstChild) grid.removeChild(grid.firstChild);
          current = list; shown = 0; box.scrollTop = 0;
          fill();
          box.className = 'dct-sc' + (list.length ? '' : ' dct-hide');
          empty.textContent = deck && !text && !se && !ra && !co && !grade ? 'None of the cards in this deck are available right now.' : 'No card matches. Clear the filters to see everything.';
          empty.className = 'dct-msg' + (list.length ? ' dct-hide' : '');
          refreshBar();
        }
        q.addEventListener('input', render);
        [setSel, colourSel, sortSel].forEach(function (n) { n.addEventListener('change', render); });
        conditionSel.addEventListener('change', function () {
          render();
          if (deck) tools.summarize();
        });
        clear.addEventListener('click', function () {
          conditionSel.value = '';
          masterOnly = false;
          q.value = ''; setSel.value = ''; selected.clear(); colourSel.value = '';
          if (deck) { deck = null; tools.clearDeck(); }
          render();
        });
        function setDeck(map) {
          if (!map && !deck) return;
          if (map && !deck) { q.value = ''; setSel.value = ''; selected.clear(); colourSel.value = ''; }
          deck = map;
          render();
        }
        return { render: render, condition: () => conditionSel.value, setDeck: setDeck, clearAll: function () { Array.prototype.forEach.call(grid.children, refreshTile); }, refresh: function () { Array.prototype.forEach.call(grid.children, refreshTile); } };
      }

      if (!shared) panes.take = makePane('take', cards, takeHost);
      function showTab(which) {
        var n = which === 'need';
        if (n && !panes.bring) { panes.bring = makePane('bring', need, needHost); panes.bring.render(); } // built the first time it is opened
        takeHost.className = n ? 'dct-hide' : '';
        needHost.className = n ? '' : 'dct-hide';
        takeTab.setAttribute('aria-selected', n ? 'false' : 'true'); needTab.setAttribute('aria-selected', n ? 'true' : 'false');
        takeTab.tabIndex = n ? -1 : 0; needTab.tabIndex = n ? 0 : -1;
      }
      if (hasNeed) {
        takeTab.addEventListener('click', function () { showTab('take'); });
        needTab.addEventListener('click', function () { showTab('need'); });
        tabs.addEventListener('keydown', function (e) {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          var toNeed = e.key === 'ArrowRight';
          showTab(toNeed ? 'need' : 'take');
          (toNeed ? needTab : takeTab).focus();
        });
        showTab('take');
      }

      clearPicks.addEventListener('click', function () {
        if (isOff(clearPicks)) return;
        // the panes keep their own reference to the pick maps: empty them in place
        [picks.take, picks.bring].forEach(function (m) { Object.keys(m).forEach(function (k) { delete m[k]; }); });
        Object.keys(panes).forEach(function (k) { panes[k].clearAll(); });
        setNote('');
        refreshBar();
      });

      printBtn.addEventListener('click', function () {
        if (isOff(printBtn)) return;
        // Open the window now, inside the click, so the browser does not take it for a pop-up.
        var w = null;
        try { w = window.open('', '_blank'); } catch (e) { w = null; }
        if (!w) { setNote('Your browser blocked the print window. Allow pop-ups for this site, or use Download.'); return; }
        setNote('');
        try { printSheet(w, TITLE, pickRows('take'), pickRows('bring'), new Date(), picks.cash); } catch (e) { try { w.close(); } catch (e2) {} setNote('The pick sheet could not be made. Try Download instead.'); }
      });
      dlBtn.addEventListener('click', function () {
        if (isOff(dlBtn)) return;
        var d = new Date();
        var pages;
        try { pages = pngPages(TITLE, pickRows('take'), pickRows('bring'), d, picks.cash); } catch (e) { setNote('The pick sheet could not be made.'); return; }
        setNote('');
        var base = 'trade-pick-sheet-' + fileStamp(d);
        pages.forEach(function (cv, i) {
          setTimeout(function () {
            cv.toBlob(function (blob) {
              if (!blob) return;
              var url = URL.createObjectURL(blob);
              var a = document.createElement('a');
              a.href = url;
              a.download = base + (pages.length > 1 ? '-p' + (i + 1) : '') + '.png';
              a.style.display = 'none';
              root.appendChild(a);
              a.click();
              root.removeChild(a);
              setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
            }, 'image/png');
          }, i * 500);
        });
      });

      const tools = tradeTools({listWrap, bar, cards, need, picks, BRING_MAX, rarityRank, RARITIES, el, pickRows, condition: () => panes.take.condition(), refresh() {
        Object.values(panes).forEach(pane => pane.refresh());
        refreshBar();
      }, filterDeck(map) {
        // show the tab first: a hidden grid has no height to fill against
        if (map && hasNeed) showTab('take');
        panes.take.setDeck(map);
      }});
      if (shared) return { render: renderRequest };
      // Keep the same review and controls when a phone rotates or changes width.
      const mobile = matchMedia('(max-width: 640px)');
      const review = listWrap.querySelector('.pick-review');
      const deckTools = listWrap.querySelector('.pick-deck');
      const back = el('button', 'dct-back', 'Back to cards ↑');
      back.type = 'button';
      back.onclick = function () {
        const target = tabs || takeHost;
        target.scrollIntoView({block:'start'});
        (target.querySelector('[aria-selected=true]') || takeHost.querySelector('input')).focus({preventScroll:true});
      };
      reviewButton.onclick = function () {
        review.open = true;
        review.querySelector('summary').focus({preventScroll:true});
        review.scrollIntoView({block:'start'});
      };
      function placeReview() {
        if (mobile.matches) {
          bar.prepend(review, back);
        } else {
          back.remove();
          deckTools.before(review);
        }
      }
      placeReview();
      mobile.addEventListener('change', placeReview);
      return { render: function () { panes.take.render(); if (panes.bring) panes.bring.render(); refreshBar(); } };
    }

    if (!SRC || !srcOk(SRC)) {
      showLoading(false);
      msg.textContent = 'The trade list is not set up yet.';
      return;
    }
    attempt();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
