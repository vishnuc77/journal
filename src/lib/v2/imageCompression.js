/**
 * Compresses an image File/Blob in the browser to WebP (default quality 0.75)
 * while preserving crisp chart legibility (max width 1920px).
 */
export async function compressImageToWebp(file, { maxWidth = 1920, quality = 0.75 } = {}) {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    ctx.drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result)
          else reject(new Error('WebP compression failed'))
        },
        'image/webp',
        quality
      )
    })

    return blob
  } finally {
    bitmap.close()
  }
}
