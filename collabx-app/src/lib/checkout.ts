import { goExternal } from './externalRedirect'

export async function startCheckout({
  type,
  referenceId,
  amountCents,
  quantity,
  description,
  returnPath,
  userId,
}: {
  type: 'booking' | 'boost_credits' | 'content_access'
  referenceId: string
  amountCents: number
  quantity?: number
  description: string
  returnPath: string
  userId: string
}): Promise<void> {
  const res = await fetch('/api/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, referenceId, amountCents, quantity, description, returnPath, userId }),
  })
  const json = await res.json()
  if (!res.ok || !json.url) throw new Error(json.error ?? 'Checkout failed')
  goExternal(json.url)
}
