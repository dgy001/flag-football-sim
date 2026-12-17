import { expect, it } from 'vitest'
import { seed } from '../data/seed'
import { snapshot } from '../domain/reducer'
import type { Play } from '../domain/types'
import { scoreBreakdown } from './score-breakdown'
it.each([undefined, 1, 2, 5])('reconciles total-only scores with forfeit in period %s', period => {
 const match = seed().matches.find(item => item.demo)!
 const event = (patch: Partial<Play>): Play => ({ id: String(Math.random()), matchId: match.id, type: 'correction', period: 1, remaining: 600, teamId: match.home, operator: 'test', createdAt: '2026-11-03T12:00:00Z', updatedAt: '2026-11-03T12:00:00Z', ...patch })
 match.events = [event({ points: 19, totalOnly: true }), event({ teamId: match.away, points: 21, totalOnly: true })]
 if (period) match.events.push(event({ type: 'forfeit', period }))
 const parts = scoreBreakdown(match, snapshot(match))
 for (const [id, total] of [[match.home, period ? 0 : 19], [match.away, period ? 24 : 21]] as const) expect([parts.male[id], parts.female[id], parts.overtime[id], parts.unassigned[id]]).toEqual([0, 0, 0, total])
})
it('preserves period scores through multiple forfeits, later corrections and voided records', () => {
 const match = seed().matches.find(item => item.demo)!
 const event = (patch: Partial<Play>): Play => ({ id: String(Math.random()), matchId: match.id, type: 'correction', period: 1, remaining: 600, teamId: match.home, operator: 'test', createdAt: '2026-11-03T12:00:00Z', updatedAt: '2026-11-03T12:00:00Z', ...patch })
 match.events = [event({ points: 6 }), event({ points: 3, period: 2 }), event({ type: 'forfeit', period: 2 }), event({ type: 'forfeit', teamId: match.away, period: 5 }), event({ points: 2, period: 5 }), event({ points: -1, totalOnly: true }), event({ type: 'forfeit', voided: true })]
 const state = snapshot(match), parts = scoreBreakdown(match, state)
 expect([parts.male[match.home], parts.female[match.home], parts.overtime[match.home], parts.unassigned[match.home]]).toEqual([6, 3, 2, 14])
 for (const id of [match.home, match.away]) expect(parts.male[id]! + parts.female[id]! + parts.overtime[id]! + parts.unassigned[id]!).toBe(state.teams[id]!.score)
})
