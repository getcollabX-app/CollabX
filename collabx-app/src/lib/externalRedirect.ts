// The only sanctioned way to navigate outside the app.
// Sets cx_ext_redirect so the pageshow handler knows to reload on bfcache restore.
export function goExternal(url: string): void {
  sessionStorage.setItem('cx_ext_redirect', '1')
  // Standalone PWAs get their own transitional browser chrome from the OS when
  // leaving the app's origin (e.g. iOS's "opening stripe.com" toolbar). That
  // chrome animates in immediately, before this page actually unloads, and can
  // briefly overlap the still-visible fixed bottom nav — read as the nav
  // "sliding" in that split second. Hide it now so there's nothing left on
  // screen for the OS transition to collide with.
  window.dispatchEvent(new Event('cx-external-nav'))
  window.location.href = url
}
