import { returnTimer } from '@/lib/returnTimer' // TEMP TIMING

export async function qt<T>(builder: PromiseLike<T>, ms = 6000, op?: string): Promise<T> {
  return Promise.race([
    Promise.resolve(builder),
    new Promise<never>((_, rej) =>
      setTimeout(() => {
        returnTimer.mark('qt-timeout', { op: op ?? 'unknown', ms }) // TEMP TIMING
        rej(new Error('query-timeout'))
      }, ms)),
  ])
}
