import { Upload } from 'tus-js-client'
import { supabase } from '@/lib/supabase'

export type StreamUploadResult = {
  uid: string
  videoUrl: string
  thumbnailUrl: string
}

export async function uploadVideoToStream(
  file: File,
  onProgress?: (percentage: number) => void,
): Promise<StreamUploadResult> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Not authenticated')

  return new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: '/api/stream/upload-url',
      metadata: {
        filename: file.name || 'reel.mp4',
        filetype: file.type || 'video/mp4',
      },
      chunkSize: 50 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      removeFingerprintOnSuccess: true,
      onBeforeRequest(request) {
        const requestUrl = new URL(request.getURL(), window.location.origin)
        if (requestUrl.origin === window.location.origin) {
          request.setHeader('Authorization', `Bearer ${token}`)
        }
      },
      onProgress(bytesUploaded, bytesTotal) {
        onProgress?.(bytesTotal > 0 ? Math.round((bytesUploaded / bytesTotal) * 100) : 0)
      },
      onError(error) {
        reject(new Error(error.message || 'Upload failed'))
      },
      onSuccess() {
        if (!upload.url) {
          reject(new Error('Upload completed without a video identifier'))
          return
        }
        const segments = new URL(upload.url).pathname.split('/').filter(Boolean)
        const uid = segments.at(-1)
        if (!uid) {
          reject(new Error('Upload completed without a video identifier'))
          return
        }
        resolve({
          uid,
          videoUrl: `https://videodelivery.net/${uid}/manifest/video.m3u8`,
          thumbnailUrl: `https://videodelivery.net/${uid}/thumbnails/thumbnail.jpg`,
        })
      },
    })
    upload.start()
  })
}
