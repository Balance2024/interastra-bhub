// Balance Hub entry for the privacy page (18 Dec 2026).
await ((globalThis as any).__bhReady ?? Promise.resolve())
await import('./privacy.ts')
export {}
