import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { seed as populatedSeed } from '../data/seed'
import type { Database, Match, Play } from './types'
import { remaining, snapshot } from './reducer'
import { validateMatch, validatePlay } from './validation'
import { resolveFixtures, standings } from './standings'
import { currentPeriods, periodGender, periodLabel, periodSeconds } from './rules'
import { scoreBreakdown } from '../services/score-breakdown'

const time = '2026-11-03T12:00:00.000Z'
function fixture() { const db = seed(); return { db, match: db.matches.find(m => m.id === 'demo')! } }
function event(match: Match, patch: Partial<Play>): Play { return { id: `e${match.events.length}`, matchId: match.id, type: 'clock', period: 1, remaining: 720, teamId: match.home, createdAt: time, updatedAt: time, operator: 'test', ...patch } }
function add(match: Match, patch: Partial<Play>) { const play = event(match, patch); match.events.push(play); return play }
function result(db: Database, id: string, homeScore: number, awayScore: number) {
  const match = db.matches.find(m => m.id === id)!
  add(match, { type: 'score', scoreKind: 'other', points: homeScore })
  add(match, { type: 'score', scoreKind: 'other', teamId: match.away, points: awayScore })
  add(match, { type: 'finish' }); add(match, { type: 'confirm' })
}

describe('赛制与比分拆分', () => {
  it('新赛制和旧备份保持各自节次顺序及时长', () => {
    const { match } = fixture()
    expect(match.rules.periods).toEqual(currentPeriods())
    expect([1, 2, 3, 4].map(period => periodGender(match.rules, period))).toEqual(['男', '女', '男', '女'])
    expect([1, 2, 3, 4].map(period => periodSeconds(match.rules, period))).toEqual([720, 720, 720, 720])
    expect(periodLabel(match.rules, 2)).toBe('第 2 节 · 女生')
    expect(periodGender(match.rules, 5)).toBeUndefined()
    delete match.rules.periods
    match.rules.quarterSeconds = 720
    expect([1, 2, 3, 4].map(period => periodGender(match.rules, period))).toEqual(['女', '男', '女', '男'])
    expect(periodSeconds(match.rules, 2)).toBe(720)
  })

  it('总分包含加时与裁定，但不把这些分数记成男女队得分', () => {
    const { match } = fixture()
    add(match, { type: 'score', scoreKind: 'other', points: 6, period: 1 })
    add(match, { type: 'period', nextPeriod: 2 })
    add(match, { type: 'score', scoreKind: 'other', points: 3, period: 2 })
    add(match, { type: 'period', period: 2, nextPeriod: 5 })
    add(match, { type: 'score', scoreKind: 'other', points: 2, period: 5 })
    let state = snapshot(match)
    let parts = scoreBreakdown(match, state)
    expect(state.teams.g12?.score).toBe(11)
    expect([parts.male.g12, parts.female.g12, parts.overtime.g12, parts.unassigned.g12]).toEqual([6, 3, 2, 0])
    add(match, { type: 'forfeit', period: 5 })
    state = snapshot(match)
    parts = scoreBreakdown(match, state)
    expect(state.teams.g12?.score).toBe(0)
    expect(state.teams.rc?.score).toBe(24)
    expect([parts.male.g12, parts.female.g12, parts.overtime.g12, parts.unassigned.g12]).toEqual([6, 3, 2, -11])
    expect(parts.unassigned.rc).toBe(24)
  })

  it('本场位置按事件重放且不覆盖球员的默认位置或比赛时钟', () => {
    const { db, match } = fixture()
    const original = [...db.players.find(player => player.id === 'demo-g12-0')!.positions]
    add(match, { type: 'position', playerId: 'demo-g12-0', positions: ['QB', 'WR'], period: 1, remaining: 100 })
    let state = snapshot(match)
    expect(state.positions['demo-g12-0']).toEqual(['QB', 'WR'])
    expect(state.remaining).toBe(720)
    expect(db.players.find(player => player.id === 'demo-g12-0')!.positions).toEqual(original)
    add(match, { type: 'position', playerId: 'demo-g12-0', positions: [], period: 1, remaining: 20 })
    state = snapshot(match)
    expect(state.positions['demo-g12-0']).toBeUndefined()
    expect(state.remaining).toBe(720)
  })
})

