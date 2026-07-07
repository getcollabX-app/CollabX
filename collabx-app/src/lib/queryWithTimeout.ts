export async function qt<T>(builder: PromiseLike<T>, ms = 6000): Promise<T> {
  return Promise.race([
    Promise.resolve(builder),
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error('query-timeout')), ms)),
  ])
}
