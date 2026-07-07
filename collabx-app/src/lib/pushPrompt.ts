// Shared push-prompt snooze logic — used by feed card and PushNudge banner

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000
const SNOOZE_KEY = 'cx_push_prompt_snoozed_at'

export function snoozePushPrompt(): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(SNOOZE_KEY, Date.now().toString())
}

export function shouldShowPushPrompt(): boolean {
  if (typeof window === 'undefined') return false
  if (typeof Notification === 'undefined') return false
  if (Notification.permission !== 'default') return false
  const ts = localStorage.getItem(SNOOZE_KEY)
  if (!ts) return true
  return Date.now() - parseInt(ts, 10) >= THREE_DAYS_MS
}
