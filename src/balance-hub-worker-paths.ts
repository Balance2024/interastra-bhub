// Balance Hub path shim for Interastra workers (18 Dec 2026).
// Workers have their own fetch, so the page shim does not reach them. A worker is loaded from
// <planet root>/assets/<name>.js (the page shim moves the worker URL there), so '../' is the planet root.
// Imported first by blueWorker.ts and reliefWorker.ts, the only workers that fetch '/maps/...'.
{
  const ROOT = new URL('../', self.location.href).pathname;
  const DIRS = ['maps/', 'views/', 'worlds/', 'assets/'];
  const originalFetch = self.fetch;
  self.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') {
      const s: string = input;
      if (s.charAt(0) === '/' && s.charAt(1) !== '/' && DIRS.some(d => s.slice(1).startsWith(d))) input = ROOT + s.slice(1);
    }
    return originalFetch.call(self, input, init);
  }) as typeof fetch;
}
export {};
