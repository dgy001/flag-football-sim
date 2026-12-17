import { clockReasons, type Match, type OccurrenceContext, type Play, type PlayerStats, type Roster, type Snapshot, type TeamStats } from './types'
import type { ClockContext, ClockIntent, CompletePlayInput } from './collaboration'
import { periodSeconds } from './rules'

const copyRoster = (roster: Roster[]): Roster[] => roster.map(row => ({ teamId: row.teamId, participants: [...row.participants], field: [...row.field] }))

const playerStats = (): PlayerStats => ({ attempts: 0, completions: 0, passYards: 0, passTD: 0, intercepted: 0, rushes: 0, rushYards: 0, rushTD: 0, receptions: 0, receiveYards: 0, receiveTD: 0, flags: 0, interceptions: 0, defenseTD: 0 })
const teamStats = (): TeamStats => ({ score: 0, passYards: 0, rushYards: 0, touchdowns: 0, extra: 0, turnovers: 0, drives: 0 })

/** Replay insertion order; timestamps describe the clock, not event ordering. */
export function snapshot(match: Match): Snapshot {
  const state: Snapshot = { status: '未开始', period: 1, remaining: periodSeconds(match.rules, 1), runningSince: null, possession: '', drive: 0, roster: copyRoster(match.initialRoster), players: {}, teams: {}, quarters: {}, positions: {}, startedAt: null, endedAt: null }
  for (const id of [match.home, match.away]) if (id) { state.teams[id] = teamStats(); state.quarters[id] = [] }
  const player = (id?: string) => id ? (state.players[id] ??= playerStats()) : undefined
  const opponent = (id: string) => id === match.home ? match.away : match.home
  const addScore = (id: string, points: number, period: number) => {
    const team = state.teams[id]
    if (!team) return
    team.score += points
    const quarters = state.quarters[id]!
    while (quarters.length < period) quarters.push(0)
    quarters[period - 1]! += points
  }
  const possession = (id: string, force = false) => {
    if (!state.teams[id]) return
    if (force || state.possession !== id) { state.drive++; state.teams[id]!.drives++ }
    state.possession = id
  }
  const touchdown = (id: string, period: number) => { if (state.teams[id]) state.teams[id]!.touchdowns++; addScore(id, match.rules.touchdown, period) }
  const scored = new Set<string>()
  for (const event of match.events) {
    if (event.voided) continue
    const own = event.recordingMode === 'team'
    const observation = own || event.recordingMode === 'complete'
    const scoringTeam = event.type === 'pass' && event.defensiveTouchdown ? opponent(event.teamId) : event.teamId
    const scores = !event.scoreId || !scored.has(scoringTeam + ':' + event.scoreId)
    const hasScore = event.touchdown || event.defensiveTouchdown || event.type === 'score' || (event.type === 'conversion' && event.conversionSuccess)
    if (hasScore && event.scoreId) scored.add(scoringTeam + ':' + event.scoreId)
    // Team observations never reset the authoritative clock or period.
    if (event.type !== 'position' && ((!observation && !['penalty', 'conversion'].includes(event.type)) || ['clock', 'period', 'finish', 'confirm', 'forfeit'].includes(event.type))) {
      state.period = event.period
      state.remaining = event.remaining
      if (state.runningSince) state.runningSince = event.createdAt
    }
    const offense = state.teams[event.teamId]
    const defenseId = opponent(event.teamId)
    const yards = event.yards ?? 0
    switch (event.type) {
      case 'clock':
        state.status = event.status ?? (event.running ? '进行中' : '暂停')
        state.runningSince = event.running && state.status === '进行中' ? event.createdAt : null
        if (state.status === '进行中') state.startedAt ??= event.createdAt
        break
      case 'period':
        state.period = event.nextPeriod ?? event.period + 1
        state.remaining = periodSeconds(match.rules, state.period)
        state.runningSince = null
        state.status = '阶段结束'
        if (event.roster) state.roster = copyRoster(event.roster)
        break
      case 'substitution': {
        if (event.roster) state.roster = copyRoster(event.roster)
        else {
          const row = state.roster.find(r => r.teamId === event.teamId)
          const index = row?.field.indexOf(event.playerId ?? '') ?? -1
          if (row && index >= 0 && event.targetId) row.field[index] = event.targetId
        }
        break
      }
      case 'possession': possession(event.teamId, true); break
      case 'pass': {
        if (!observation) possession(event.teamId)
        const passer = player(event.playerId)
        if (passer) passer.attempts++
        if (event.result === 'complete') {
          if (passer) { passer.completions++; passer.passYards += yards }
          const receiver = player(event.targetId)
          if (receiver) { receiver.receptions++; receiver.receiveYards += yards }
          if (offense) offense.passYards += yards
          if (event.touchdown && scores) { if (passer) passer.passTD++; if (receiver) receiver.receiveTD++; touchdown(event.teamId, event.period) }
        }
        if (event.result === 'intercepted') {
          if (passer) passer.intercepted++
          if (offense) offense.turnovers++
          const defender = own ? undefined : player(event.defenderId)
          if (defender) defender.interceptions++
          if (!observation) possession(defenseId)
          if (!own && event.defensiveTouchdown && scores) { if (defender) defender.defenseTD++; touchdown(defenseId, event.period) }
        }
        break
      }
      case 'run': {
        if (!observation) possession(event.teamId)
        const runner = player(event.playerId)
        if (runner) { runner.rushes++; runner.rushYards += yards }
        if (offense) offense.rushYards += yards
        if (event.touchdown && scores) { if (runner) runner.rushTD++; touchdown(event.teamId, event.period) }
        break
      }
      case 'flag': { const defender = player(event.playerId); if (defender) defender.flags++; break }
      case 'interception': {
        // For a standalone interception teamId is the intercepting (defensive) team.
        const defender = player(event.playerId ?? event.defenderId)
        if (defender) defender.interceptions++
        const passer = own ? undefined : player(event.targetId)
        if (passer) { passer.attempts++; passer.intercepted++ }
        const losing = own ? undefined : state.teams[defenseId]
        if (losing) losing.turnovers++
        if (!observation) possession(event.teamId)
        if ((event.defensiveTouchdown || event.touchdown) && scores) { if (defender) defender.defenseTD++; touchdown(event.teamId, event.period) }
        break
      }
      case 'score': {
        const points = event.points ?? (event.scoreKind === 'extra' ? match.rules.extra : event.scoreKind === 'safety' ? match.rules.safety : 0)
        if (scores) addScore(event.teamId, points, event.period)
        if (scores && event.scoreKind === 'extra' && offense) offense.extra += points
        break
      }
      case 'conversion': {
        if (!event.conversionSuccess && event.countStats) {
          const athlete = player(event.playerId)
          if (event.conversionKind === 'pass' && athlete) athlete.attempts++
          if (event.conversionKind === 'run' && athlete) { athlete.rushes++; athlete.rushYards += yards }
        }
        if (event.conversionSuccess && scores) {
          const points = event.points ?? 0
          addScore(event.teamId, points, event.period)
          if (offense) offense.extra += points
          if (event.countStats) {
            const athlete = player(event.playerId)
            if (event.conversionKind === 'run' && athlete) { athlete.rushes++; athlete.rushYards += yards; athlete.rushTD++ }
            if (event.conversionKind === 'pass' && athlete) { athlete.attempts++; athlete.completions++; athlete.passYards += yards; athlete.passTD++; const receiver = player(event.targetId); if (receiver) { receiver.receptions++; receiver.receiveYards += yards; receiver.receiveTD++ } }
            if (event.conversionKind === 'interception-return' && athlete) { athlete.interceptions++; athlete.defenseTD++ }
          }
        }
        break
      }
      case 'correction':
        if (event.totalOnly) { const team = state.teams[event.teamId]; if (team) team.score += event.points ?? 0 }
        else addScore(event.teamId, event.points ?? 0, event.period)
        break
      case 'finish': state.status = '待确认'; state.runningSince = null; state.endedAt = event.createdAt; break
      case 'confirm': state.status = '已确认'; state.runningSince = null; state.endedAt ??= event.createdAt; break
      case 'position':
        if (event.playerId) {
          if (event.positions?.length) state.positions[event.playerId] = [...event.positions]
          else delete state.positions[event.playerId]
        }
        break
      case 'forfeit':
        for (const id of [match.home, match.away]) {
          const final = id === event.teamId ? 0 : 24
          addScore(id, final - (state.teams[id]?.score ?? 0), event.period)
        }
        state.status = '待确认'; state.runningSince = null; state.endedAt = event.createdAt
        break
    }
    if(!own&&(event.recordingMode!=='complete'||event.ending==='flag')&&event.defenderId&&(event.type==='run'||(event.type==='pass'&&event.result==='complete'))){const defender=player(event.defenderId);if(defender)defender.flags++}
    if(!own&&event.recordingMode==='complete'&&event.result==='intercepted'&&event.ending==='flag'&&event.returnFlaggerId){const flagger=player(event.returnFlaggerId);if(flagger)flagger.flags++}
    if (event.turnover && !(event.type === 'pass' && event.result === 'intercepted') && event.type !== 'interception') {
      const losingTeam = own && event.type === 'flag' ? undefined : event.type === 'flag' ? state.teams[defenseId] : offense
      if (losingTeam) losingTeam.turnovers++
      if (!observation) possession(event.type === 'flag' ? event.teamId : defenseId)
    } else if (!observation && event.endDrive && event.type !== 'interception' && !(event.type === 'pass' && event.result === 'intercepted')) state.possession = ''
  }
  return state
}

