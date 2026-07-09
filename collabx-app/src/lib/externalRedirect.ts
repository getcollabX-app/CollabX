// The only sanctioned way to navigate outside the app.
// Sets cx_ext_redirect so the pageshow handler knows to reload on bfcache restore.
export function goExternal(url: string): void {
  sessionStorage.setItem('cx_ext_redirect', '1')
  window.location.href = url
}
