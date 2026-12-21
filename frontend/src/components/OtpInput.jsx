import { useState, useId, useRef } from 'react'
import { editOtp } from '../lib/otp'
export default function OtpInput({ value, onChange, label, invalid, pending }) {
  const id = useId(),
    input = useRef(null)
  const [[start, end], select] = useState([0, 0])
  function sync(el) {
    select([el.selectionStart, el.selectionEnd])
  }
  function insert(event, text) {
    event.preventDefault()
    const el = input.current
    const next = editOtp(value, el.selectionStart, el.selectionEnd, text)
    if (!next) return
    onChange(next.value)
    requestAnimationFrame(() => {
      el.setSelectionRange(next.caret, next.caret)
      sync(el)
    })
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="otp-grid">
        <input
          ref={input}
          id={id}
          aria-invalid={invalid}
          name="code"
          required
          readOnly={pending}
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          value={value}
          onChange={(e) => {
            if (/^\d{0,6}$/.test(e.target.value)) onChange(e.target.value)
            sync(e.target)
          }}
          onSelect={(e) => sync(e.target)}
          onFocus={(e) => sync(e.target)}
          onClick={(e) => {
            const el = e.target,
              r = el.getBoundingClientRect()
            if (!e.detail || el.selectionStart !== el.selectionEnd) return
            const i = Math.min(value.length, Math.max(0, Math.floor(((e.clientX - r.left) * 6) / r.width)))
            el.setSelectionRange(i, i + 1)
            sync(el)
          }}
          onPaste={(e) => insert(e, e.clipboardData.getData('text').trim())}
          onBeforeInput={(e) => {
            if (value.length === 6 && e.data) insert(e, e.data)
          }}
        />
        {Array.from({ length: 6 }, (_, i) => (
          <span
            aria-hidden="true"
            key={i}
            className={i === Math.min(start, 5) || (i > start && i < end) ? 'current' : ''}
          >
            {value[i]}
          </span>
        ))}
      </div>
    </div>
  )
}
