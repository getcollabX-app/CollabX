import { returnTimer } from '@/lib/returnTimer' // TEMP TIMING
import { reportQtTimeout, getClientGeneration } from '@/lib/supabase' // TEMP TIMING FIX 2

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
  const callGen = getClientGeneration()  // TEMP TIMING FIX 2a: capture gen at call time
  const ms = typeof msOrOp === 'number' ? msOrOp : 6000
  const label = (typeof msOrOp === 'string' ? msOrOp : op) ?? 'unknown'
  return Promise.race([
    Promise.resolve(builder),
    new Promise<never>((_, rej) =>
      setTimeout(() => {
        returnTimer.mark('qt-timeout', { op: label, ms }) // TEMP TIMING
        reportQtTimeout(label, callGen) // TEMP TIMING FIX 2
        rej(new Error('query-timeout'))
      }, ms)),
  ])
}
