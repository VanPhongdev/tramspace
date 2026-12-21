export const validOtp = (value) => /^[0-9]{6}$/.test(value)
export function editOtp(value, start, end, text) {
  if (!/^[0-9]+$/.test(text) || text.length > 6) return null
  if (text.length === 6) return { value: text, caret: 6 }
  if (start === end && value.length === 6) end = start + text.length
  const next = value.slice(0, start) + text + value.slice(end)
  return next.length <= 6 ? { value: next, caret: start + text.length } : null
}
