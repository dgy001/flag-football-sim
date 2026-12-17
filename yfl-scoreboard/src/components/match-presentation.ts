import type { Match, Snapshot } from '../domain/types'

/** A period event selects the next period before its clock has started. */
export function matchStatusLabel(match: Match, state: Snapshot): string {
  if (state.status !== '阶段结束') return state.status
  const transition = match.events.findLastIndex(event => !event.voided && event.type === 'period' && event.nextPeriod === state.period)
  if (transition < 0) return state.status
  const started = match.events.slice(transition + 1).some(event => !event.voided && event.type === 'clock' && (event.running === true || event.clockAction === 'start' || event.clockAction === 'resume'))
  return started ? state.status : '节间休息 · 本节待开始'
}
