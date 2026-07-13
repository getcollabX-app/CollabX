// Overloaded for ergonomic labelling at call sites:
//   qt(builder)                 — ms=6000, no label
//   qt(builder, 'feed.reels')   — ms=6000, label='feed.reels'
//   qt(builder, 3000)           — ms=3000, no label
//   qt(builder, 3000, 'label')  — ms=3000, label='label'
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
