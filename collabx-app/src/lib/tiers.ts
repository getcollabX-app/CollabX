export function getTier(spend: number): string {
  if (spend >= 5000) return 'Obsidian'
  if (spend >= 2000) return 'Black'
  if (spend >= 500) return 'Platinum'
  if (spend >= 100) return 'Gold'
  return 'Member'
}

export function getTierColor(tier: string): string {
  switch (tier) {
    case 'Obsidian': return '#1a1a2e'
    case 'Black': return '#1C1C1C'
    case 'Platinum': return '#94a3b8'
    case 'Gold': return '#D4A853'
    default: return 'var(--text-muted)'
  }
}

export function getTierTextColor(tier: string): string {
  switch (tier) {
    case 'Obsidian': return '#c084fc'
    case 'Black': return '#e2e8f0'
    case 'Platinum': return '#1e293b'
    case 'Gold': return '#78350f'
    default: return 'var(--text-muted)'
  }
}

export const TIER_THRESHOLDS = {
  Gold: 100, Platinum: 500, Black: 2000, Obsidian: 5000,
}

export function getNextTier(spend: number): string | null {
  if (spend < 100) return 'Gold'
  if (spend < 500) return 'Platinum'
  if (spend < 2000) return 'Black'
  if (spend < 5000) return 'Obsidian'
  return null
}

export function getNextTierThreshold(spend: number): number | null {
  if (spend < 100) return 100
  if (spend < 500) return 500
  if (spend < 2000) return 2000
  if (spend < 5000) return 5000
  return null
}

// -- SQL to run in Supabase SQL Editor --
// CREATE OR REPLACE FUNCTION increment_lifetime_spend(user_id uuid, amount numeric)
// RETURNS void AS $$
// BEGIN
//   UPDATE profiles
//   SET lifetime_spend = COALESCE(lifetime_spend, 0) + amount
//   WHERE id = user_id;
// END;
// $$ LANGUAGE plpgsql SECURITY DEFINER;
