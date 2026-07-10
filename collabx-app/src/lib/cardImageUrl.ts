// Transforms Supabase Storage public URLs to the image render endpoint.
// Falls back to raw URL if the project doesn't support transforms (Pro feature).
// Call probeTransformSupport() once on app init with a sample URL.

let _supported: boolean | null = null

function toRenderUrl(url: string, w: number, fit: string): string {
  return url.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/') + `?width=${w}&quality=75&fit=${fit}`
}

// fit defaults to 'scale-down' (no cropping). Pass 'cover' where the container
// clips via CSS objectFit:cover so the transform matches pre-existing visual behavior.
export function cardImageUrl(url: string | null | undefined, w = 800, fit = 'scale-down'): string {
  if (!url) return url as string
  if (_supported === false) return url
  if (!url.includes('/storage/v1/object/public/')) return url
  return toRenderUrl(url, w, fit)
}

export function probeTransformSupport(sampleUrl: string): void {
  if (_supported !== null) return
  _supported = false // prevent duplicate probes
  fetch(toRenderUrl(sampleUrl, 100, 'scale-down'), { method: 'HEAD' })
    .then(res => {
      _supported = res.ok
      console.log('[cardImageUrl] transforms', _supported ? 'active' : 'unavailable (Supabase Pro feature)')
    })
    .catch(() => { _supported = false })
}
