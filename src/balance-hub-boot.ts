// Balance Hub entry for the home and /play/ pages (18 Dec 2026).
// Waits for the Balance SDK bridge (cloud restore, up to the SDK's 4 s) before Interastra reads its saves.
await ((globalThis as any).__bhReady ?? Promise.resolve())
await import('./boot.ts')
export {}
