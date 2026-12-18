/* Balance Hub path shim for Interastra (Balance Hub planet build, 18 Dec 2026).
   Interastra asks for files from the site root (/maps/, /worlds/, /creator/, ...). The Hub serves a planet from
   /api/play-load/<system>/<planet>/play/, and only /assets/ is mapped back to the planet there. This script runs
   before any other script and sends those root paths into the planet folder. Outside the Hub (served at a site
   root) it maps them to the folder that holds index.html, so the build also works from a subfolder.
   Classic script, loaded first in <head> of every page. */
(function () {
  'use strict';
  var p = location.pathname, k = p.indexOf('/api/play-load/'), ROOT;
  if (k >= 0) {
    var j = p.indexOf('/play/', k + '/api/play-load/'.length);
    ROOT = j >= 0 ? p.slice(0, j + 6) : p.replace(/[^\/]*$/, '');
  } else {
    ROOT = p.replace(/[^\/]*$/, '');
    ROOT = ROOT.replace(/(play|creator|privacy|moon-rally|saturn-run)\/$/, '');
  }
  globalThis.__bhRoot = ROOT;
  var DIRS = ['maps/', 'views/', 'worlds/', 'downloads/', 'flights/', 'portraits/', 'comparisons/', 'assets/', 'development/'];
  var FILES = ['insignia.svg', 'credits.txt', 'prompts.txt', 'LICENSE'];
  var PAGES = { '': 'index.html', 'index.html': 'index.html', 'play/': 'play/index.html', 'creator/': 'creator/index.html',
    'privacy/': 'privacy/index.html', 'moon-rally/': 'moon-rally/index.html', 'saturn-run/': 'saturn-run/index.html' };
  function fix(u) {
    if (typeof u !== 'string' || u.charAt(0) !== '/' || u.charAt(1) === '/') return u;
    var h = u.search(/[?#]/), path = h < 0 ? u : u.slice(0, h), rest = h < 0 ? '' : u.slice(h), s = path.slice(1);
    if (Object.prototype.hasOwnProperty.call(PAGES, s)) return ROOT + PAGES[s] + rest;
    if (FILES.indexOf(s) >= 0) return ROOT + s + rest;
    for (var i = 0; i < DIRS.length; i++) if (s.indexOf(DIRS[i]) === 0) return ROOT + s + rest;
    return u; // /sdk/, /api/ and anything else stays as it is
  }
  globalThis.__bhFix = fix;
  function fixAny(u) {
    if (typeof u === 'string') return fix(u);
    if (typeof URL !== 'undefined' && u instanceof URL) {
      if (u.origin !== location.origin) return u;
      var f = fix(u.pathname + u.search + u.hash);
      return f === u.pathname + u.search + u.hash ? u : new URL(f, location.origin);
    }
    return u;
  }
  var of = window.fetch;
  if (of) window.fetch = function (input, init) {
    if (typeof input === 'string') input = fix(input);
    else if (typeof URL !== 'undefined' && input instanceof URL) input = fixAny(input);
    else if (typeof Request !== 'undefined' && input instanceof Request) {
      var ru = new URL(input.url);
      if (ru.origin === location.origin) { var f = fix(ru.pathname + ru.search + ru.hash); if (f !== ru.pathname + ru.search + ru.hash) input = new Request(new URL(f, location.origin), input); }
    }
    return of.call(this, input, init);
  };
  var oo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { arguments[1] = fixAny(u); return oo.apply(this, arguments); };
  function patchProp(proto, prop) {
    if (!proto) return;
    var d = Object.getOwnPropertyDescriptor(proto, prop);
    if (!d || !d.set) return;
    Object.defineProperty(proto, prop, { configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { d.set.call(this, typeof v === 'string' ? fix(v) : v); } });
  }
  patchProp(window.HTMLImageElement && HTMLImageElement.prototype, 'src');
  patchProp(window.HTMLMediaElement && HTMLMediaElement.prototype, 'src');
  patchProp(window.HTMLMediaElement && HTMLMediaElement.prototype, 'poster');
  patchProp(window.HTMLSourceElement && HTMLSourceElement.prototype, 'src');
  patchProp(window.HTMLLinkElement && HTMLLinkElement.prototype, 'href');
  patchProp(window.HTMLScriptElement && HTMLScriptElement.prototype, 'src');
  patchProp(window.HTMLAnchorElement && HTMLAnchorElement.prototype, 'href');
  patchProp(window.HTMLIFrameElement && HTMLIFrameElement.prototype, 'src');
  var sa = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (n, v) {
    var ln = String(n).toLowerCase();
    if ((ln === 'src' || ln === 'href' || ln === 'poster') && typeof v === 'string' && /^(img|link|script|audio|video|source|a|iframe)$/i.test(this.tagName)) v = fix(v);
    return sa.call(this, n, v);
  };
  function fixHtml(h) {
    if (typeof h !== 'string' || h.indexOf('/') < 0) return h;
    return h.replace(/(\s(?:src|href|poster)=)(["'])(\/[^"']*)\2/g, function (m, a, q, u) { return a + q + fix(u) + q; })
            .replace(/(\s(?:src|href|poster)=)(\/[^\s"'>]+)/g, function (m, a, u) { return a + fix(u); });
  }
  ['innerHTML', 'outerHTML'].forEach(function (prop) {
    var d = Object.getOwnPropertyDescriptor(Element.prototype, prop);
    if (d && d.set) Object.defineProperty(Element.prototype, prop, { configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { d.set.call(this, fixHtml(v)); } });
  });
  var iah = Element.prototype.insertAdjacentHTML;
  if (iah) Element.prototype.insertAdjacentHTML = function (pos, h) { return iah.call(this, pos, fixHtml(h)); };
  var OW = window.Worker;
  if (OW) {
    var W = function (u, o) { return new OW(fixAny(u), o); };
    W.prototype = OW.prototype;
    window.Worker = W;
  }
  try {
    var la = Location.prototype.assign, lr = Location.prototype.replace;
    Location.prototype.assign = function (u) { return la.call(this, fix(String(u))); };
    Location.prototype.replace = function (u) { return lr.call(this, fix(String(u))); };
  } catch (e) { /* read-only in some browsers: links are still fixed through the anchor href setter */ }
  // Links written straight into the HTML (for example the Creator download links, kept as /downloads/... so the
  // upstream test still finds them) are not seen by the setters above. Catch clicks and send them into the planet folder.
  function onLink(e) {
    if (e.defaultPrevented || (e.type === 'click' && e.button !== 0 && e.button !== 1) || (e.type === 'auxclick' && e.button !== 1)) return;
    var a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a) return;
    var raw = a.getAttribute('href');
    var fixed = fix(raw);
    if (fixed === raw) return;
    e.preventDefault();
    var url = new URL(fixed, location.href).href;
    if (a.hasAttribute('download')) {
      var d = document.createElement('a'); d.href = url; d.download = a.getAttribute('download') || ''; document.body.appendChild(d); d.click(); d.remove();
    } else if (a.target === '_blank' || e.button === 1 || e.ctrlKey || e.metaKey) {
      window.open(url, '_blank', 'noopener');
    } else {
      location.href = url;
    }
  }
  document.addEventListener('click', onLink, true);
  document.addEventListener('auxclick', onLink, true);
  // True on the home page (index.html at the planet root). Interastra checks location.pathname === '/' for this.
  globalThis.__bhHome = function () {
    var s = location.pathname, kk = s.indexOf('/api/play-load/');
    if (kk < 0) {
      var rel = s.slice(ROOT.length);
      return rel === '' || rel === 'index.html';
    }
    var jj = s.indexOf('/play/', kk + 15);
    var r = jj < 0 ? '' : s.slice(jj + 6);
    return r === '' || r === 'index.html';
  };
})();