/** All unresolved modern stops block control transitions, including older stops in the tail. */
export function pendingClockReasons(match: Match): Play[] { return match.events.filter(e => !e.voided && e.type === 'clock' && e.reasonPending === true) }

/** Pure shared clock transition. Caller validates the returned match and persists its audits atomically. */
export function applyClockIntent(match: Match, intent: ClockIntent, context: ClockContext): Match {
  const next = structuredClone(match)
  const state = snapshot(next)
  const now = Date.parse(context.at)
  if (!Number.isFinite(now)) throw new Error('计时时间无效')
  if (!['start', 'stop', 'resume', 'adjust', 'reason', 'expire'].includes(intent.action)) throw new Error('未知计时操作')
  if (intent.eventId !== undefined && (typeof intent.eventId !== 'string' || !intent.eventId.trim())) throw new Error('停表事件 ID 无效')
  if (intent.detail !== undefined && typeof intent.detail !== 'string') throw new Error('停表说明无效')
  if (intent.reason !== undefined && !clockReasons.includes(intent.reason)) throw new Error('计时原因无效')
  if (intent.remaining !== undefined && (!Number.isFinite(intent.remaining) || intent.remaining < 0)) throw new Error('调整时间无效')
  const requireReason = () => {
    if (!intent.reason || !clockReasons.includes(intent.reason) || ['expired', 'period', 'finished'].includes(intent.reason)) throw new Error('请选择人工停表原因')
    if (intent.detail !== undefined && typeof intent.detail !== 'string') throw new Error('停表说明无效')
    if (intent.reason === 'other' && !intent.detail?.trim()) throw new Error('其他原因必须填写说明')
  }
  const addAudit = (before: Play | null, after: Play, reason: string) => next.audit.push({ id: context.id + ':audit', eventId: after.id, before, after: structuredClone(after), at: context.at, operator: context.operator, reason, sessionId: context.sessionId, role: context.role, teamId: context.actorTeamId })
  if (intent.action === 'reason') {
    requireReason()
    const event = next.events.find(e => e.id === intent.eventId && !e.voided && e.type === 'clock' && e.reasonPending)
    if (!event) throw new Error('停表事件不存在或原因已补齐')
    const before = structuredClone(event)
    event.clockReason = intent.reason; event.clockDetail = intent.detail?.trim(); event.reasonPending = false; event.updatedAt = context.at
    addAudit(before, event, '补齐停表原因')
    return next
  }
  if (['待确认', '已确认'].includes(state.status)) throw new Error('比赛已结束，禁止计时操作')
  const running = state.runningSince !== null
  if (intent.action === 'start' || intent.action === 'resume') {
    if (pendingClockReasons(next).length) throw new Error('请先补齐所有停表原因')
    if (running) throw new Error('时钟已经运行')
    if (intent.action === 'start' && state.startedAt) throw new Error('比赛已开始，请使用恢复计时')
    if (intent.action === 'resume' && !state.startedAt) throw new Error('比赛尚未开始')
    if (state.remaining <= 0) throw new Error('本节时间已到，请调整时间或换节')
  }
  if (intent.action === 'stop' && running && remaining(state, now) === 0) return applyClockIntent(next, { action: 'expire' }, context)
  // Two simultaneous stop intents are idempotent in state: neither can resume the clock.
  if (intent.action === 'stop' && !running) return next
  if (intent.action === 'expire' && (!running || remaining(state, now) > 0)) return next
  if (intent.action === 'adjust') {
    requireReason()
    if (!Number.isFinite(intent.remaining) || intent.remaining! < 0 || intent.remaining! > periodSeconds(match.rules, state.period)) throw new Error('调整时间无效')
  }
  const play: Play = { matchId: next.id, type: 'clock', teamId: '', period: state.period, remaining: remaining(state, now), running: false, status: '暂停', createdAt: context.at, updatedAt: context.at, ...context, clockAction: intent.action, recordingMode: 'team' }
  if (intent.action === 'start' || intent.action === 'resume') { play.running = true; play.status = '进行中' }
  if (intent.action === 'stop') play.reasonPending = true
  if (intent.action === 'expire') { play.remaining = 0; play.clockReason = 'expired' }
  if (intent.action === 'adjust') { play.previousRemaining = play.remaining; play.remaining = intent.remaining!; play.clockReason = intent.reason; play.clockDetail = intent.detail?.trim() }
  next.events.push(play); addAudit(null, play, intent.action === 'stop' ? '立即停表，原因待补' : '计时操作：' + intent.action)
  return next
}

