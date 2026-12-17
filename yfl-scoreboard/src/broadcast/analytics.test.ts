import { describe, expect, it } from 'vitest'
import { seed } from '../data/seed'
import { snapshot } from '../domain/reducer'
import {
  buildGameFlow,
  buildHighlightPlays,
  buildMvpCandidates,
  buildQuarterSplit,
  buildTeamComparison,
} from './analytics'
import { exhibitionId, showcaseId, withExhibition } from './exhibition'
import { playerReport } from './players'

describe('broadcast analytics', () => {
  it('computes team comparison, game flow, quarter split, MVP, and highlights for showcase match', () => {
    const db = withExhibition(seed())
    const match = db.matches.find((m) => m.id === showcaseId)!
    const state = snapshot(match)
    const report = playerReport(db, match, state)

    expect(state.teams[match.home]!.score).toBe(39)
    expect(state.teams[match.away]!.score).toBe(33)

    const comp = buildTeamComparison(match, state, report)
    expect(comp.metrics).toHaveLength(7)
    const totalYds = comp.metrics.find((m) => m.key === 'totalYards')!
    expect(totalYds.homeVal).toBeGreaterThan(0)
    expect(totalYds.awayVal).toBeGreaterThan(0)
    const rushYds = comp.metrics.find((m) => m.key === 'rushYards')!
    expect(rushYds.leader).toBe('away')
    const passYds = comp.metrics.find((m) => m.key === 'passYards')!
    expect(passYds.leader).toBe('home')
    const pct = comp.metrics.find((m) => m.key === 'completionPct')!
    expect(pct.homeSub).toMatch(/^\d+\/\d+$/)
    expect(pct.awaySub).toMatch(/^\d+\/\d+$/)

    const flow = buildGameFlow(match, state)
    expect(flow.valid).toBe(true)
    expect(flow.points[0]).toMatchObject({ t: 0, homeScore: 0, awayScore: 0 })
    expect(flow.points.at(-1)).toMatchObject({ t: 1, homeScore: 39, awayScore: 33 })
    expect(flow.points.some((p) => p.awayScore > p.homeScore)).toBe(true)

    const split = buildQuarterSplit(match, state)
    expect(split.hasPeriods).toBe(true)
    expect(split.quarters.map((q) => [q.home, q.away])).toEqual([
      [15, 6],
      [0, 15],
      [9, 6],
      [15, 6],
    ])
    expect(split.male).toEqual([24, 12])
    expect(split.female).toEqual([15, 21])

    const mvps = buildMvpCandidates(report)
    expect(mvps).toHaveLength(3)
    expect(mvps[0]!.score).toBeGreaterThanOrEqual(mvps[1]!.score)

    const plays = buildHighlightPlays(db, match, report)
    expect(plays.length).toBeGreaterThan(10)
    expect(plays.some((p) => p.kind === 'td')).toBe(true)
    expect(plays.some((p) => p.kind === 'int')).toBe(true)
    expect(plays.some((p) => p.kind === 'flag')).toBe(true)
  })

  it('computes valid metrics and flow for exhibitionId without mutating existing projection', () => {
    const db = withExhibition(seed())
    const match = db.matches.find((m) => m.id === exhibitionId)!
    const state = snapshot(match)
    const report = playerReport(db, match, state)
    const flow = buildGameFlow(match, state)
    expect(flow.valid).toBe(true)
    expect(flow.points.at(-1)).toMatchObject({ homeScore: 30, awayScore: 21 })
    const mvps = buildMvpCandidates(report)
    expect(mvps.length).toBe(3)
  })

  it('disables game flow and period splits for total-only backfilled match m1', () => {
    const db = withExhibition(seed())
    const match = db.matches.find((m) => m.id === 'm1')!
    const state = snapshot(match)
    const report = playerReport(db, match, state)

    expect(buildGameFlow(match, state).valid).toBe(false)
    expect(buildQuarterSplit(match, state).hasPeriods).toBe(false)
    expect(buildMvpCandidates(report)).toEqual([])
    expect(buildHighlightPlays(db, match, report)).toEqual([])
  })

  it('returns empty flow and zeroed stats for unplayed match m2', () => {
    const db = withExhibition(seed())
    const match = db.matches.find((m) => m.id === 'm2')!
    const state = snapshot(match)
    const report = playerReport(db, match, state)

    expect(buildGameFlow(match, state).valid).toBe(false)
    const comp = buildTeamComparison(match, state, report)
    expect(comp.metrics.every((m) => m.homeVal === 0 && m.awayVal === 0)).toBe(true)
  })
})
