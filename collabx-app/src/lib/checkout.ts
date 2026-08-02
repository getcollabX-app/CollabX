import { goExternal } from './externalRedirect'
import { authenticatedPost } from './authenticatedApi'

export async function startCheckout({
  type,
  referenceId,
  amountCents,
  quantity,
  description,
  returnPath,
  userId,
}: {
  type: 'booking' | 'boost_credits'
  referenceId: string
  amountCents: number
  quantity?: number
  description: string
  returnPath: string
  userId: string
}): Promise<void> {
  const res = await authenticatedPost('/api/checkout', { type, referenceId, returnPath })
  const json = await res.json()
  if (!res.ok || !json.url) throw new Error(json.error ?? 'Checkout failed')
  goExternal(json.url)
}
