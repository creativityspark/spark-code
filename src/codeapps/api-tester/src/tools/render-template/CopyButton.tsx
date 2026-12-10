import { useEffect, useRef, useState } from 'react'

/** Copies in-memory text only; the outcome is announced next to the button. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [feedback, setFeedback] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => { clearTimeout(timer.current) }, [])

  const copy = async () => {
    clearTimeout(timer.current)
    try {
      if (!navigator.clipboard) throw new Error('Clipboard access is not available in this context.')
      await navigator.clipboard.writeText(text)
      setFeedback('Copied')
    } catch (error) {
      console.error(`Copy ${label} failed.`, error)
      setFeedback('Copy failed. Select the text and press Ctrl+C.')
    }
    timer.current = setTimeout(() => { setFeedback('') }, 4000)
  }

  return (
    <>
      <button type="button" className="button small" title={`Copy ${label}`} onClick={() => { void copy() }}>
        Copy
      </button>
      <span className="render-copy-feedback" role="status">{feedback}</span>
    </>
  )
}
