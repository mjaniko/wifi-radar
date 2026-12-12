/** A small ⓘ that explains a value on hover or keyboard focus. */
export function Hint({ text, align = 'left' }: { text: string; align?: 'left' | 'right' }) {
  return (
    <button type="button" className={`hint${align === 'right' ? ' r' : ''}`} aria-label={text} data-tip={text}>
      i
    </button>
  )
}
