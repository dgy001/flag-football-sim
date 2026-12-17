export type Shortcut = 'clock' | 'homePossession' | 'awayPossession' | 'homeRoster' | 'awayRoster' | 'undo' | 'help' | 'cancel' | number

/** Return only unmodified, deliberate keystrokes outside native editing controls. */
export function shortcutFor(event: KeyboardEvent): Shortcut | null {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || event.altKey) return null
  const target = event.target instanceof Element ? event.target : null
  if (event.key === 'Escape') return 'cancel'
  if (target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]')) return null
  if (event.ctrlKey || event.metaKey) return !event.shiftKey && event.key.toLowerCase() === 'z' ? 'undo' : null
  if (event.key === ' ' && target?.closest('button,a[href],[role="button"],summary')) return null
  if (/^[1-7]$/.test(event.key)) return Number(event.key)
  const keys: Record<string, Shortcut> = { ' ': 'clock', h: 'homePossession', a: 'awayPossession', ArrowLeft: 'homeRoster', ArrowRight: 'awayRoster', '?': 'help' }
  return keys[event.key.length === 1 ? event.key.toLowerCase() : event.key] ?? null
}
