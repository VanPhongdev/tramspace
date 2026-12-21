// Coordinates are viewport CSS pixels. Leave six pixels between the trigger and menu.
export function panelPlacement(rect, bounds, size, alignment) {
  const above = rect.top - bounds.top - 14
  const below = bounds.bottom - rect.bottom - 14
  const picker = alignment === 'reaction'
  const up = (picker && above >= size.height) || (below < size.height && above > below)
  const x = picker
    ? rect.left + (rect.width - size.width) / 2
    : alignment === 'start'
      ? rect.left
      : rect.right - size.width
  const maxHeight = Math.max(0, up ? above : below)
  return {
    left: Math.max(8, Math.min(bounds.width - size.width - 8, x)),
    top: up ? Math.max(bounds.top + 8, rect.top - 6 - Math.min(size.height, maxHeight)) : rect.bottom + 6,
    maxHeight,
  }
}

export function sameGroup(message, neighbor) {
  if (!neighbor || message.senderId !== neighbor.senderId) return false
  const a = new Date(message.createdAt)
  const b = new Date(neighbor.createdAt)
  return Math.abs(a - b) < 300000 && a.toDateString() === b.toDateString()
}

export function milliseconds(cssTime) {
  const value = cssTime.trim()
  return value.endsWith('ms') ? parseFloat(value) : parseFloat(value) * 1000
}
