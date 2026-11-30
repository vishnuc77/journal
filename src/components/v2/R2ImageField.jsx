import { useEffect, useRef, useState } from 'react'
import { Clipboard, ImagePlus, Loader2, X } from 'lucide-react'
import { deleteR2Images, resolveR2ImageUrls, uploadScreenshotToR2 } from '../../lib/v2/r2Client'

export default function R2ImageField({
  label,
  keys = [],
  scope = 'trade',
  tradeDay,
  maxImages = 5,
  onChange,
}) {
  const inputRef = useRef(null)
  const [urlMap, setUrlMap] = useState({})
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const [lightboxUrl, setLightboxUrl] = useState(null)

  const safeKeys = Array.isArray(keys) ? keys : []

  useEffect(() => {
    let cancelled = false
    if (!safeKeys.length) return
    resolveR2ImageUrls(safeKeys)
      .then((urls) => {
        if (!cancelled) setUrlMap((prev) => ({ ...prev, ...urls }))
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load screenshot URLs')
      })
    return () => {
      cancelled = true
    }
  }, [safeKeys.join('|')])

  async function processFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type.startsWith('image/'))
    if (!files.length) return
    const remaining = maxImages - safeKeys.length
    if (remaining <= 0) return

    const batch = files.slice(0, remaining)
    setUploading(true)
    setError('')
    try {
      const uploadedKeys = []
      for (const file of batch) {
        const key = await uploadScreenshotToR2({ file, scope, tradeDay })
        uploadedKeys.push(key)
      }
      const nextKeys = [...safeKeys, ...uploadedKeys]
      onChange(nextKeys)
      const freshUrls = await resolveR2ImageUrls(uploadedKeys)
      setUrlMap((prev) => ({ ...prev, ...freshUrls }))
    } catch (err) {
      setError(err.message || 'Screenshot upload failed')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function handlePaste(e) {
    const items = Array.from(e.clipboardData?.items || [])
    const imageFiles = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean)
    if (imageFiles.length) {
      e.preventDefault()
      processFiles(imageFiles)
    }
  }

  async function handleClipboardButtonClick() {
    if (!navigator.clipboard?.read) {
      setError('Click inside the box and press Cmd+V / Ctrl+V to paste.')
      return
    }
    try {
      setError('')
      const items = await navigator.clipboard.read()
      const files = []
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'))
        if (imgType) {
          const blob = await item.getType(imgType)
          files.push(new File([blob], 'clipboard.png', { type: imgType }))
        }
      }
      if (!files.length) {
        setError('No image found in clipboard.')
        return
      }
      await processFiles(files)
    } catch {
      setError('Focus this box and press Cmd+V / Ctrl+V to paste.')
    }
  }

  async function handleRemove(index) {
    const removedKey = safeKeys[index]
    const next = safeKeys.filter((_, i) => i !== index)
    onChange(next)
    if (removedKey) {
      try {
        await deleteR2Images([removedKey])
      } catch (err) {
        console.warn('Failed to delete R2 object:', err)
      }
    }
  }

  return (
    <div className="v2-field">
      <label>
        <span>
          {label} ({safeKeys.length}/{maxImages})
        </span>
        <span className="v2-hint">WebP 0.75 · R2 private</span>
      </label>

      <div
        className={`v2-dropzone ${dragOver ? 'active' : ''}`}
        tabIndex={0}
        onPaste={handlePaste}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          processFiles(e.dataTransfer.files)
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="v2-btn v2-btn-sm"
            disabled={uploading || safeKeys.length >= maxImages}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Loader2 size={14} /> : <ImagePlus size={14} />}
            <span>{uploading ? 'Compressing & uploading…' : 'Browse / Drop'}</span>
          </button>

          <button
            type="button"
            className="v2-btn v2-btn-sm"
            disabled={uploading || safeKeys.length >= maxImages}
            onClick={handleClipboardButtonClick}
            title="Paste screenshot from clipboard"
          >
            <Clipboard size={14} />
            <span>Paste (Cmd+V)</span>
          </button>

          <span className="v2-hint">Click box &amp; press Cmd+V to paste here</span>
        </div>

        {safeKeys.length > 0 && (
          <div className="v2-thumb-grid">
            {safeKeys.map((key, idx) => {
              const src = urlMap[key]
              return (
                <div className="v2-thumb" key={key}>
                  {src ? (
                    <img
                      src={src}
                      alt={`${label} ${idx + 1}`}
                      onClick={() => setLightboxUrl(src)}
                    />
                  ) : (
                    <div
                      style={{
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                      }}
                      className="v2-muted"
                    >
                      Loading…
                    </div>
                  )}
                  <button
                    type="button"
                    className="v2-thumb-remove"
                    onClick={() => handleRemove(idx)}
                    title="Remove & delete from R2"
                  >
                    <X size={13} />
                  </button>
                </div>
              )
            })}
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => processFiles(e.target.files)}
        />
      </div>

      {error && <span className="v2-short v2-hint">{error}</span>}

      {lightboxUrl && (
        <div className="v2-lightbox" onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="Screenshot preview" />
        </div>
      )}
    </div>
  )
}
