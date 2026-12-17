import { openDB } from 'idb'
import type { Database, Match, Play } from '../domain/types'
import { validateMatch } from '../domain/validation'

const databaseName = 'yfl-scoreboard'
const storeName = 'state'
const key = 'database'
const channelName = 'yfl-scoreboard:changes'
const events = ['pass', 'run', 'flag', 'interception', 'score', 'substitution', 'possession', 'clock', 'period', 'finish', 'confirm', 'forfeit', 'correction', 'penalty', 'conversion', 'position']
const statuses = ['未开始', '进行中', '暂停', '阶段结束', '待确认', '已确认', '延期']
type ObjectValue = Record<string, unknown>
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`数据库无效：${message}`) }
function object(value: unknown): asserts value is ObjectValue { assert(value !== null && typeof value === 'object' && !Array.isArray(value), '需要对象') }
function strings(value: unknown): asserts value is string[] { assert(Array.isArray(value) && value.every(v => typeof v === 'string'), '需要字符串数组') }
function text(row: ObjectValue, fields: string[]) { for (const field of fields) assert(typeof row[field] === 'string', `${field} 必须为字符串`) }
function number(row: ObjectValue, fields: string[]) { for (const field of fields) assert(typeof row[field] === 'number' && Number.isFinite(row[field]), `${field} 必须为有限数字`) }
function bool(row: ObjectValue, field: string, optional = false) { assert((optional && row[field] === undefined) || typeof row[field] === 'boolean', `${field} 必须为布尔值`) }
function roster(value: unknown) {
  assert(Array.isArray(value), '阵容必须为数组')
  for (const row of value) { object(row); text(row, ['teamId']); strings(row.participants); strings(row.field) }
}
function play(value: unknown) {
  object(value); text(value, ['id', 'matchId', 'type', 'teamId', 'createdAt', 'updatedAt', 'operator']); number(value, ['period', 'remaining'])
  assert(events.includes(value.type as string), '未知事件类型')
  for (const field of ['playerId', 'targetId', 'defenderId', 'returnFlaggerId', 'note', 'clockDetail', 'penaltyName', 'penaltyDetail', 'roundId', 'scoreId', 'backfillReason', 'sessionId', 'actorTeamId']) if (value[field] !== undefined) text(value, [field])
  if (value.occurrenceContext !== undefined) {
    object(value.occurrenceContext); text(value.occurrenceContext, ['possession']); strings(value.occurrenceContext.field)
    if (value.occurrenceContext.afterEventId !== undefined) text(value.occurrenceContext, ['afterEventId'])
  }
  if (value.positions !== undefined) strings(value.positions)
  for (const field of ['yards', 'points', 'nextPeriod', 'previousRemaining']) if (value[field] !== undefined) number(value, [field])
  for (const field of ['totalOnly', 'touchdown', 'defensiveTouchdown', 'turnover', 'endDrive', 'running', 'voided', 'reasonPending', 'conversionSuccess', 'countStats']) bool(value, field, true)
  if (value.roster !== undefined) roster(value.roster)
  if (value.result !== undefined) assert(['complete', 'incomplete', 'intercepted'].includes(value.result as string), '未知传球结果')
  if (value.scoreKind !== undefined) assert(['extra', 'safety', 'other'].includes(value.scoreKind as string), '未知得分类型')
  if (value.status !== undefined) assert(statuses.includes(value.status as string), '未知比赛状态')
  for (const [field, values] of Object.entries({ clockAction: ['start','stop','resume','adjust','reason','expire'], clockReason: ['home-timeout','away-timeout','injury','penalty','referee','correction','other','expired','period','finished'], penaltyDecision: ['accepted','declined','offsetting'], penaltyEffect: ['retain','replay','possession'], conversionKind: ['pass','run','interception-return','safety','kick','other'], role: ['referee','home','away'], recordingMode: ['team', 'complete'], ending: ['flag', 'out', 'touchdown', 'other'] })) if (value[field] !== undefined) assert(values.includes(value[field] as string), `${field} 无效`)
}
function unique(rows: ObjectValue[], label: string) { assert(rows.every(r => typeof r.id === 'string' && r.id.length > 0) && new Set(rows.map(r => r.id)).size === rows.length, `${label} ID 为空或重复`) }

