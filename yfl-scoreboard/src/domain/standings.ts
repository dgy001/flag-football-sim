import type { Database, Match } from './types'
import { snapshot } from './reducer'

export interface Standing { teamId: string; played: number; wins: number; losses: number; for: number; against: number; diff: number; points: number; rank: number | null }
const official = (match: Match) => !match.demo && match.stage !== '模拟赛' && snapshot(match).status === '已确认'
export function standings(db: Database, group: 'A' | 'B'): Standing[] {
  const rows: Standing[] = db.teams.filter(t => t.group === group).map(t => ({ teamId: t.id, played: 0, wins: 0, losses: 0, for: 0, against: 0, diff: 0, points: 0, rank: null }))
  const matches = db.matches.filter(m => m.stage === '小组赛' && m.group === group && official(m))
  for (const match of matches) {
    const state = snapshot(match)
    for (const [id, other] of [[match.home, match.away], [match.away, match.home]]) {
      const row = rows.find(r => r.teamId === id)
      if (!row) continue
      const scored = state.teams[id!]!.score, conceded = state.teams[other!]!.score
      row.played++; row.for += scored; row.against += conceded; row.diff = row.for - row.against
      if (scored > conceded) { row.wins++; row.points += 2 } else if (scored < conceded) row.losses++; else row.points++
    }
  }
  const headToHead = new Map<string, number>()
  for (const row of rows) {
    const tied = new Set(rows.filter(r => r.played && r.points === row.points).map(r => r.teamId))
    let points = 0
    for (const match of matches.filter(m => tied.has(m.home) && tied.has(m.away) && (m.home === row.teamId || m.away === row.teamId))) {
      const state = snapshot(match), other = match.home === row.teamId ? match.away : match.home
      const score = state.teams[row.teamId]!.score, against = state.teams[other]!.score
      points += score > against ? 2 : score === against ? 1 : 0
    }
    headToHead.set(row.teamId, points)
  }
  const compare = (a: Standing, b: Standing) => Number(b.played > 0) - Number(a.played > 0) || b.points - a.points || headToHead.get(b.teamId)! - headToHead.get(a.teamId)! || b.diff - a.diff || b.for - a.for
  rows.sort((a, b) => compare(a, b) || a.teamId.localeCompare(b.teamId))
  rows.forEach((row, index) => {
    if (row.played && !(index > 0 && compare(rows[index - 1]!, row) === 0) && !(index + 1 < rows.length && compare(row, rows[index + 1]!) === 0)) row.rank = index + 1
  })
  return rows
}

/** Derive qualification independently of any saved knockout roster or history. */
export function deriveFixtures(db: Database): Record<string, { home: string; away: string }> {
  const fixtures = { s1: { home: '', away: '' }, s2: { home: '', away: '' }, f1: { home: '', away: '' } }
  const qualified = (group: 'A' | 'B') => {
    const teams = db.teams.filter(t => t.group === group)
    const games = db.matches.filter(m => m.stage === '小组赛' && m.group === group && !m.demo)
    if (teams.length < 2 || !games.length || games.some(m => !official(m))) return null
    // Require an actual round robin, rather than treating a partial schedule as completed.
    for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) {
      if (!games.some(m => [m.home, m.away].includes(teams[i]!.id) && [m.home, m.away].includes(teams[j]!.id))) return null
    }
    const rows = standings(db, group)
    const first = rows.find(r => r.rank === 1), second = rows.find(r => r.rank === 2)
    return first && second ? [first.teamId, second.teamId] : null
  }
  const a = qualified('A'), b = qualified('B')
  if (!a || !b) return fixtures
  fixtures.s1 = { home: a[0]!, away: b[1]! }
  fixtures.s2 = { home: b[0]!, away: a[1]! }
  const winner = (id: string, expected: { home: string; away: string }) => {
    const match = db.matches.find(m => m.id === id)
    if (!match || match.home !== expected.home || match.away !== expected.away || !official(match)) return null
    const state = snapshot(match), h = state.teams[match.home]!.score, a = state.teams[match.away]!.score
    return h === a ? null : h > a ? match.home : match.away
  }
  const w1 = winner('s1', fixtures.s1), w2 = winner('s2', fixtures.s2)
  if (w1 && w2) fixtures.f1 = { home: w1, away: w2 }
  return fixtures
}

/** Pure fixture resolution; histories are never reassigned to different teams. */
export function resolveFixtures(db: Database): Database {
  const result = JSON.parse(JSON.stringify(db)) as Database
  for (const [id, fixture] of Object.entries(deriveFixtures(db))) {
    const match = result.matches.find(m => m.id === id)
    if (match && !match.events.some(e => !e.voided) && (!match.initialRoster.length || (match.home === fixture.home && match.away === fixture.away))) {
      match.home = fixture.home; match.away = fixture.away
    }
  }
  return result
}