/** Authoritative expiry is an event, so zero stays stopped after reload and permits buzzer plays. */
export function expireClock(match: Match, context: ClockContext): Match { return applyClockIntent(match, { action: 'expire' }, context) }

/** Remaining clock time in seconds, derived without mutating the saved snapshot. */
export function remaining(state: Snapshot, now = Date.now()): number {
  if (!state.runningSince || state.status !== '进行中') return Math.max(0, state.remaining)
  const elapsed = Math.max(0, (now - Date.parse(state.runningSince)) / 1000)
  return Math.max(0, state.remaining - Math.floor(elapsed))
}

/** Resolve equal-clock transitions by captured context, never by save timestamps.
 * Legacy records lack an anchor: choose the latest matching insertion-order prefix.
 */
export function occurrenceSnapshot(match: Match, period: number, seconds: number, context?: Partial<OccurrenceContext>): Snapshot {
 const eligible = (event: Play) => event.type === 'period'
  ? (event.nextPeriod ?? event.period + 1) <= period
  : event.period < period || (event.period === period && event.remaining >= seconds)
 const matches = (state: Snapshot) => state.period === period && !!state.startedAt
  && (context?.possession === undefined || state.possession === context.possession)
  && (context?.field === undefined || (state.roster.flatMap(row => row.field).length === context.field.length && state.roster.flatMap(row => row.field).every(id => context.field!.includes(id))))
 if (context?.afterEventId !== undefined) {
  const index = context.afterEventId === '' ? -1 : match.events.findIndex(event => event.id === context.afterEventId)
  if (index < 0 && context.afterEventId !== '') throw new Error('发生上下文关联事件不存在')
  const state = snapshot({...match, events: match.events.slice(0, index + 1).filter(eligible)})
  if (!matches(state)) throw new Error('发生上下文与比赛历史不一致')
  return state
 }
 const events = match.events.filter(eligible)
 if (!context) return snapshot({...match, events})
 for (let end = events.length; end >= 0; end--) {
  const state = snapshot({...match, events: events.slice(0, end)})
  if (matches(state)) return state
  // Only equal-clock transitions are ambiguous; never erase earlier history.
  const last = events[end - 1]
  if (!last || last.period !== period || last.remaining !== seconds) break
 }
 throw new Error('发生上下文与比赛历史不一致')
}