/** Strict structural and referential validation before either accepting an import or committing it. */
export function validateDatabase(input: unknown): Database {
  object(input)
  assert(input.schema === 1, '不支持此数据版本')
  assert(Number.isSafeInteger(input.version) && (input.version as number) >= 0, '版本号无效')
  text(input, ['operator'])
  for (const field of ['teams', 'players', 'matches']) assert(Array.isArray(input[field]), `${field} 必须为数组`)
  const teams = input.teams as ObjectValue[], players = input.players as ObjectValue[], matches = input.matches as ObjectValue[]
  for (const team of teams) { object(team); text(team, ['id', 'name', 'short']); assert(team.group === 'A' || team.group === 'B', '球队分组无效') }
  unique(teams, '球队')
  const ids = new Set(teams.map(t => t.id))
  for (const player of players) {
    object(player); text(player, ['id', 'teamId', 'name']); number(player, ['number'])
    assert(Number.isInteger(player.number) && (player.number as number) >= 0, '球衣号码无效')
    assert(ids.has(player.teamId), '球员引用未知球队')
    assert(player.gender === '男' || player.gender === '女', '球员性别无效')
    assert(!players.some(other => other !== player && other.teamId === player.teamId && other.gender === player.gender && other.number === player.number), '同队同性别球衣号码重复')
    strings(player.positions); assert(player.positions.length > 0 && player.positions.length <= 8 && new Set(player.positions).size === player.positions.length && player.positions.every(p => p.trim() === p && p.length > 0 && p.length <= 20), '球员位置无效')
  }
  unique(players, '球员')
  for (const match of matches) {
    object(match); text(match, ['id', 'stage', 'home', 'away', 'date', 'label'])
    assert(['小组赛', '半决赛', '决赛', '模拟赛'].includes(match.stage as string), '比赛阶段无效')
    assert(match.group === undefined || match.group === 'A' || match.group === 'B', '比赛分组无效')
    bool(match, 'demo', true)
    assert((match.home === '' || ids.has(match.home)) && (match.away === '' || ids.has(match.away)), '比赛引用未知球队')
    assert((match.home === '') === (match.away === ''), '双方球队必须同时确定')
    if (match.stage === '小组赛') {
      assert(match.group !== undefined && !!match.home && !!match.away, '小组赛必须指定分组与球队')
      assert(teams.find(t => t.id === match.home)?.group === match.group && teams.find(t => t.id === match.away)?.group === match.group, '小组赛球队分组不一致')
    }
    object(match.rules); number(match.rules, ['players', 'quarterSeconds', 'overtimeSeconds', 'touchdown', 'extra', 'safety']); bool(match.rules, 'confirmed')
    if (match.rules.periods !== undefined) {
      assert(Array.isArray(match.rules.periods) && match.rules.periods.length === 4, '四节赛制配置无效')
      for (const period of match.rules.periods) { object(period); assert(period.gender === '男' || period.gender === '女', '节次性别无效'); number(period, ['seconds']) }
    }
    roster(match.initialRoster)
    assert(Array.isArray(match.events) && Array.isArray(match.audit), '比赛历史必须为数组')
    for (const event of match.events) play(event)
    const auditIds = new Set<string>()
    for (const audit of match.audit) {
      object(audit); text(audit, ['id', 'eventId', 'at', 'operator', 'reason']); play(audit.after)
      if (audit.before !== null) play(audit.before)
      assert(!auditIds.has(audit.id as string), '审计 ID 重复'); auditIds.add(audit.id as string)
      assert(Number.isFinite(Date.parse(audit.at as string)), '审计时间无效')
      const after = audit.after as unknown as Play, before = audit.before as unknown as Play | null
      assert(after.id === audit.eventId && after.matchId === match.id && (!before || (before.id === audit.eventId && before.matchId === match.id)), '审计引用不一致')
      assert(match.events.some((e: Play) => e.id === audit.eventId), '审计引用未知事件')
    }
    validateMatch(match as unknown as Match, players as unknown as Database['players'])
  }
  unique(matches, '比赛')
  return JSON.parse(JSON.stringify(input)) as Database
}

async function connect() {
  return openDB(databaseName, 1, { upgrade(db) { if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName) } })
}
export class VersionConflictError extends Error {
  constructor(public expectedVersion: number, public actualVersion: number) { super(`数据已被其他页面更新（预期版本 ${expectedVersion}，当前版本 ${actualVersion}），请重新加载`); this.name = 'VersionConflictError' }
}
export async function load(): Promise<Database | null> {
  const db = await connect()
  try { const value: unknown = await db.get(storeName, key); return value === undefined ? null : validateDatabase(value) } finally { db.close() }
}
const listeners = new Set<() => void>()
let channel: BroadcastChannel | undefined
const notify = () => { for (const listener of listeners) { try { listener() } catch (error) { console.error('比分更新订阅失败', error) } } }
function getChannel() {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(channelName)
    channel.onmessage = notify
    // Node's BroadcastChannel otherwise keeps command-line tests alive.
    ;(channel as BroadcastChannel & { unref?: () => void }).unref?.()
  }
  return channel
}
/** Version zero represents the empty store; the successful write advances it to one. */
export async function save(input: Database, expectedVersion: number): Promise<Database> {
  const value = validateDatabase(input)
  assert(Number.isSafeInteger(expectedVersion) && expectedVersion >= 0 && expectedVersion < Number.MAX_SAFE_INTEGER, '预期版本无效')
  const db = await connect()
  try {
    const tx = db.transaction(storeName, 'readwrite')
    const current = await tx.store.get(key) as Database | undefined
    const actual = current === undefined ? 0 : validateDatabase(current).version
    if (actual !== expectedVersion) {
      tx.abort(); await tx.done.catch(() => undefined)
      throw new VersionConflictError(expectedVersion, actual)
    }
    value.version = actual + 1
    await tx.store.put(value, key)
    await tx.done
    notify()
    try { getChannel()?.postMessage({ version: value.version }) } catch (error) { console.error('比分更新广播失败', error) }
    return structuredClone(value)
  } finally { db.close() }
}
export function subscribe(callback: () => void): () => void {
  listeners.add(callback); getChannel()
  return () => { listeners.delete(callback); if (!listeners.size) { channel?.close(); channel = undefined } }
}
