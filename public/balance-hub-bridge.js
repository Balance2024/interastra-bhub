/* Balance Hub SDK bridge for Interastra (18 Dec 2026).
   The Balance SDK only syncs ONE localStorage key, save_<planetId>. Interastra keeps its progress in several of its
   own keys, so this bridge:
     1. reads the planet id from the Hub play address /api/play-load/<system>/<planet>/play/...
        (falls back to 'interastra' when the page is not served by the Hub),
     2. loads nothing itself: the SDK script tag is in the page. It calls BalanceSDK.init({planetId}) and waits for
        the returned promise (the SDK resolves it when the cloud save is restored, or after 4 s),
     3. copies the cloud bundle back into Interastra's own keys BEFORE the game modules start,
     4. keeps save_<planetId> updated with Interastra's progress keys, so the SDK uploads them.
   Interastra's world packages in IndexedDB ('interastra-worlds') are NOT included (cloud saves are limited to
   1,000,000 characters). Classic script, loaded after the SDK tag and before the page's module scripts. */
(function () {
  'use strict';
  var SDK_WAIT_MS = 6000;      // SDK script missing or blocked: carry on without cloud saves
  var POLL_MS = 2000;
  var MAX_BUNDLE_CHARS = 900000; // stay under the Hub's 1,000,000 character limit

  // Progress keys that follow the player.
  var EXACT = [
    'space-explorer.flight.2',        // main Solar System journey (includes sound, lights, quality settings)
    'interastra.wormhole.sol.1',      // Solar System departure checkpoint used for wormhole recovery
    'interastra.run.survival.1',      // Saturn Run best
    'interastra.run.ghost.6',         // Saturn Run ghost
    'interastra.run.ghostOn',
    'interastra.run.mute',
    'interastra.moonshot.1.distance',
    'interastra.circuit.1.best',
    'interastra.earthlight.1.best',
    'interastra.rally.silent',
    'interastra.support.seen'
  ];
  var PREFIX = ['interastra.preview.1.']; // preview world journeys
  // Not synced: 'interastra.recovery.*' (local rescue copies), 'space-explorer.pilot' / 'interastra.owner.*'
  // (which tab controls the flight), 'interastra.analytics.off' (analytics removed), SDK keys.

  function planetIdFromUrl() {
    var m = /^\/api\/play-load\/[^\/]+\/([^\/]+)\/play(?:\/|$)/.exec(location.pathname);
    if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
    return 'interastra';
  }
  var planetId = planetIdFromUrl();
  var SAVE = 'save_' + planetId;
  var META = 'balance_hub_meta_' + planetId; // local only: what was last synced and when

  function isProgressKey(k) {
    if (EXACT.indexOf(k) >= 0) return true;
    for (var i = 0; i < PREFIX.length; i++) if (k.indexOf(PREFIX[i]) === 0) return true;
    return false;
  }
  function readLocal() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && isProgressKey(k)) { var v = localStorage.getItem(k); if (v !== null) out[k] = v; }
      }
    } catch (e) {}
    return out;
  }
  function readJson(key) { try { var r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function writeJson(key, obj) { try { localStorage.setItem(key, JSON.stringify(obj)); return true; } catch (e) { return false; } }
  function sameKeys(a, b) {
    var ka = Object.keys(a || {}).sort(), kb = Object.keys(b || {}).sort();
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < ka.length; i++) if (ka[i] !== kb[i] || a[ka[i]] !== b[kb[i]]) return false;
    return true;
  }
  function bundleOf(raw) {
    // save_<planetId> holds JSON text of our bundle: {balanceHubBundle:1, savedAt, keys:{...}}
    if (!raw) return null;
    var b = raw;
    if (typeof raw === 'string') { try { b = JSON.parse(raw); } catch (e) { return null; } }
    if (!b || typeof b !== 'object' || b.balanceHubBundle !== 1 || !b.keys || typeof b.keys !== 'object') return null;
    return b;
  }
  function makeBundle(keys, savedAt) { return { balanceHubBundle: 1, savedAt: savedAt, keys: keys }; }

  var meta = readJson(META) || {};
  var started = false;

  function applyStartup() {
    var cloudRaw = null;
    try { cloudRaw = localStorage.getItem(SAVE); } catch (e) {}
    var cloud = bundleOf(cloudRaw);
    var local = readLocal();
    var localEmpty = Object.keys(local).length === 0;
    var synced = meta.syncedKeys || null; // progress keys as last written to / read from the bundle on this browser
    if (cloud) {
      var cloudKeys = {};
      Object.keys(cloud.keys).forEach(function (k) { if (isProgressKey(k) && typeof cloud.keys[k] === 'string') cloudKeys[k] = cloud.keys[k]; });
      var cloudEmpty = Object.keys(cloudKeys).length === 0;
      var localChangedSinceSync = synced ? !sameKeys(local, synced) : !localEmpty;
      // Use the cloud copy when this browser has no progress, or when nothing changed here since the last sync.
      // If this browser changed progress that has not reached the bundle yet, keep the local progress.
      if (!cloudEmpty && (localEmpty || !localChangedSinceSync)) {
        try {
          Object.keys(local).forEach(function (k) { if (!(k in cloudKeys)) localStorage.removeItem(k); });
          Object.keys(cloudKeys).forEach(function (k) { if (local[k] !== cloudKeys[k]) localStorage.setItem(k, cloudKeys[k]); });
        } catch (e) {}
        meta.syncedKeys = cloudKeys;
        meta.savedAt = cloud.savedAt || Date.now();
        writeJson(META, meta);
        return;
      }
    }
    // No usable cloud bundle (or local progress is newer): keep local progress and publish it to the bundle.
    publish(true);
  }

  function publish(force) {
    var local = readLocal();
    if (!force && meta.syncedKeys && sameKeys(local, meta.syncedKeys)) return;
    var existing = null;
    try { existing = bundleOf(localStorage.getItem(SAVE)); } catch (e) {}
    if (Object.keys(local).length === 0 && existing && Object.keys(existing.keys || {}).length > 0 && !started) return; // never replace a real bundle with nothing at startup
    var now = Date.now();
    var bundle = makeBundle(local, now);
    var text = JSON.stringify(bundle);
    if (text.length > MAX_BUNDLE_CHARS) { console.warn('[Balance Hub] Interastra progress is too large for the cloud save; kept locally only.'); return; }
    try { localStorage.setItem(SAVE, text); } catch (e) { return; }
    meta.syncedKeys = local;
    meta.savedAt = now;
    writeJson(META, meta);
  }

  function waitForSdk() {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function poll() {
        if (window.BalanceSDK && typeof window.BalanceSDK.init === 'function') return resolve(window.BalanceSDK);
        if (Date.now() - t0 >= SDK_WAIT_MS) return resolve(null);
        setTimeout(poll, 50);
      })();
    });
  }

  globalThis.__bhReady = waitForSdk().then(function (sdk) {
    if (!sdk) { console.info('[Balance Hub] Balance SDK not available; Interastra runs with local saves only.'); return { ok: false }; }
    return Promise.resolve(sdk.init({ planetId: planetId })).catch(function () { return { ok: false }; });
  }).then(function (r) {
    applyStartup();
    started = true;
    setInterval(function () { publish(false); }, POLL_MS);
    window.addEventListener('pagehide', function () { publish(false); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') publish(false); });
    globalThis.__bhBridge = { planetId: planetId, saveKey: SAVE, publish: publish, initResult: r };
    return r;
  }).catch(function () { started = true; return { ok: false }; });
})();
