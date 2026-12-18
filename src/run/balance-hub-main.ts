// Balance Hub entry for Saturn Run (18 Dec 2026).
// The orbit check reads the saved Solar System flight as soon as this module loads, so wait for the cloud restore first.
await ((globalThis as any).__bhReady ?? Promise.resolve())
await import('./main.ts')
export {}
