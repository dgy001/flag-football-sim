import { it, expect } from 'vitest'
import { seed } from '../data/seed'
import { snapshot } from '../domain/reducer'
import { playerReport, jersey } from './players'
import { exhibitionId, withExhibition } from './exhibition'

it('首轮名单按报名来源和性别完整展示，临时编号不会变成球衣号', () => {
  const db = withExhibition(seed()),
    m = db.matches[0]!
  const r = playerReport(db, m, snapshot(m))
  expect(r.cast.map((t) => t.players.length)).toEqual([18, 20])
  expect(
    ['男', '女'].map((g) => r.cast.map((t) => t.players.filter((p) => p.gender === g).length)),
  ).toEqual([
    [10, 10],
    [8, 10],
  ])
  expect(r.cast.every((t) => t.scope === '联赛报名')).toBe(true)
  expect(r.cast.flatMap((t) => t.players).every((p) => jersey(p) === undefined)).toBe(true)
  expect(r.duels).toHaveLength(0)
  expect(r.moments).toHaveLength(0)
})

it('有个人事件时把传球者、接球者、跑球者、拉旗者和抄截者映射到正确球队与回合', () => {
  const original = seed(),
    db = withExhibition(original)
  expect(original.matches.some((m) => m.id === exhibitionId)).toBe(false)
  const m = db.matches.find((m) => m.id === exhibitionId)!
  const r = playerReport(db, m, snapshot(m))
  expect(r.duels).toHaveLength(4)
  const qb = r.duels.find((d) => d.role.role === 'pass')!
  expect(qb.best.map((p) => p?.name)).toEqual(['周亦航', '顾明川'])
  expect(qb.best.map((p) => p?.stats?.passYards)).toEqual([56, 45])
  expect(qb.best.map((p) => jersey(p!))).toEqual([7, 11])
  const highlights = r.moments
  expect(highlights.map((h) => [h.name, h.action])).toEqual([
    ['苏见微', '接球达阵'],
    ['程南星', '完成拉旗'],
    ['苏见微', '完成抄截'],
  ])
  expect(highlights[0]!.detail).toContain('江时雨')
  expect(highlights[0]!.yards).toBe(22)
  expect(r.cast.flatMap((t) => t.players.filter((p) => p.stats || p.special))).toHaveLength(12)
  const revised = {
    ...m,
    events: m.events.map((e) => (e.id === highlights[0]!.event.id ? { ...e, voided: true } : e)),
  }
  const changed = playerReport(db, revised, snapshot(revised))
  expect(changed.moments.some((h) => h.event.id === highlights[0]!.event.id)).toBe(false)
})

it('单边记录只展示可核实的人名，特殊得分按计分记录去重', () => {
  const db = seed(),
    m = db.matches[0]!,
    p = db.players.find((p) => p.id === 'yfl-2026-g12-m-1')!
  const e = {
    ...m.events[0]!,
    type: 'score' as const,
    points: 3,
    totalOnly: false,
    playerId: p.id,
    scoreId: 'one',
  }
  m.events = [e, { ...e, id: 'copy' }]
  const r = playerReport(db, m, snapshot(m))
  expect(r.cast[0]!.scope).toBe('本场记录球员')
  expect(r.cast[0]!.players[0]!.special).toBe(3)
  expect(r.cast[1]!.scope).toBe('联赛报名')
  expect(r.cast.flatMap((t) => t.players.filter((p) => p.special))).toHaveLength(1)
})
