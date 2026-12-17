import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import { seed } from '../data/seed'
import { snapshot } from '../domain/reducer'
import type { Database, Match, Play } from '../domain/types'
import { downloadBackup, exportMatch, importBackup, printMatch } from './export'

vi.mock('xlsx', async importOriginal => {
  const actual = await importOriginal<typeof import('xlsx')>()
  return { ...actual, writeFile: vi.fn() }
})
vi.mock('../domain/reducer', async importOriginal => {
  const actual = await importOriginal<typeof import('../domain/reducer')>()
  return { ...actual, snapshot: vi.fn(actual.snapshot) }
})

let db: Database
let match: Match
let blobs: Blob[]
let anchor: { href: string; download: string; style: { display: string }; click: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> }

function event(overrides: Partial<Play> = {}): Play {
  return { id: 'p1', matchId: match.id, type: 'pass', period: 1, remaining: 600, teamId: match.home, playerId: 'demo-g12-0', targetId: 'demo-g12-2', result: 'complete', yards: 25, touchdown: true, operator: '本地计分员', createdAt: '2026-11-03T12:00:00.000Z', updatedAt: '2026-11-03T12:00:00.000Z', ...overrides }
}
function workbook(): XLSX.WorkBook {
  return vi.mocked(XLSX.writeFile).mock.calls[0]![0]
}
function rows(name: string): (string | number | boolean)[][] {
  return XLSX.utils.sheet_to_json(workbook().Sheets[name]!, { header: 1 })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  db = seed()
  match = db.matches.find(item => item.demo)!
  // Only two participants; unrelated demo players must not leak into statistics.
  match.initialRoster = [{ teamId: match.home, participants: ['demo-g12-0', 'demo-g12-2'], field: ['demo-g12-0'] }]
  match.events = [event()]
  blobs = []
  anchor = { href: '', download: '', style: { display: '' }, click: vi.fn(), remove: vi.fn() }
  vi.stubGlobal('document', { createElement: vi.fn(() => anchor), body: { appendChild: vi.fn() } })
  vi.stubGlobal('URL', { createObjectURL: vi.fn((blob: Blob) => { blobs.push(blob); return 'blob:test' }), revokeObjectURL: vi.fn() })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('complete play export', () => {
  it('exports ending and backfill reason separately without inventing a flag pull', () => {
    match.events = [event({ touchdown: false, ending: 'out', recordingMode: 'complete', backfillReason: '换节前最后一次进攻', roundId: 'round-1' })]
    exportMatch(db, match, 'xlsx')
    const plays = rows('Play-by-Play')
    const header = plays[0]!
    expect(plays[1]![header.indexOf('结束方式')]).toBe('出界')
    expect(plays[1]![header.indexOf('人工补记原因')]).toBe('换节前最后一次进攻')
    expect(plays[1]![header.indexOf('执行说明')]).toContain('出界')
    const stats = snapshot(match)
    expect(Object.values(stats.players).every(player => player.flags === 0)).toBe(true)
  })
})

describe('backup', () => {
  it('round trips the complete database including voided events and audit history', async () => {
    // Use the complete valid demo roster when exercising repository validation.
    match.initialRoster = seed().matches.find(item => item.demo)!.initialRoster
    const before = structuredClone(match.events[0]!)
    match.events[0] = { ...before, voided: true }
    match.audit = [{ id: 'audit1', eventId: before.id, before, after: match.events[0]!, at: before.updatedAt, operator: db.operator, reason: '撤销误记' }]
    downloadBackup(db)
    const text = await blobs[0]!.text()
    expect(JSON.parse(text)).toEqual(db)
    const restored = await importBackup(new File([text], 'backup.json'))
    expect(restored).toEqual(db)
    expect(restored).not.toBe(db)
    expect(anchor.download).toMatch(/^yfl-backup-.*\.json$/)
    expect(anchor.click).toHaveBeenCalledOnce()
    expect(anchor.remove).toHaveBeenCalledOnce()
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
  })
  it('rejects invalid JSON and unsupported database schemas', async () => {
    await expect(importBackup(new File(['{broken'], 'bad.json'))).rejects.toThrow('有效的 JSON')
    await expect(importBackup(new File(['{"schema":99}'], 'bad.json'))).rejects.toThrow('数据库无效')
  })
  it('rejects malformed audit history through repository validation', async () => {
    const invalid = structuredClone(db)
    invalid.matches.find(item => item.demo)!.audit = [{ id: 'bad' } as never]
    await expect(importBackup(new File([JSON.stringify(invalid)], 'bad.json'))).rejects.toThrow('数据库无效')
  })
})

describe('match exports', () => {
  it.each(['xlsx', 'csv'] as const)('marks unknown breakdown as unprovided in %s', async format => {
    match.events = [event({ type: 'correction', totalOnly: true, points: 19, touchdown: false }), event({ id: 'away', type: 'correction', teamId: match.away, totalOnly: true, points: 21, touchdown: false })]
    exportMatch(db, match, format)
    if (format === 'xlsx') {
      const summary = rows('Match Summary')
      expect(summary.find(row => row[0] === '高三年级队')).toEqual(['高三年级队', '未提供', '未提供', '未提供', '未提供', '未提供', 19])
      expect(summary.find(row => row[0] === '男队比分')).toEqual(['男队比分', '未提供:未提供'])
      expect(summary.find(row => row[0] === '女队比分')).toEqual(['女队比分', '未提供:未提供'])
      expect(summary.find(row => row[0] === '未分配分')).toEqual(['未分配分', '19:21'])
    } else {
      const text = await blobs[0]!.text()
      expect(text).toContain('"高三年级队","未提供","未提供","未提供","未提供","未提供","19"')
      expect(text).toContain('"未分配分","19:21"')
    }
  })
  it('preserves existing XLSX sheets and appends history using a single shared snapshot', () => {
    exportMatch(db, match, 'xlsx')
    expect(snapshot).toHaveBeenCalledExactlyOnceWith(match)
    expect(workbook().SheetNames).toEqual(['Match Summary', 'Player Statistics', 'Team Statistics', 'Play-by-Play', 'Match Roster', 'Substitutions', 'Drive Summary', 'Revision History', 'Clock and Rulings'])
    const stats = rows('Player Statistics')
    expect(stats).toHaveLength(3)
    expect(stats[1]!.slice(0, 4)).toEqual(['demo-g12-0', '高三年级队', 1, '演示男生1'])
    expect(stats[1]!.slice(5, 9)).toEqual([1, 1, 25, 1])
    expect(rows('Team Statistics')[1]!.slice(1, 5)).toEqual([6, 25, 0, 1])
    expect(rows('Match Summary').find(row => row[0] === '高三年级队')).toEqual(['高三年级队', 6, 0, 0, 0, 0, 6])
  })
  it('includes statistical participants absent from the initial roster and excludes voided-only players', () => {
    match.events.push(event({ id: 'run', type: 'run', playerId: 'demo-rc-0', teamId: match.away, targetId: undefined, touchdown: false, yards: 4 }))
    match.events.push(event({ id: 'void', playerId: 'demo-rc-1', voided: true }))
    exportMatch(db, match, 'xlsx')
    expect(rows('Player Statistics').slice(1).map(row => row[0])).toEqual(['demo-g12-0', 'demo-g12-2', 'demo-rc-0'])
    expect(rows('Play-by-Play')).toHaveLength(4)
  })
  it('exports pending and legacy stops, rulings, conversions and complete revisions', () => {
    const original = event({ id: 'cancelled', roundId: 'round-1', scoreId: 'score-1' })
    const cancelled = { ...original, voided: true }
    match.events = [cancelled,
      event({ id: 'stop', type: 'clock', clockAction: 'stop', running: false, reasonPending: true, touchdown: false }),
      event({ id: 'legacy', type: 'clock', running: false, touchdown: false }),
      event({ id: 'adjust', type: 'clock', clockAction: 'adjust', previousRemaining: 610, clockReason: 'correction', clockDetail: '裁判校时', touchdown: false }),
      event({ id: 'ruling', type: 'penalty', penaltyName: '拉人', penaltyDecision: 'accepted', penaltyEffect: 'replay', penaltyDetail: '裁判确认重打', roundId: 'round-1', touchdown: false }),
      event({ id: 'failed', type: 'conversion', conversionKind: 'pass', conversionSuccess: false, points: 0, touchdown: false }),
      event({ id: 'success', type: 'conversion', conversionKind: 'run', conversionSuccess: true, points: 1, countStats: false, touchdown: false }),
    ]
    match.audit = [{ id: 'revision', eventId: original.id, before: original, after: cancelled, operator: '裁判甲', at: original.updatedAt, reason: '判罚取消关联得分' }]
    exportMatch(db, match, 'xlsx')
    const all = rows('Play-by-Play')
    const record = (id: string) => Object.fromEntries(all[0]!.map((key, index) => [key, all.find(row => row[0] === id)![index]]))
    expect(record('stop')).toMatchObject({ '停表原因': '原因待补', '原因待补': true })
    expect(record('legacy')['停表原因']).toBe('旧记录未填写原因')
    expect(record('adjust')).toMatchObject({ '调整前剩余秒数': 610, '停表原因': '计时纠正 · 裁判校时' })
    expect(record('ruling')['执行说明']).toContain('接受 · 本次进攻无效 / 重打 · 裁判确认重打')
    expect(record('failed')['事件说明']).toContain('附加档 · 传球 · 失败')
    expect(record('success')['附加档成功']).toBe(true)
    expect(record('cancelled')).toMatchObject({ '已撤销': true, '关联进攻 ID': 'round-1', '关联得分 ID': 'score-1' })
    expect(rows('Revision History')[1]!.slice(0, 5)).toEqual(['revision', original.id, original.updatedAt, '裁判甲', '判罚取消关联得分'])
    expect(JSON.parse(String(rows('Revision History')[1]![7]))).toEqual(original)
    expect(JSON.parse(String(rows('Revision History')[1]![8]))).toEqual(cancelled)
    expect(rows('Clock and Rulings')).toHaveLength(7)
    expect(rows('Team Statistics')[1]![1]).toBe(1)
  })
  it('keeps opposite team observations out of drive boundaries and deduplicates linked scores', () => {
    match.events = [
      event({ id: 'possession', type: 'possession', touchdown: false, recordingMode: 'team' }),
      event({ id: 'pass', recordingMode: 'team', roundId: 'r1', scoreId: 's1' }),
      event({ id: 'flag', type: 'flag', recordingMode: 'team', teamId: match.away, touchdown: false, roundId: 'r1', turnover: true, endDrive: true }),
      event({ id: 'duplicate', type: 'score', recordingMode: 'team', scoreId: 's1', points: 6, touchdown: false }),
      event({ id: 'conversion', type: 'conversion', conversionKind: 'run', conversionSuccess: true, points: 1, touchdown: false, recordingMode: 'team', scoreId: 's2' }),
      event({ id: 'conversion-copy', type: 'score', points: 1, touchdown: false, recordingMode: 'team', scoreId: 's2' }),
      event({ id: 'void', type: 'run', touchdown: false, yards: 100, voided: true }),
    ]
    exportMatch(db, match, 'xlsx')
    expect(rows('Drive Summary')).toHaveLength(2)
    expect(rows('Drive Summary')[1]!.slice(6, 9)).toEqual([1, 25, 7])
    expect(rows('Team Statistics')[1]!.slice(1, 4)).toEqual([7, 25, 0])
  })
  it('counts independent scores separately even when they share a round, and preserves team-only scoring', () => {
    match.events = [
      event({ id: 'score-a', type: 'score', points: 2, roundId: 'r1', scoreId: 'a', touchdown: false }),
      event({ id: 'score-b', type: 'score', points: 1, roundId: 'r1', scoreId: 'b', touchdown: false }),
      event({ id: 'failed', type: 'conversion', conversionSuccess: false, conversionKind: 'run', points: 0, touchdown: false }),
    ]
    exportMatch(db, match, 'xlsx')
    expect(rows('Drive Summary').slice(1).reduce((sum, row) => sum + Number(row[8]), 0)).toBe(3)
    expect(rows('Team Statistics')[1]![1]).toBe(3)
  })
  it('keeps drive score totals aligned after a defensive score and forfeit adjustment', () => {
    match.events = [
      event({ id: 'pass', type: 'pass', result: 'intercepted', touchdown: false, defensiveTouchdown: true }),
      event({ id: 'adjust', type: 'correction', points: 2, touchdown: false }),
      event({ id: 'forfeit', type: 'forfeit', touchdown: false }),
    ]
    exportMatch(db, match, 'xlsx')
    const drives = rows('Drive Summary').slice(1)
    for (const team of rows('Team Statistics').slice(1)) {
      expect(drives.filter(row => row[1] === team[0]).reduce((sum, row) => sum + Number(row[8]), 0)).toBe(team[1])
    }
  })
  it('preserves spreadsheet-looking names as text cells in XLSX', () => {
    db.players[0]!.name = '=HYPERLINK("https://example.com")'
    exportMatch(db, match, 'xlsx')
    expect(workbook().Sheets['Player Statistics']!.D2).toMatchObject({ t: 's', v: db.players[0]!.name })
    expect(workbook().Sheets['Player Statistics']!.D2!.f).toBeUndefined()
  })
  it('escapes CSV quotes, newlines and commas and neutralizes formulas with leading whitespace', async () => {
    db.players[0]!.name = ' \t=SUM(1,2)'
    match.events[0]!.note = '含逗号,含"引号"\n下一行'
    match.label = '@unsafe/name'
    exportMatch(db, match, 'csv')
    const text = await blobs[0]!.text()
    expect(text).toContain('"\' \t=SUM(1,2)"')
    expect(text).toContain('"含逗号,含""引号""\n下一行"')
    expect(text).toContain('"\'@unsafe/name"')
    expect(text).toContain('\r\n')
    expect(anchor.download).not.toContain('/')
    expect(snapshot).toHaveBeenCalledOnce()
    const decoded = XLSX.read(text, { type: 'string', raw: true })
    expect(decoded.SheetNames).toHaveLength(1)
  })
  it.each(['=1+1', '+1+1', '-1+1', '@SUM(A1)', '\r=1+1', '\n\t+1'])('neutralizes CSV formula prefix %j', async value => {
    match.events[0]!.note = value
    exportMatch(db, match, 'csv')
    expect(await blobs[0]!.text()).toContain(`"'${value}"`)
  })
  it('exports the direct player substitution used by the officials console', () => {
    match.initialRoster[0]!.participants.push('demo-g12-7')
    match.events.push(event({ id: 'sub-direct', type: 'substitution', playerId: 'demo-g12-0', targetId: 'demo-g12-7', touchdown: false }))
    exportMatch(db, match, 'xlsx')
    expect(rows('Substitutions')[1]!.slice(4, 7)).toEqual(['演示男生1', '演示男生8', '演示男生8'])
  })
  it('lists incoming and outgoing substitutions and drive results', () => {
    match.events.push(event({ id: 'sub', type: 'substitution', touchdown: false, roster: [{ teamId: match.home, participants: ['demo-g12-0', 'demo-g12-2'], field: ['demo-g12-2'] }] }))
    exportMatch(db, match, 'xlsx')
    expect(rows('Substitutions')[1]!.slice(4, 6)).toEqual(['演示男生1', '演示男生3'])
    expect(rows('Drive Summary')[1]!.slice(6)).toEqual([1, 25, 6, '达阵'])
  })
})

describe('printing', () => {
  it('escapes all interpolated HTML and renders quarter scores, statistics and signature fields', () => {
    const popup = { opener: {}, document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn() }
    vi.stubGlobal('window', { open: vi.fn(() => popup) })
    match.label = '<img src=x onerror="alert(1)">'
    db.players[0]!.name = '<script>alert(1)</script>'
    printMatch(db, match)
    const html = popup.document.write.mock.calls[0]![0] as string
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    for (const text of ['第一节', '第二节', '第三节', '第四节', 'Player Statistics', 'Team Statistics', '主裁判签名', '计分员签名', '高三年级队确认', '容川学院确认']) expect(html).toContain(text)
    expect(snapshot).toHaveBeenCalledOnce()
    expect(popup.opener).toBeNull()
    expect(popup.print).toHaveBeenCalledOnce()
  })
  it('prints unknown period details as unprovided while preserving the total', () => {
    match.events = [event({ type: 'correction', points: 19, totalOnly: true, touchdown: false })]
    const popup = { opener: {}, document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn() }
    vi.stubGlobal('window', { open: vi.fn(() => popup) })
    printMatch(db, match)
    expect(popup.document.write.mock.calls[0]![0]).toContain('<td>高三年级队</td><td>未提供</td><td>未提供</td><td>未提供</td><td>未提供</td><td>未提供</td><td>19</td>')
  })
  it('reports blocked popups with a catchable error without using alert', () => {
    vi.stubGlobal('window', { open: vi.fn(() => null) })
    expect(() => printMatch(db, match)).toThrow('允许弹出窗口')
  })
})
