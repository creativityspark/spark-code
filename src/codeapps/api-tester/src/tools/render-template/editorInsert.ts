export function insertSnippet(value: string, start: number, end: number, snippet: string) {
  const from = Math.max(0, Math.min(start, value.length))
  const to = Math.max(from, Math.min(end, value.length))
  return { value: value.slice(0, from) + snippet + value.slice(to), cursor: from + snippet.length }
}

/**
 * Replaces the editor selection with `snippet`, keeping focus and the remaining text. Uses the
 * browser's insertText command where available so the change joins the native undo stack.
 */
export function insertIntoEditor(editor: HTMLTextAreaElement, snippet: string) {
  const { selectionStart, selectionEnd } = editor
  editor.focus()
  editor.setSelectionRange(selectionStart, selectionEnd)
  if (document.execCommand('insertText', false, snippet)) return
  editor.setRangeText(snippet, selectionStart, selectionEnd, 'end')
  editor.dispatchEvent(new Event('input', { bubbles: true }))
}
