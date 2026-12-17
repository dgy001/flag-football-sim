import { snapshot } from '../domain/reducer'
import { periodGender } from '../domain/rules'
import type { Match, Snapshot } from '../domain/types'

export interface ScoreBreakdown { male: Record<string, number>; female: Record<string, number>; overtime: Record<string, number>; unassigned: Record<string, number> }

/** 总分补记未提供分节明细；不能把缺失的分节当成零分。 */
export function hasUnprovidedPeriods(match: Match, teamId: string): boolean {
  return match.events.some(event => !event.voided && event.teamId === teamId && event.type === 'correction' && event.totalOnly && (event.points ?? 0) !== 0)
}

/** 男队、女队分只累计对应常规节；总分补记及弃赛裁定差额归入未分配分。 */
export function scoreBreakdown(match: Match, state: Snapshot): ScoreBreakdown {
  const ids = [match.home, match.away].filter(Boolean)
  const row = () => Object.fromEntries(ids.map(id => [id, 0])) as Record<string, number>
  const male = row(), female = row(), overtime = row(), unassigned = row()
  for (const id of ids) {
    for (const [index, points] of (state.quarters[id] ?? []).entries()) {
      const period = index + 1
      const gender = periodGender(match.rules, period)
      if (period > 4) overtime[id] += points
      else if (gender === '男') male[id] += points
      else if (gender === '女') female[id] += points
      else unassigned[id] += points
    }
  }
  // The reducer includes each forfeit adjustment in its period. Remove precisely
  // that adjustment, not the final score minus a snapshot before the last forfeit.
  for (const [index, event] of match.events.entries()) {
    if (event.voided || event.type !== 'forfeit') continue
    const prior = snapshot({ ...match, events: match.events.slice(0, index) })
    for (const id of ids) {
      const delta = (id === event.teamId ? 0 : 24) - (prior.teams[id]?.score ?? 0)
      const gender = periodGender(match.rules, event.period)
      const bucket = event.period > 4 ? overtime : gender === '男' ? male : gender === '女' ? female : unassigned
      bucket[id] = (bucket[id] ?? 0) - delta
    }
  }
  // Reconcile once against the authoritative total: includes total-only
  // corrections and every forfeit, without counting either adjustment twice.
  for (const id of ids) {
    unassigned[id] = (state.teams[id]?.score ?? 0) - (male[id] ?? 0) - (female[id] ?? 0) - (overtime[id] ?? 0)
  }
  return { male, female, overtime, unassigned }
}
