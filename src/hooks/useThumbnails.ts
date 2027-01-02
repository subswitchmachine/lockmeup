import { useEffect, useState } from 'react'
import { imageUrl } from '../lib/puzzleImages'

/** Side of a wheel thumbnail in pixels: enough for a cell on a dense screen. */
const THUMB_PX = 384
const NO_THUMBS: Record<string, string> = {}

/**
 * Small square copies of the wheel images, so a spin moves light textures and
 * not dozens of full-size photos. Made one at a time; until a copy is ready,
 * or if one can't be made, the wheel shows the original.
 */
export function useThumbnails(imageIds: string[]): Record<string, string> {
  const key = imageIds.join('\n')
  const [made, setMade] = useState<{ key: string; urls: Record<string, string> }>({
    key,
    urls: NO_THUMBS,
  })

  useEffect(() => {
    let cancelled = false
    const created: string[] = []
    const run = async () => {
      for (const id of new Set(key.split('\n'))) {
        let url: string
        try {
          url = await makeThumbnail(imageUrl(id))
        } catch {
          continue // keep the original for this image
        }
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        created.push(url)
        setMade((prev) => ({ key, urls: { ...(prev.key === key ? prev.urls : NO_THUMBS), [id]: url } }))
      }
    }
    void run()
    return () => {
      cancelled = true
      created.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [key])

  return made.key === key ? made.urls : NO_THUMBS
}

function makeThumbnail(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const side = Math.min(img.naturalWidth, img.naturalHeight)
        const canvas = document.createElement('canvas')
        canvas.width = THUMB_PX
        canvas.height = THUMB_PX
        const ctx = canvas.getContext('2d')
        if (!side || !ctx) throw new Error('cannot draw thumbnail')
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, THUMB_PX, THUMB_PX)
        ctx.imageSmoothingQuality = 'high'
        // The same crop as the CSS on the original: centred, toward the top.
        const sx = (img.naturalWidth - side) / 2
        const sy = (img.naturalHeight - side) * 0.25
        ctx.drawImage(img, sx, sy, side, side, 0, 0, THUMB_PX, THUMB_PX)
        canvas.toBlob(
          (blob) => (blob ? resolve(URL.createObjectURL(blob)) : reject(new Error('no thumbnail'))),
          'image/jpeg',
          0.85,
        )
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    }
    img.onerror = () => reject(new Error('image failed to load'))
    img.src = src
  })
}
