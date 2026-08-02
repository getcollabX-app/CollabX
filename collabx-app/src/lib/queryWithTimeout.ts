// Wraps any supabase query with a hard timeout so a dead/stale client never
// leaves the UI hanging indefinitely.
//   qt(builder)                 — ms=3000
//   qt(builder, 1000)           — ms=1000
//   qt(builder, 1000, 'label')  — ms=1000, named for debugging
export async function qt<T>(
  builder: PromiseLike<T>,
  msOrOp?: number | string,
  op?: string,
): Promise<T> {
  const ms = typeof msOrOp === 'number' ? msOrOp : 3000
  const label = (typeof msOrOp === 'string' ? msOrOp : op) ?? 'unknown'
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      Promise.resolve(builder),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error(`query-timeout:${label}`)), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}