/** Pure full-observation append, shared by IndexedDB and the LAN transaction. */
export function applyCompletePlay(match: Match, input: CompletePlayInput, context: ClockContext): Match {
 const next = structuredClone(match)
 if (!input || !['pass', 'run'].includes(input.type)) throw new Error('完整进攻类型无效')
 if (!input.context || typeof input.context.possession !== 'string' || !Array.isArray(input.context.field) || !input.context.field.every(id => typeof id === 'string')) throw new Error('缺少填写时的球权和场上名单')
 const state = snapshot(match)
 if (input.context.afterEventId !== undefined && typeof input.context.afterEventId !== 'string') throw new Error('发生上下文关联事件无效')
 if (input.backfillReason !== undefined && (typeof input.backfillReason !== 'string' || !input.backfillReason.trim())) throw new Error('补记必须填写原因')
 if (['待确认','已确认'].includes(state.status) && !next.events.some(event => event.id === (input.id ?? context.id))) throw new Error('比赛已结束，请先开启修正模式')
 if (!input.backfillReason && !next.events.some(event => event.id === (input.id ?? context.id))) {
  if (input.period !== state.period) throw new Error('填写期间已换节，请核对或填写补记原因')
  if (input.context.possession !== state.possession) throw new Error('填写期间球权已变化，请核对后重新提交')
  const field = state.roster.flatMap(row => row.field)
  for (const id of [input.playerId, input.targetId, input.defenderId, input.returnFlaggerId].filter(Boolean) as string[]) {
   if (!input.context.field.includes(id) || !field.includes(id)) throw new Error('参与球员已离场或不在填写时的名单，请核对')
  }
 }
 if (input.backfillReason !== undefined && (typeof input.backfillReason !== 'string' || !input.backfillReason.trim())) throw new Error('补记必须填写原因')
 const id = input.id ?? context.id
 const existing = next.events.find(event => event.id === id)
 if (!input.roundId?.trim()) throw new Error('完整进攻缺少回合编号')
 if (!existing && next.events.some(event => !event.voided && event.recordingMode === 'complete' && event.roundId === input.roundId)) throw new Error('该回合已有完整进攻，请修正原记录')
 if (!existing) {
  validateOccurrence(match, input.period, input.remaining, context.at)
  for (const playerId of [input.playerId, input.targetId, input.defenderId, input.returnFlaggerId].filter(Boolean) as string[]) {
   if (!input.context.field.includes(playerId)) throw new Error('参与球员不在填写时的场上名单')
  }
 }
 const play: Play = {
  id, matchId: match.id, type: input.type, teamId: input.teamId, playerId: input.playerId,
  targetId: input.targetId, defenderId: input.defenderId, returnFlaggerId: input.returnFlaggerId, result: input.result, yards: input.yards,
  ending: input.ending, note: input.note, defensiveTouchdown: input.defensiveTouchdown,
  touchdown: input.ending === 'touchdown' && input.result !== 'intercepted',
  period: input.period, remaining: input.remaining, roundId: input.roundId, scoreId: input.scoreId,
  backfillReason: input.backfillReason, recordingMode: 'complete', occurrenceContext: structuredClone(input.context),
  createdAt: context.at, updatedAt: context.at, operator: context.operator,
  sessionId: context.sessionId, role: context.role, actorTeamId: context.actorTeamId,
 }
 if (existing) {
  const fields = ['type','teamId','playerId','targetId','defenderId','returnFlaggerId','result','yards','ending','note','defensiveTouchdown','touchdown','period','remaining','roundId','scoreId','backfillReason','recordingMode'] as const
  if (fields.every(key => existing[key] === play[key])) return next
  throw new Error('事件 ID 已用于不同内容')
 }
 next.events.push(play)
 next.audit.push({id: context.id + ':audit', eventId: id, before: null, after: structuredClone(play), at: context.at, operator: context.operator, reason: input.backfillReason ? '补记完整进攻：' + input.backfillReason : '完整进攻', sessionId: context.sessionId, role: context.role, teamId: context.actorTeamId})
 return next
}