describe('event reducer', () => {
  it('counts pass and reception yards once for the team and ignores voided events', () => {
    const { match } = fixture()
    add(match, { type: 'pass', playerId: 'demo-g12-0', targetId: 'demo-g12-1', result: 'complete', yards: 35, touchdown: true })
    add(match, { type: 'run', yards: 100, touchdown: true, voided: true })
    const s = snapshot(match)
    expect(s.teams.g12).toMatchObject({ score: 6, passYards: 35, touchdowns: 1, drives: 1 })
    expect(s.players['demo-g12-0']).toMatchObject({ attempts: 1, completions: 1, passYards: 35, passTD: 1 })
    expect(s.players['demo-g12-1']).toMatchObject({ receptions: 1, receiveYards: 35, receiveTD: 1 })
    expect(s.quarters.g12).toEqual([6])
  })
  it('credits a pick six to defense, changes possession, and does not switch on flag', () => {
    const { match } = fixture()
    add(match, { type: 'pass', playerId: 'demo-g12-0', defenderId: 'demo-rc-0', result: 'intercepted', defensiveTouchdown: true })
    add(match, { type: 'flag', teamId: 'g12', playerId: 'demo-g12-1' })
    const s = snapshot(match)
    expect(s.teams.rc!.score).toBe(6); expect(s.teams.g12!.turnovers).toBe(1)
    expect(s.players['demo-rc-0']).toMatchObject({ interceptions: 1, defenseTD: 1 })
    expect(s.players['demo-g12-0']!.intercepted).toBe(1)
    expect(s.possession).toBe('rc'); expect(s.drive).toBe(2)
  })
  it('supports standalone defensive interceptions, runs, special points and delta corrections', () => {
    const { match } = fixture()
    add(match, { type: 'run', playerId: 'demo-g12-0', yards: 12, touchdown: true })
    add(match, { type: 'score', scoreKind: 'extra' })
    add(match, { type: 'correction', points: -2 })
    add(match, { type: 'interception', teamId: 'rc', playerId: 'demo-rc-0', defensiveTouchdown: true })
    const s = snapshot(match)
    expect(s.teams.g12).toMatchObject({ score: 7, rushYards: 12, extra: 3, turnovers: 1 })
    expect(s.teams.rc!.score).toBe(6)
    expect(s.players['demo-g12-0']).toMatchObject({ rushes: 1, rushYards: 12, rushTD: 1 })
  })
  it('replays clock snapshots and period rosters without mutating input', () => {
    const { match } = fixture(), before = structuredClone(match)
    add(match, { running: true, remaining: 120 })
    expect(remaining(snapshot(match), Date.parse(time) + 3500)).toBe(117)
    expect(remaining(snapshot(match), Date.parse(time) - 1000)).toBe(120)
    const roster = structuredClone(match.initialRoster); roster[0]!.field = roster[0]!.field.slice(1)
    add(match, { type: 'period', nextPeriod: 2, roster })
    const s = snapshot(match)
    expect(s).toMatchObject({ period: 2, remaining: 720, runningSince: null, status: '阶段结束', startedAt: time })
    expect(s.roster).toEqual(roster); expect(match.initialRoster).toEqual(before.initialRoster)
    expect(remaining(s, Date.parse(time) + 999000)).toBe(720)
    add(match, { type: 'period', period: 2, nextPeriod: 5 })
    expect(snapshot(match).remaining).toBe(600)
  })
  it('finishes pending confirmation and forces forfeits to 0:24 with matching quarter totals', () => {
    const { match } = fixture()
    add(match, { type: 'run', touchdown: true, yards: 10 })
    add(match, { type: 'forfeit' })
    let s = snapshot(match)
    expect(s.status).toBe('待确认'); expect(s.teams.g12!.score).toBe(0); expect(s.teams.rc!.score).toBe(24)
    for (const id of [match.home, match.away]) expect(s.quarters[id]!.reduce((a, b) => a + b, 0)).toBe(s.teams[id]!.score)
    add(match, { type: 'confirm' }); s = snapshot(match)
    expect(s.status).toBe('已确认'); expect(s.endedAt).toBe(time)
  })
})

