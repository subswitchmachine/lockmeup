import { laplacianVariance, toGrayscale } from './imageMetrics'

// Per-tile sample resolution (px) and the Laplacian-variance floor below which a
// tile counts as "flat" (near-uniform). A solid tile scores ≈0; textured tiles
// score well above this. Tuned by eye on 0–255 luma.
const SAMPLE = 12
const FLAT_VARIANCE_THRESHOLD = 40

/**
 * Detect near-uniform tiles by stretching the image across a cols×rows grid of
 * small sample blocks and measuring each block's Laplacian variance. Returns an
 * all-false array if pixel access is unavailable (e.g. a tainted canvas).
 * Shared by the picture puzzles that hint at tiles too plain to place by eye.
 */
export function detectFlatTiles(img: HTMLImageElement, cols: number, rows: number): boolean[] {
  const flat = new Array(cols * rows).fill(false)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = cols * SAMPLE
    canvas.height = rows * SAMPLE
    const ctx = canvas.getContext('2d')
    if (!ctx) return flat
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    for (let tr = 0; tr < rows; tr++) {
      for (let tc = 0; tc < cols; tc++) {
        const region = ctx.getImageData(tc * SAMPLE, tr * SAMPLE, SAMPLE, SAMPLE)
        const variance = laplacianVariance(toGrayscale(region))
        flat[tr * cols + tc] = variance < FLAT_VARIANCE_THRESHOLD
      }
    }
  } catch {
    return new Array(cols * rows).fill(false)
  }
  return flat
}
