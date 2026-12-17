import * as XLSX from 'xlsx'
import { snapshot } from '../domain/reducer'
import { eventNames } from '../domain/types'
import type { Database, Match, Play, Snapshot } from '../domain/types'
import { validateDatabase } from '../repositories/index'
import { clockReasonText, endingLabels, eventDetail, eventTitle } from './event-display'
import { hasUnprovidedPeriods, scoreBreakdown } from './score-breakdown'

type Cell = string | number | boolean | null | undefined
type Table = { name: string; rows: Cell[][] }

const playerColumns = ['attempts', 'completions', 'passYards', 'passTD', 'intercepted', 'rushes', 'rushYards', 'rushTD', 'receptions', 'receiveYards', 'receiveTD', 'flags', 'interceptions', 'defenseTD'] as const
const playerLabels = ['传球次数', '传球成功', '传球码数', '传球达阵', '传球被抄截', '跑球次数', '跑球码数', '跑球达阵', '接球次数', '接球码数', '接球达阵', '拉旗', '抄截', '防守达阵']
const teamColumns = ['score', 'passYards', 'rushYards', 'touchdowns', 'extra', 'turnovers', 'drives'] as const
const teamLabels = ['得分', '传球码数', '跑球码数', '达阵', '附加分', '球权转换', '进攻轮次']

function filename(value: string): string {
  return Array.from(value, character => character.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(character) ? '_' : character).join('').slice(0, 100) || 'match'
}