describe('integration contract', () => {
  it('replays reactive initial and event rosters as independent arrays', () => {
    const { match } = fixture(), proxy = reactive(match)
    const roster = match.initialRoster.map(row => ({ ...row, field: [...row.field] }))
    add(proxy, { type: 'substitution', roster })
    const state = snapshot(proxy)
    state.roster[0]!.field.pop()
    expect(proxy.initialRoster[0]!.field).toHaveLength(7)
    expect(proxy.events[0]!.roster![0]!.field).toHaveLength(7)
  })
  it('derives substitution roster from off and bench IDs', () => {
    const { db, match } = fixture()
    add(match, { running: true })
    const play = event(match, { type: 'substitution', playerId: 'demo-g12-0', targetId: 'demo-g12-9' })
    expect(() => validatePlay(match, play, db.players)).not.toThrow()
    match.events.push(play)
    expect(snapshot(match).roster[0]!.field).toContain('demo-g12-9')
    expect(snapshot(match).roster[0]!.field).not.toContain('demo-g12-0')
  })
  it('validates an opposing QB target and credits the intercepted attempt', () => {
    const { db, match } = fixture()
    add(match, { running: true })
    const play = event(match, { type: 'interception', teamId: 'rc', playerId: 'demo-rc-0', targetId: 'demo-g12-0' })
    expect(() => validatePlay(match, play, db.players)).not.toThrow()
    expect(() => validatePlay(match, { ...play, targetId: 'demo-rc-0' }, db.players)).toThrow('指定球队')
    expect(() => validatePlay(match, { ...play, targetId: 'demo-g12-1' }, db.players)).not.toThrow()
    match.events.push(play)
    expect(snapshot(match).players['demo-g12-0']).toMatchObject({ attempts: 1, intercepted: 1 })
  })
  it('rejects mismatched clock states and status on sports events', () => {
    const { db, match } = fixture()
    expect(() => validatePlay(match, event(match, { running: false, status: '进行中' }), db.players)).toThrow('运行时钟')
    expect(() => validatePlay(match, event(match, { running: true, status: '暂停' }), db.players)).toThrow()
    expect(() => validatePlay(match, event(match, { type: 'substitution', status: '暂停', roster: match.initialRoster }), db.players)).toThrow('仅计时')
  })
  it('rejects prestart and ended-period sports and tied finishes', () => {
    const { db, match } = fixture(), run = { type: 'run' as const, playerId: 'demo-g12-0' }
    expect(() => validatePlay(match, event(match, run), db.players)).toThrow('先开赛')
    expect(() => validatePlay(match, event(match, { type: 'finish' }), db.players)).toThrow('平分')
    add(match, { running: true })
    add(match, { type: 'period', nextPeriod: 2 })
    expect(() => validatePlay(match, event(match, { ...run, period: 2 }), db.players)).toThrow('先开赛')
  })
})

describe('validation', () => {
  it('accepts the seed database and a valid pass', () => {
    const { db, match } = fixture()
    db.matches.forEach(m => validateMatch(m, db.players))
    add(match, { running: true })
    expect(() => validatePlay(match, event(match, { type: 'pass', playerId: 'demo-g12-0', targetId: 'demo-g12-1', result: 'complete' }), db.players)).not.toThrow()
  })
  it('checks on-field players, teammates and opponents', () => {
    const { db, match } = fixture()
    for (const patch of [
      { playerId: 'demo-g12-9', targetId: 'demo-g12-1', result: 'complete' as const },
      { playerId: 'demo-g12-0', targetId: 'demo-rc-1', result: 'complete' as const },
      { playerId: 'demo-g12-0', defenderId: 'demo-g12-1', result: 'intercepted' as const },
    ]) expect(() => validatePlay(match, event(match, { type: 'pass', ...patch }), db.players)).toThrow()
  })
  it('checks player count and gender, and requires full rosters when starting', () => {
    const { db, match } = fixture()
    match.initialRoster[0]!.field.pop()
    expect(() => validatePlay(match, event(match, { running: true }), db.players)).toThrow('人数')
    match.initialRoster[0]!.field.push('demo-g12-6')
    const bad = structuredClone(db.players); (bad[0] as unknown as { gender: string }).gender = 'unknown'
    expect(() => validateMatch(match, bad)).toThrow('性别')
    match.initialRoster[0]!.field.push('demo-g12-7')
    expect(() => validateMatch(match, db.players)).toThrow('人数')
  })
  it('blocks sports after finish and requires finish before confirm', () => {
    const { db, match } = fixture()
    expect(() => validatePlay(match, event(match, { type: 'confirm' }), db.players)).toThrow('先结束')
    add(match, { running: true })
    add(match, { type: 'run', playerId: 'demo-g12-0', touchdown: true })
    add(match, { type: 'finish' })
    expect(() => validatePlay(match, event(match, { type: 'run', playerId: 'demo-g12-0' }), db.players)).toThrow('已结束')
    expect(() => validatePlay(match, event(match, { type: 'confirm' }), db.players)).not.toThrow()
  })
  it('rejects later events invalidated by undoing a substitution or finish', () => {
    const { db, match } = fixture(), roster = structuredClone(match.initialRoster)
    add(match, { running: true })
    roster[0]!.field[0] = 'demo-g12-9'
    const sub = add(match, { type: 'substitution', roster })
    add(match, { type: 'run', playerId: 'demo-g12-9', yards: 1 })
    expect(() => validateMatch(match, db.players)).not.toThrow()
    sub.voided = true
    expect(() => validateMatch(match, db.players)).toThrow('场上')
    match.events = []; const finish = add(match, { type: 'finish' }); add(match, { type: 'confirm' }); finish.voided = true
    expect(() => validateMatch(match, db.players)).toThrow('先结束')
  })
})

