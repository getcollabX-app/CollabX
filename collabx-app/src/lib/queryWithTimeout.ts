// Wraps any supabase query with a hard timeout so a dead/stale client never
// leaves the UI hanging indefinitely.
//   qt(builder)                 — ms=6000
//   qt(builder, 3000)           — ms=3000
//   qt(builder, 3000, 'label')  — ms=3000, named for debugging
export async function qt<T>(
  builder: PromiseLike<T>,
  msOrOp?: number | string,
  op?: string,
): Promise<T> {
  const ms = typeof msOrOp === 'number' ? msOrOp : 6000
  const label = (typeof msOrOp === 'string' ? msOrOp : op) ?? 'unknown'
  return Promise.race([
    Promise.resolve(builder),
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error(`query-timeout:${label}`)), ms)),
  ])
}