/** Remove fields made inapplicable by a corrected full-play result. */
export function normalizeCompletePlay(play: Play): Play {
 if (play.recordingMode !== 'complete') return play
 if (play.type === 'run') { delete play.result; delete play.targetId; delete play.defensiveTouchdown; delete play.returnFlaggerId }
 if (play.type === 'pass' && play.result === 'incomplete') {
  delete play.yards; delete play.ending; delete play.defenderId; delete play.defensiveTouchdown; delete play.returnFlaggerId
 } else if (play.result !== 'intercepted') {
  delete play.defensiveTouchdown; delete play.returnFlaggerId
  if (play.ending !== 'flag') delete play.defenderId
 } else if (play.ending !== 'flag') delete play.returnFlaggerId
 play.touchdown = play.ending === 'touchdown' && play.result !== 'intercepted'
 return play
}

/** Occurrences may be older than save time, but cannot lie ahead of the authoritative clock. */
export function validateOccurrence(match: Match, period: number, seconds: number, savedAt: string): void {
 const state = snapshot(match)
 if (!Number.isInteger(period) || period < 1 || period > state.period) throw new Error('发生节次无效或尚未开始')
 const duration = periodSeconds(match.rules, period)
 if (!Number.isFinite(seconds) || seconds < 0 || seconds > duration) throw new Error('发生时间超出本节范围')
 if (period === state.period && seconds < remaining(state, Date.parse(savedAt))) throw new Error('发生时间晚于当前比赛时间，请核对')
}