function download(content: Blob, name: string): void {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.style.display = 'none'
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Delay revocation so the browser can start the download.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

/** Complete local backup, including all event revisions and audit records. */
export function downloadBackup(db: Database): void {
  download(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json;charset=utf-8' }), `yfl-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
}

/** Validate before returning; the caller decides when to replace its current database. */
export async function importBackup(file: File): Promise<Database> {
  let value: unknown
  try {
    value = JSON.parse(await file.text())
  } catch {
    throw new Error('无法读取备份，请选择有效的 JSON 文件。')
  }
  return validateDatabase(value)
}

function clock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

function tables(db: Database, match: Match, state: Snapshot): Table[] {
  const teamName = (id: string) => db.teams.find(team => team.id === id)?.name || id || '待定'
  const playerName = (id?: string) => id ? db.players.find(player => player.id === id)?.name || id : ''
  const active = match.events.filter(event => !event.voided)
  const participants = new Set<string>()
  const rosters = [...match.initialRoster, ...state.roster, ...active.flatMap(event => event.roster ?? [])]
  for (const roster of rosters) for (const id of [...roster.participants, ...roster.field]) participants.add(id)
  for (const event of active) {
    for (const id of [event.playerId, event.targetId, event.defenderId, event.returnFlaggerId]) if (id) participants.add(id)
  }
  for (const [id, stats] of Object.entries(state.players)) {
    if (Object.values(stats).some(value => value !== 0)) participants.add(id)
  }
  const known = new Map(db.players.map(player => [player.id, player]))
  const playerRows: Cell[][] = [['球员 ID', '球队', '号码', '姓名', '性别', ...playerLabels]]
  for (const id of participants) {
    const player = known.get(id)
    const stats = state.players[id]
    playerRows.push([id, player ? teamName(player.teamId) : '', player?.number ?? '', playerName(id), player?.gender ?? '', ...playerColumns.map(key => stats?.[key] ?? 0)])
  }
  const rosterRows: Cell[][] = [['球队', '球员 ID', '号码', '姓名', '性别', '位置', '初始上场', '当前上场', '本场位置']]
  for (const id of participants) {
    const player = known.get(id)
    if (!player) continue
    rosterRows.push([teamName(player.teamId), id, player.number, player.name, player.gender, player.positions.join('/'), match.initialRoster.some(roster => roster.field.includes(id)), state.roster.some(roster => roster.field.includes(id)), (state.positions[id] ?? []).join('/')])
  }
  const breakdown = scoreBreakdown(match, state)
  const periodScore = (id: string, points: number) => hasUnprovidedPeriods(match, id) ? '未提供' : points
  const splitScore = (scores: Record<string, number>) => [match.home, match.away].map(id => periodScore(id, scores[id] ?? 0)).join(':')
  const summary: Cell[][] = [
    ['项目', '内容'], ['比赛 ID', match.id], ['比赛', match.label], ['阶段', match.stage], ['组别', match.group ?? ''], ['日期', match.date],
    ['参赛球队', teamName(match.home)], ['参赛球队', teamName(match.away)], ['状态', state.status], ['当前节', state.period], ['剩余时间', clock(state.remaining)],
    ['当前球权', teamName(state.possession)], ['当前 Drive', state.drive], ['开始时间', state.startedAt ?? ''], ['结束时间', state.endedAt ?? ''],
    ['演示模式', !!match.demo], ['操作员', db.operator], ['规则已确认', match.rules.confirmed], ['场上人数', match.rules.players],
    ['每节秒数', match.rules.periods?.map(period => period.seconds).join(' / ') || match.rules.quarterSeconds], ['加时秒数（兼容配置）', match.rules.overtimeSeconds], ['男队比分', splitScore(breakdown.male)], ['女队比分', splitScore(breakdown.female)], ['加时及裁定分', `${(breakdown.overtime[match.home] ?? 0) + (breakdown.unassigned[match.home] ?? 0)}:${(breakdown.overtime[match.away] ?? 0) + (breakdown.unassigned[match.away] ?? 0)}`], ['达阵分值', match.rules.touchdown], ['附加分值（兼容配置）', match.rules.extra], ['安全分值（兼容配置）', match.rules.safety],
    ['加时比分', splitScore(breakdown.overtime)], ['未分配分', `${breakdown.unassigned[match.home] ?? 0}:${breakdown.unassigned[match.away] ?? 0}`],
    ['比分明细说明', [match.home, match.away].some(id => hasUnprovidedPeriods(match, id)) ? '总分含未提供分节的补记；分项仅为已记录部分，未知分节标注未提供。' : '分节及分项按已记录事件统计。'],
    ['附加档适用范围', match.rules.confirmations?.extraScope ?? '待确认'], ['决赛踢球分值', match.rules.confirmations?.finalKickPoints ?? '待确认'], ['已确认安全分分值', match.rules.confirmations?.safetyPoints ?? '待确认'], ['加时执行方案', match.rules.confirmations?.overtimePolicy ?? '待确认'], ['附加档个人统计口径', match.rules.confirmations?.conversionStats === undefined ? '待确认' : match.rules.confirmations.conversionStats ? '计入' : '不计入'], [],
    ['球队', '第一节', '第二节', '第三节', '第四节', '加时合计', '总分'],
    ...[match.home, match.away].map(id => [teamName(id), ...Array.from({ length: 4 }, (_, i) => periodScore(id, state.quarters[id]?.[i] ?? 0)), periodScore(id, (state.quarters[id] ?? []).slice(4).reduce((sum, score) => sum + score, 0)), state.teams[id]?.score ?? 0]),
  ]
  const playRows: Cell[][] = [['事件 ID', '事件', '节次', '剩余时间', '球队', '球员', '接球员', '防守球员', '码数', '结果', '达阵', '防守达阵', '分数', '得分类型', '转换球权', '结束 Drive', '已撤销', '备注', '创建时间', '修改时间', '操作员', '名单快照', '下一节', '计时运行', '状态', '事件说明', '执行说明', '计时操作', '停表原因', '原因待补', '调整前剩余秒数', '犯规名称', '判罚接受情况', '判罚结果', '判罚执行说明', '附加档类型', '附加档成功', '计入个人统计', '关联进攻 ID', '关联得分 ID', '记录模式', '会话 ID', '操作角色', '操作球队 ID', '完整事件 JSON', '结束方式', '人工补记原因', '回攻拉旗球员']]
  for (const event of match.events) playRows.push([event.id, eventNames[event.type], event.period, clock(event.remaining), teamName(event.teamId), playerName(event.playerId), playerName(event.targetId), playerName(event.defenderId), event.yards ?? '', event.result ?? '', !!event.touchdown, !!event.defensiveTouchdown, event.points ?? '', event.scoreKind ?? '', !!event.turnover, !!event.endDrive, !!event.voided, event.note ?? '', event.createdAt, event.updatedAt, event.operator, event.roster ? JSON.stringify(event.roster) : '', event.nextPeriod ?? '', event.running ?? '', event.status ?? '', eventTitle(event), eventDetail(event), event.clockAction ?? '', clockReasonText(event), event.reasonPending ?? false, event.previousRemaining ?? '', event.penaltyName ?? '', event.penaltyDecision ?? '', event.penaltyEffect ?? '', event.penaltyDetail ?? '', event.conversionKind ?? '', event.conversionSuccess ?? '', event.countStats ?? '', event.roundId ?? '', event.scoreId ?? '', event.recordingMode ?? '', event.sessionId ?? '', event.role ?? '', event.actorTeamId ?? '', JSON.stringify(event), event.ending ? endingLabels[event.ending] : '', event.backfillReason ?? '', playerName(event.returnFlaggerId)])
  const substitutions: Cell[][] = [['事件 ID', '节次', '剩余时间', '球队', '换下', '换上', '场上球员', '备注', '操作员']]
  let previousRoster = match.initialRoster
  for (const event of active) {
    if (event.roster) {
      if (event.type === 'substitution') {
        for (const roster of event.roster) {
          const before = previousRoster.find(item => item.teamId === roster.teamId)?.field ?? []
          const outgoing = before.filter(id => !roster.field.includes(id))
          const incoming = roster.field.filter(id => !before.includes(id))
          if (outgoing.length || incoming.length) substitutions.push([event.id, event.period, clock(event.remaining), teamName(roster.teamId), outgoing.map(playerName).join('、'), incoming.map(playerName).join('、'), roster.field.map(playerName).join('、'), event.note ?? '', event.operator])
        }
      }
      previousRoster = event.roster
    } else if (event.type === 'substitution' && event.playerId && event.targetId) {
      previousRoster = previousRoster.map(roster => ({ ...roster, field: roster.teamId === event.teamId ? roster.field.map(id => id === event.playerId ? event.targetId! : id) : [...roster.field] }))
      substitutions.push([event.id, event.period, clock(event.remaining), teamName(event.teamId), playerName(event.playerId), playerName(event.targetId), previousRoster.find(roster => roster.teamId === event.teamId)?.field.map(playerName).join('、') ?? '', event.note ?? '', event.operator])
    }
  }
  return [
    { name: 'Match Summary', rows: summary },
    { name: 'Player Statistics', rows: playerRows },
    { name: 'Team Statistics', rows: [['球队', ...teamLabels], ...[match.home, match.away].map(id => [teamName(id), ...teamColumns.map(key => state.teams[id]?.[key] ?? 0)])] },
    { name: 'Play-by-Play', rows: playRows },
    { name: 'Match Roster', rows: rosterRows },
    { name: 'Substitutions', rows: substitutions },
    { name: 'Drive Summary', rows: driveRows(active, teamName, match) },
    { name: 'Revision History', rows: [
      ['修改 ID', '事件 ID', '修改时间', '操作员', '修改原因', '修改前说明', '修改后说明', '修改前完整记录', '修改后完整记录', '已作废', '关联进攻 ID', '关联得分 ID', '会话 ID', '操作角色', '操作球队 ID'],
      ...match.audit.map(audit => [audit.id, audit.eventId, audit.at, audit.operator, audit.reason, audit.before ? `${eventTitle(audit.before)} · ${eventDetail(audit.before)}` : '', `${eventTitle(audit.after)} · ${eventDetail(audit.after)}`, audit.before ? JSON.stringify(audit.before) : '', JSON.stringify(audit.after), !!audit.after.voided, audit.after.roundId ?? '', audit.after.scoreId ?? '', audit.sessionId ?? '', audit.role ?? '', audit.teamId ?? '']),
    ] },
    { name: 'Clock and Rulings', rows: [playRows[0]!, ...playRows.slice(1).filter((_, index) => ['clock', 'period', 'penalty', 'conversion', 'finish', 'confirm', 'correction', 'forfeit'].includes(match.events[index]!.type))] },

  ]
}

function driveRows(events: Play[], teamName: (id: string) => string, match: Match): Cell[][] {
  const rows: Cell[][] = [['Drive', '球队', '开始节次', '开始剩余', '结束节次', '结束剩余', '进攻次数', '进攻码数', '得分', '结束原因']]
  let drive: { team: string; start: Play; last: Play; plays: number; yards: number; points: number; result?: string } | undefined
  const scored = new Set<string>()
  const totals: Record<string, number> = { [match.home]: 0, [match.away]: 0 }
  const opponent = (id: string) => id === match.home ? match.away : match.home
  // Mirror score ownership and scoreId rules from the reducer; roundId only links observations.
  const scoring = (event: Play): { team: string; points: number } | undefined => {
    const key = `${event.teamId}:${event.scoreId}`
    const hasScore = event.touchdown || event.defensiveTouchdown || event.type === 'score' || event.type === 'conversion'
    const duplicate = !!event.scoreId && scored.has(key)
    if (hasScore && event.scoreId) scored.add(key)
    if (event.type === 'correction') return { team: event.teamId, points: event.points ?? 0 }
    if (duplicate) return
    if (event.type === 'conversion') return { team: event.teamId, points: event.conversionSuccess ? event.points ?? 0 : 0 }
    if (event.type === 'score') return { team: event.teamId, points: event.points ?? (event.scoreKind === 'extra' ? match.rules.extra : event.scoreKind === 'safety' ? match.rules.safety : 0) }
    if (event.type === 'pass' && event.result === 'intercepted' && event.defensiveTouchdown && event.recordingMode !== 'team') return { team: opponent(event.teamId), points: match.rules.touchdown }
    if ((event.type === 'interception' && (event.touchdown || event.defensiveTouchdown)) || (event.touchdown && (event.type === 'run' || event.type === 'pass' && event.result === 'complete'))) return { team: event.teamId, points: match.rules.touchdown }
  }
  const finish = (reason: string) => {
    if (!drive) return
    rows.push([rows.length, teamName(drive.team), drive.start.period, clock(drive.start.remaining), drive.last.period, clock(drive.last.remaining), drive.plays, drive.yards, drive.points, reason])
    drive = undefined
  }
  for (const event of events) {
    const score = scoring(event)
    if (score) totals[score.team] = (totals[score.team] ?? 0) + score.points
    if (event.type === 'forfeit') {
      if (drive) drive.last = event
      finish('弃赛')
      for (const id of [match.home, match.away]) {
        const final = id === event.teamId ? 0 : 24
        const delta = final - (totals[id] ?? 0)
        if (delta) rows.push([rows.length, teamName(id), event.period, clock(event.remaining), event.period, clock(event.remaining), 0, 0, delta, '弃赛比分调整'])
        totals[id] = final
      }
      continue
    }
    const own = event.recordingMode === 'team'
    const offensive = event.type === 'pass' || event.type === 'run'
    // A defensive observation describes the other team's play, not a new drive.
    if (own && !offensive && event.type !== 'possession' && event.type !== 'score' && event.type !== 'conversion' && event.type !== 'correction' && !score?.points) continue
    if (event.type === 'possession' || offensive) {
      if (drive && drive.team !== event.teamId) finish('球权转换')
      if (event.type === 'possession' && drive) finish('新进攻轮次')
      drive ??= { team: event.teamId, start: event, last: event, plays: 0, yards: 0, points: 0 }
    }
    // Keep team-only and standalone scores visible without inventing an offensive play.
    if (score && score.points && (!drive || score.team !== drive.team)) {
      rows.push([rows.length, teamName(score.team), event.period, clock(event.remaining), event.period, clock(event.remaining), 0, 0, score.points, eventTitle(event)])
    }
    if (!drive) continue
    drive.last = event
    if (event.type === 'pass' || event.type === 'run') {
      drive.plays++
      if (event.type === 'run' || event.result === 'complete') drive.yards += event.yards ?? 0
    }
    if (score?.team === drive.team) {
      drive.points += score.points
      if (event.touchdown) drive.result = '达阵'
    }
    if (!own && (event.turnover || event.result === 'intercepted' || event.type === 'interception')) finish('球权转换')
    else if (!own && event.defensiveTouchdown) finish('防守达阵')
    else if (!own && event.endDrive) finish(drive.result ?? '进攻结束')
    else if (event.type === 'finish') finish(drive.result ?? '比赛结束')
  }
  finish(drive?.result ?? '记录截至当前')
  return rows
}

// Quote every cell and neutralize spreadsheet formulas, including whitespace prefixes.
function csvCell(value: Cell): string {
  let text = String(value ?? '')
  if (typeof value === 'string') {
    const first = Array.from(text).find(character => character.charCodeAt(0) >= 32 && !/\s/u.test(character))
    if (first && '=+-@'.includes(first)) text = `'${text}`
  }
  return `"${text.replace(/"/g, '""')}"`
}

export function exportMatch(db: Database, match: Match, format: 'csv' | 'xlsx'): void {
  const state = snapshot(match)
  const sections = tables(db, match, state)
  const base = filename(`${match.label || match.id}-${match.date || match.id}`)
  if (format === 'csv') {
    const rows = sections.flatMap(section => [[section.name], ...section.rows, []])
    download(new Blob(['\uFEFF', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${base}.csv`)
    return
  }
  const workbook = XLSX.utils.book_new()
  for (const section of sections) {
    // aoa_to_sheet stores strings as text cells rather than executable formulas.
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(section.rows), section.name)
  }
  XLSX.writeFile(workbook, `${base}.xlsx`)
}

function escapeHTML(value: Cell): string {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

export function printMatch(db: Database, match: Match): void {
  const teamName=(id:string)=>db.teams.find(team=>team.id===id)?.name||'待定'
  const state = snapshot(match)
  const sections = tables(db, match, state)
  const popup = window.open('', '_blank')
  if (!popup) throw new Error('打印窗口被浏览器拦截，请允许弹出窗口后重试。')
  popup.opener = null
  const body = sections.map(section => `<section><h2>${escapeHTML(section.name)}</h2><table>${section.rows.map((row, index) => `<tr>${row.map(cell => `<${index === 0 ? 'th' : 'td'}>${escapeHTML(cell)}</${index === 0 ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table></section>`).join('')
  popup.document.open()
  popup.document.write(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHTML(match.label)} 比赛记录</title><style>body{font:12px system-ui,sans-serif;color:#111;margin:24px}h1{font-size:22px}h2{font-size:16px}table{border-collapse:collapse;width:100%;margin-bottom:20px}th,td{border:1px solid #aaa;padding:5px;text-align:left;overflow-wrap:anywhere}tr{break-inside:avoid}section{margin-bottom:24px}.signatures{display:flex;justify-content:space-between;margin-top:48px;gap:20px}@media print{@page{size:A4 landscape;margin:12mm}body{margin:0;font-size:9px}h2{break-after:avoid}thead{display:table-header-group}}</style></head><body><h1>${escapeHTML(match.label)} 比赛记录</h1>${body}<div class="signatures"><span>主裁判签名：________________</span><span>计分员签名：________________</span><span>${escapeHTML(teamName(match.home))}确认：________________</span><span>${escapeHTML(teamName(match.away))}确认：________________</span></div><p>签名日期：________________</p></body></html>`)
  popup.document.close()
  popup.focus()
  popup.print()
}
