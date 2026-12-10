import { useState } from 'react'

/**
 * A list of short entries typed one by one (Enter or comma adds the entry, × removes it).
 * `value` is an array of strings.
 */
export default function TagInput({ value = [], onChange, placeholder, disabled = false, id }) {
  const [text, setText] = useState('')

  const add = (raw = text) => {
    const entry = raw.trim()
    if (entry && !value.includes(entry)) onChange([...value, entry])
    setText('')
  }

  return (
    <div className="form-control d-flex flex-wrap gap-1 align-items-center" style={{ minHeight: 38 }}>
      {value.map(tag => (
        <span key={tag} className="badge bg-success-subtle text-success-emphasis d-inline-flex align-items-center">
          {tag}
          {!disabled && (
            <button type="button" className="btn-close ms-1" style={{ fontSize: '0.55em' }} aria-label={`× ${tag}`}
              onClick={() => onChange(value.filter(v => v !== tag))} />
          )}
        </span>
      ))}
      {!disabled && (
        <input id={id} className="border-0 flex-grow-1" style={{ outline: 'none', minWidth: 140 }} value={text} placeholder={placeholder}
          onChange={e => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setText(e.target.value))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
          onBlur={() => add()} />
      )}
    </div>
  )
}