describe('standings and fixtures', () => {
  it('leaves unplayed and completely tied teams unranked and excludes pending/demo results', () => {
    const db = seed()
    expect(standings(db, 'A').every(r => r.rank === null && r.played === 0)).toBe(true)
    result(db, 'demo', 99, 0)
    result(db, 'm1', 6, 6)
    expect(standings(db, 'A').find(r => r.teamId === 'qy')).toMatchObject({ rank: null, played: 0 })
    expect(standings(db, 'A').filter(r => r.played).every(r => r.rank === null && r.points === 1)).toBe(true)
    db.matches.find(m => m.id === 'm1')!.events.pop()
    expect(standings(db, 'A').every(r => r.played === 0)).toBe(true)
  })
  it('uses head-to-head before differential and fills both semifinals then final', () => {
    const db = seed()
    result(db, 'm1', 7, 6); result(db, 'm3', 0, 30); result(db, 'm5', 40, 0)
    // Circular wins have equal head-to-head; then differential resolves rankings.
    expect(standings(db, 'A').map(r => r.teamId)).toEqual(['rc', 'qy', 'g12'])
    result(db, 'm2', 12, 0); result(db, 'm4', 12, 0); result(db, 'm6', 6, 0)
    const resolved = resolveFixtures(db)
    expect(db.matches.find(m => m.id === 's1')!.home).toBe('')
    expect(resolved.matches.find(m => m.id === 's1')).toMatchObject({ home: 'rc', away: 'yg' })
    expect(resolved.matches.find(m => m.id === 's2')).toMatchObject({ home: 'g11', away: 'qy' })
    result(resolved, 's1', 6, 0); result(resolved, 's2', 0, 6)
    expect(resolveFixtures(resolved).matches.find(m => m.id === 'f1')).toMatchObject({ home: 'rc', away: 'qy' })
    const invalidated = resolveFixtures(resolved)
    invalidated.matches.find(m => m.id === 'm1')!.events.pop()
    // Existing semifinal histories remain attached to their original teams.
    const afterUndo = resolveFixtures(invalidated)
    expect(afterUndo.matches.find(m => m.id === 's1')!.home).toBe('rc')
    expect(afterUndo.matches.find(m => m.id === 'f1')!.home).toBe('')
  })
  it('does not fill fixtures with incomplete groups or unresolved semifinal ties', () => {
    const db = seed(); result(db, 'm1', 6, 0)
    expect(resolveFixtures(db).matches.find(m => m.id === 's1')!.home).toBe('')
    result(db, 'm3', 6, 0); result(db, 'm5', 6, 0)
    result(db, 'm2', 6, 0); result(db, 'm4', 6, 0); result(db, 'm6', 6, 0)
    const resolved = resolveFixtures(db)
    result(resolved, 's1', 6, 6); result(resolved, 's2', 6, 0)
    expect(resolveFixtures(resolved).matches.find(m => m.id === 'f1')!.home).toBe('')
  })
})

// 测试用未赛赛程，实际默认数据库包含已补录的首场结果。
function seed() { const db = populatedSeed(); db.matches.find(m => m.id === 'm1')!.events = []; return db }
