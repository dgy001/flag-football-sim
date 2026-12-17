import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { seed } from '../src/data/seed'
import { validateDatabase } from '../src/repositories'
import { normalizeCompletePlay, applyCompletePlay, applyClockIntent, expireClock, remaining, snapshot } from '../src/domain/reducer'
import { validateMatch } from '../src/domain/validation'
import { deriveFixtures, resolveFixtures } from '../src/domain/standings'
import type { Database, Match, Play } from '../src/domain/types'
import type { Command, Role, Session } from '../src/domain/collaboration'
export class HttpError extends Error { constructor(public status: number, message: string) { super(message) } }
function check(value: unknown, message: string, status = 400): asserts value { if(!value) throw new HttpError(status, message) }
function validateNewScore(play: Partial<Play>){
 if(play.type==='score'){
  check(Number.isInteger(play.points)&&play.points!>0,'请填写裁判确认的明确分值')
  check(play.playerId||play.note?.trim(),'球队得分必须填写原因')
 }
}
interface Stored { db: Database; sessions: Record<string, Session>; codes: Record<string, { role: Role; matchId: string }>; receipts: Record<string, string> }
const key = () => randomBytes(24).toString('hex')
export class SharedService {
 private data!: Stored
 private queue: Promise<unknown> = Promise.resolve()
 readonly serverGeneration = randomUUID()
 readonly hostKey: string
 readonly listeners = new Set<() => void>()
 constructor(private file: string, hostKey = key()) { this.hostKey = hostKey }
 async init() { try { const data = JSON.parse(await readFile(this.file, 'utf8')) as Stored; validateDatabase(data.db); this.data = data } catch(e) { if((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; this.data = { db: seed(), sessions: {}, codes: {}, receipts: {} }; await this.persist(this.data) } return this }
 private async persist(data: Stored) { await mkdir(dirname(this.file), { recursive: true }); const temporary = this.file + '.tmp'; await writeFile(temporary, JSON.stringify(data), { mode: 0o600 }); await rename(temporary, this.file) }
 private serial<T>(fn: (draft: Stored) => Promise<T> | T): Promise<T> { const task = this.queue.then(async()=>{ const draft = structuredClone(this.data); const result = await fn(draft); await this.persist(draft); this.data = draft; for(const listener of this.listeners) listener(); return result }); this.queue = task.catch(()=>{}); return task }
 state(token?: string) { return { db: structuredClone(this.data.db), serverNow: Date.now(), serverGeneration: this.serverGeneration, ...(token && this.data.sessions[token] ? { session: this.data.sessions[token] } : {}) } }
 session(token?: string) { const session = token && this.data.sessions[token]; check(session, '比赛会话已失效，请重新加入', 401); return session }
 async create(matchId: string, operator: string, hostKey: string) { check(hostKey === this.hostKey, '需要主机终端显示的管理密钥', 403); return this.serial(d=>{ this.match(d.db, matchId); check(operator?.trim(), '请填写操作者'); const joinCodes = { referee: key(), home: key(), away: key() }; for(const role of ['referee','home','away'] as const) d.codes[joinCodes[role]] = { role, matchId }; const token = key(); const session = this.makeSession(d.db, matchId, 'referee', operator); d.sessions[token] = session; return { token, session, joinCodes, db: d.db, serverNow: Date.now(), serverGeneration: this.serverGeneration } }) }
 async join(code: string, operator: string) { return this.serial(d=>{ const invite = d.codes[code]; check(invite, '加入码无效', 403); check(operator?.trim(), '请填写操作者'); const token = key(); const session = this.makeSession(d.db, invite.matchId, invite.role, operator); d.sessions[token] = session; return { token, session, db: d.db, serverNow: Date.now(), serverGeneration: this.serverGeneration } }) }
 async connect(matchId: string, operator: string) { return this.serial(d=>{ this.match(d.db, matchId); check(typeof operator === 'string' && operator.trim(), '请填写操作者'); const token = key(); const session = this.makeSession(d.db, matchId, 'referee', operator); d.sessions[token] = session; return { token, session, db: d.db, serverNow: Date.now(), serverGeneration: this.serverGeneration } }) }
 async leave(token: string) { return this.serial(d=>{ delete d.sessions[token]; return { ok: true } }) }
 private makeSession(db: Database, matchId: string, role: Role, operator: string): Session { const m = this.match(db, matchId); return { id: randomUUID(), role, teamId: role === 'home' ? m.home : role === 'away' ? m.away : '', matchId, operator: operator.trim() } }
 private match(db: Database, id: string) { const match = db.matches.find(m=>m.id === id); check(match, '找不到比赛'); return match }
 /** Called by the server heartbeat and before state reads; safe across concurrent ticks. */
 async expireDue(now = Date.now()) {
  if (!this.data.db.matches.some(m => { const s = snapshot(m); return !!s.runningSince && remaining(s, now) === 0 })) return
  return this.serial(d => {
   let changed = false
   for (const m of d.db.matches) {
    const state = snapshot(m)
    if (!state.runningSince || remaining(state, now) > 0) continue
    const next = expireClock(m, { id: randomUUID(), at: new Date(now).toISOString(), operator: '系统计时' })
    validateMatch(next, d.db.players); Object.assign(m, next); changed = true
   }
   if (changed) d.db.version++
  })
 }
 async command(token: string, command: Command) {
  return this.serial(d=>{
   const actor = d.sessions[token]; check(actor, '请先加入比赛会话', 401); check(typeof command.id === 'string' && command.id.length > 0, '命令需要唯一 ID');
   const receiptKey = actor.id + ':' + command.id; const fingerprint = JSON.stringify(command)
   if(d.receipts[receiptKey]) { check(d.receipts[receiptKey] === fingerprint, '命令 ID 已用于不同内容', 409); return { db: d.db, serverNow: Date.now(), serverGeneration: this.serverGeneration } }
   if(command.kind === 'clock') {
    if(command.expectedVersion !== undefined) check(command.expectedVersion === d.db.version, '数据版本冲突，请核对最新记录后重新提交', 409)
   } else if('expectedVersion' in command && command.kind !== 'add' && command.kind !== 'completePlay') check(command.expectedVersion === d.db.version, '数据版本冲突，请核对最新记录后重新提交', 409)
   const match = 'matchId' in command ? this.match(d.db, command.matchId) : undefined
   if(match) check(match.id === actor.matchId, '比赛会话不属于本场比赛', 403)
   const audit = (m: Match, before: Play | null, after: Play, reason: string) => m.audit.push({ id: randomUUID(), eventId: after.id, before, after: structuredClone(after), at: after.updatedAt, operator: actor.operator, reason, sessionId: actor.id, role: actor.role, teamId: actor.teamId })
   const identity = { operator: actor.operator, sessionId: actor.id, role: actor.role, actorTeamId: actor.teamId }
   if(command.kind === 'completePlay') {
    check(Number.isSafeInteger(command.expectedVersion) && command.expectedVersion >= 0 && command.expectedVersion <= d.db.version, '数据版本无效', 409)
    const next = applyCompletePlay(match!, command.play, { id: command.id, at: new Date().toISOString(), ...identity })
    validateMatch(next, d.db.players); Object.assign(match!, next)
   } else if(command.kind === 'clock') {
    const m = match!
    const next = applyClockIntent(m, command, { id: command.id, at: new Date().toISOString(), ...identity })
    validateMatch(next, d.db.players); Object.assign(m, next)
   } else if(command.kind === 'transaction') {
    const m = match!; check(typeof command.reason === 'string' && command.reason.trim(), '请填写裁定原因'); check(Array.isArray(command.changes) && command.changes.length > 0, '没有裁定变更')
    check(!['待确认','已确认'].includes(snapshot(m).status), '比赛已结束，请先开启修正模式')
    const at = new Date().toISOString(); const touched = new Set<string>()
    for (const change of command.changes) {
     if(change.kind === 'revise') {
      check(!touched.has(change.eventId), '同一事务不能重复修改事件'); touched.add(change.eventId)
      const index = m.events.findIndex(e => e.id === change.eventId); check(index >= 0, '事件不存在：' + change.eventId)
      const before = structuredClone(m.events[index]!); const after: Play = { ...before, ...structuredClone(change.patch), id: before.id, matchId: before.matchId, createdAt: before.createdAt, updatedAt: at, operator: before.operator, sessionId: before.sessionId, role: before.role, actorTeamId: before.actorTeamId, recordingMode: before.recordingMode }
      normalizeCompletePlay(after); m.events[index] = after; audit(m, before, after, command.reason)
     } else if(change.kind === 'add') {
      validateNewScore(change.play)
      const state = snapshot(m); const play: Play = { ...structuredClone(change.play), id: change.play.id ?? randomUUID(), matchId: m.id, period: state.period, remaining: remaining(state), createdAt: at, updatedAt: at, ...identity, recordingMode: 'team' }
      check(!play.voided, '新增记录不能已撤销'); check(!m.events.some(e=>e.id===play.id), '事件 ID 重复'); m.events.push(play); audit(m, null, play, command.reason)
     } else throw new HttpError(400, '未知裁定操作')
    }
    try { validateMatch(m, d.db.players) } catch(error) { throw new HttpError(400, '裁定导致后续记录无效：' + (error instanceof Error ? error.message : String(error))) }
   } else if(command.kind === 'add') {
    validateNewScore(command.play)
    const m = match!; const at = new Date().toISOString(); const state = snapshot(m)
    const play: Play = { ...command.play, id: command.play.id ?? command.id, matchId: m.id, createdAt: at, updatedAt: at, ...identity, recordingMode: 'team' }
    check(!play.voided, '新增记录不能已撤销')
    if (play.type === 'period') play.clockReason = 'period'
    if (play.type === 'finish') play.clockReason = 'finished'
    if(!['pass','run','flag','interception','score'].includes(play.type)) check(command.expectedVersion === d.db.version, '数据版本冲突，请核对最新状态后操作', 409)
    const duplicate = m.events.find(e=>e.id === play.id)
    if(duplicate) { check(duplicate.sessionId === actor.id, '事件 ID 冲突', 409); const clean = (e: Play) => { const { createdAt: _created, updatedAt: _updated, ...rest } = e; void _created; void _updated; return rest }; check(JSON.stringify(clean(duplicate)) === JSON.stringify(clean(play)), '事件 ID 已用于不同内容', 409) }
    else { if(!['clock','period'].includes(play.type)) { play.period = state.period; play.remaining = remaining(state) } else if(play.type === 'clock' && command.play.remaining === undefined) play.remaining = remaining(state); m.events.push(play); validateMatch(m, d.db.players); audit(m, null, play, '新增事件') }
   } else if(command.kind === 'revise') {
    const m = match!; check(command.reason?.trim(), '请填写修正原因'); const index = m.events.findIndex(e=>e.id === command.eventId); check(index >= 0, '事件不存在'); const before = structuredClone(m.events[index]!); check(!['待确认','已确认'].includes(snapshot(m).status), '比赛已结束，请先开启修正模式')
    const patch = structuredClone(command.patch); const after = { ...before, ...patch, id: before.id, matchId: before.matchId, createdAt: before.createdAt, updatedAt: new Date().toISOString(), operator: before.operator, sessionId: before.sessionId, role: before.role, actorTeamId: before.actorTeamId, recordingMode: before.recordingMode }
    normalizeCompletePlay(after); m.events[index] = after; validateMatch(m, d.db.players); audit(m, before, after, command.reason)
   } else if(command.kind === 'reopen') {
check(command.reason?.trim(), '请填写修正原因'); const m = match!; const state = snapshot(m); const at = new Date().toISOString()
    for(const play of m.events) if(!play.voided && ['finish','confirm','forfeit'].includes(play.type)) { const before = structuredClone(play); play.voided = true; play.updatedAt = at; audit(m, before, play, command.reason) }
    const play: Play = { id: randomUUID(), matchId: m.id, teamId: m.home, type: 'clock', period: state.period, remaining: remaining(state), running: false, status: '暂停', createdAt: at, updatedAt: at, ...identity }; m.events.push(play); audit(m, null, play, command.reason)
   } else if(command.kind === 'manage') {
check(Array.isArray(command.changes) && command.changes.length > 0, '没有管理变更')
    for(const change of command.changes) {
     if(change.kind === 'players') d.db.players = structuredClone(change.players)
     else if(change.kind === 'teams') d.db.teams = structuredClone(change.teams)
     else { check(change.matchId === actor.matchId, '只能管理会话所属比赛', 403); const m = this.match(d.db, change.matchId); if(change.kind === 'prepare') { check(!snapshot(m).startedAt && !m.events.some(e=>!e.voided && !['clock','possession'].includes(e.type)), '已开赛，不能重设初始名单'); m.rules = structuredClone(change.rules); m.initialRoster = structuredClone(change.initialRoster) } else if(change.kind === 'resetDemo') { check(m.demo, '只能清空模拟赛'); m.events = []; m.audit = [] } else throw new HttpError(400, '未知管理操作') }
    }
   } else if(command.kind === 'import') { check(command.database, '缺少备份'); d.db = validateDatabase(command.database); /* Restore starts a new receipt timeline; the import itself is acknowledged below. */ d.receipts = {} }
   else throw new HttpError(400, '未知命令')
   const previous = this.data.db
   const derived = deriveFixtures(d.db)
   for(const m of previous.matches.filter(m=>['半决赛','决赛'].includes(m.stage) && snapshot(m).startedAt)) {
    const current = d.db.matches.find(x=>x.id === m.id), fixture = derived[m.id]
    check(current && fixture && current.home === m.home && current.away === m.away && fixture.home === m.home && fixture.away === m.away, '此修改会改变已开赛淘汰赛的晋级队伍')
   }
   // Prepared rosters and histories must stay attached to the teams they describe.
   for(const m of d.db.matches.filter(m=>['半决赛','决赛'].includes(m.stage) && (m.initialRoster.length || m.events.some(e=>!e.voided)))) {
    const fixture = derived[m.id]
    check(!fixture || (fixture.home === m.home && fixture.away === m.away), '此修改会改变已有名单或记录的淘汰赛晋级队伍')
   }
   const resolved = resolveFixtures(d.db)
   d.db = validateDatabase(resolved); d.db.version = previous.version + 1; d.receipts[receiptKey] = fingerprint
   return { db: d.db, serverNow: Date.now(), serverGeneration: this.serverGeneration }
  })
 }
}
