import { occurrenceSnapshot, validateOccurrence, pendingClockReasons, snapshot } from './reducer'
import { periodGender, periodSeconds } from './rules'
import { clockReasons, type Match, type Play, type Player, type Roster } from './types'

const sports = new Set<Play['type']>(['pass', 'run', 'flag', 'interception', 'score', 'penalty', 'conversion', 'possession', 'substitution'])
const terminal = new Set(['待确认', '已确认'])
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message) }

function validateRoster(match: Match, roster: Roster[], players: Player[], full: boolean): void {
  assert(roster.length === 2, '双方必须各有一份阵容')
  assert(new Set(roster.map(r => r.teamId)).size === 2, '阵容球队重复')
  for (const row of roster) {
    assert(row.teamId === match.home || row.teamId === match.away, '阵容球队不属于本场比赛')
    assert(new Set(row.participants).size === row.participants.length, '参赛名单有重复球员')
    assert(new Set(row.field).size === row.field.length, '场上球员重复')
    assert(row.field.length <= match.rules.players, '场上人数超过规则上限')
    if (full) assert(row.field.length === match.rules.players, '开赛时场上人数必须满足规则')
    for (const id of row.participants) {
      const player = players.find(p => p.id === id)
      assert(player && player.teamId === row.teamId, '参赛球员不存在或不属于该队')
      assert(player.gender === '男' || player.gender === '女', '球员性别无效')
      assert(match.demo || match.stage === '模拟赛' || !id.startsWith('demo-'), '演示球员不能加入正式比赛阵容')
    }
    for (const id of row.field) assert(row.participants.includes(id), '场上球员必须在参赛名单中')
  }
}

function checkEvent(match: Match, play: Play, players: Player[]): void {
  assert(['pass', 'run', 'flag', 'interception', 'score', 'substitution', 'possession', 'clock', 'period', 'finish', 'confirm', 'forfeit', 'correction', 'penalty', 'conversion', 'position'].includes(play.type), '未知事件类型')
  assert(play.matchId === match.id, '事件不属于本场比赛')
  assert(play.id.length > 0 && !match.events.some(e => e.id === play.id), '事件 ID 为空或重复')
  assert(Number.isInteger(play.period) && play.period >= 1, '节次必须为正整数')
  assert(Number.isFinite(play.remaining) && play.remaining >= 0, '剩余时间无效')
  assert(play.remaining <= periodSeconds(match.rules, play.period), '剩余时间超过本节时长')
  assert(Number.isFinite(Date.parse(play.createdAt)) && Number.isFinite(Date.parse(play.updatedAt)), '事件时间无效')
  assert(play.teamId === match.home || play.teamId === match.away || (!play.teamId && !sports.has(play.type) && !['forfeit', 'correction'].includes(play.type)), '事件球队不属于本场比赛')
  assert(play.recordingMode === undefined || ['team', 'complete'].includes(play.recordingMode), '统计归属模式无效')
  for (const key of ['roundId', 'scoreId', 'sessionId'] as const) if (play[key] !== undefined) assert(typeof play[key] === 'string' && play[key]!.length > 0, '关联标识无效')
  if (play.yards !== undefined) assert(Number.isFinite(play.yards), '码数必须为有限数字')
  if (play.points !== undefined) assert(Number.isInteger(play.points), '得分必须为整数')
  for (const key of ['totalOnly', 'reasonPending', 'conversionSuccess', 'countStats', 'running', 'voided', 'touchdown', 'defensiveTouchdown', 'turnover', 'endDrive'] as const) if (play[key] !== undefined) assert(typeof play[key] === 'boolean', `${key} 必须为布尔值`)
  for (const key of ['clockDetail', 'penaltyName', 'penaltyDetail', 'note'] as const) if (play[key] !== undefined) assert(typeof play[key] === 'string', `${key} 必须为字符串`)
  if (play.clockReason !== undefined) assert(clockReasons.includes(play.clockReason), '计时原因无效')
  if (play.clockAction !== undefined) assert(['start', 'stop', 'resume', 'adjust', 'reason', 'expire'].includes(play.clockAction) && play.type === 'clock', '计时操作无效')
  if (play.previousRemaining !== undefined) assert(Number.isFinite(play.previousRemaining) && play.previousRemaining >= 0, '调整前时间无效')
  if (play.reasonPending !== undefined) assert(play.type === 'clock' && play.clockAction === 'stop' && play.running === false && (!play.reasonPending || play.clockReason === undefined), '待补原因状态无效')
  if (play.clockReason === 'other') assert(play.clockDetail?.trim(), '其他原因必须填写说明')
  if (play.penaltyDecision !== undefined) assert(['accepted', 'declined', 'offsetting'].includes(play.penaltyDecision), '判罚选择无效')
  if (play.penaltyEffect !== undefined) assert(['retain', 'replay', 'possession'].includes(play.penaltyEffect), '判罚结果无效')
  if (play.conversionKind !== undefined) assert(['pass', 'run', 'interception-return', 'safety', 'kick', 'other'].includes(play.conversionKind), '附加档类型无效')
  if (play.ending !== undefined) assert(['flag', 'out', 'touchdown', 'other'].includes(play.ending), '结束方式无效')
  if (play.backfillReason !== undefined) assert(typeof play.backfillReason === 'string' && play.backfillReason.trim(), '补记必须填写原因')
  if (play.occurrenceContext !== undefined) {
    const context = play.occurrenceContext
    assert(context !== null && typeof context === 'object' && typeof context.possession === 'string' && Array.isArray(context.field) && context.field.every(id => typeof id === 'string') && new Set(context.field).size === context.field.length, '发生上下文无效')
    assert(context.afterEventId === undefined || typeof context.afterEventId === 'string', '发生上下文关联事件无效')
  }
  if (play.voided) return
  if (play.recordingMode === 'complete') assert(!terminal.has(snapshot(match).status), '比赛已结束，请先开启修正模式')
  const historical = play.recordingMode === 'complete' && !!play.backfillReason
  const state = historical ? occurrenceSnapshot(match, play.period, play.remaining, play.occurrenceContext ?? { possession: play.teamId }) : snapshot(match)
  if (play.recordingMode === 'complete') {
    validateOccurrence(match, play.period, play.remaining, play.createdAt)
    assert(play.type === 'pass' || play.type === 'run', '完整记录必须是传球或跑球')
    assert(play.roundId, '完整进攻必须有关联回合')
    assert(!match.events.some(e => !e.voided && e.recordingMode === 'complete' && e.roundId === play.roundId), '完整回合重复')
    if (play.type === 'run' || play.result !== 'incomplete') {
      assert(play.yards !== undefined && Number.isFinite(play.yards), '请明确填写码数，零码也须填写')
      assert(play.ending !== undefined, '请选择结束方式')
    } else assert(play.yards === undefined && play.ending === undefined && !play.defenderId && !play.returnFlaggerId, '未完成传球不能填写码数、结束方式或防守人')
    if (play.type === 'run') assert(play.result === undefined && !play.targetId && !play.defensiveTouchdown, '跑球不能包含传球或拦截结果')
    if (play.result === 'intercepted') {
      assert(play.defenderId && typeof play.defensiveTouchdown === 'boolean', '拦截必须选择防守球员和明确回攻结果')
      assert(play.defensiveTouchdown === (play.ending === 'touchdown'), '拦截回攻结果与结束方式不一致')
      if (play.ending === 'flag') assert(play.returnFlaggerId, '回攻拉旗必须选择原进攻方拉旗球员')
      else assert(!play.returnFlaggerId, '非拉旗回攻不能指定回攻拉旗球员')
    } else {
      assert(!play.defensiveTouchdown, '非拦截不能回攻达阵')
      assert(!play.returnFlaggerId, '非拦截不能指定回攻拉旗球员')
      assert(!!play.touchdown === (play.ending === 'touchdown'), '达阵与结束方式不一致')
      if (play.ending === 'flag') assert(play.defenderId, '拉旗必须选择拉旗球员')
      else assert(!play.defenderId, '非拉旗结束不能指定拉旗球员')
    }
    if (play.touchdown || play.defensiveTouchdown) assert(play.scoreId, '得分必须有关联编号')
    assert(play.turnover === undefined && play.endDrive === undefined, '完整记录不自动改变球权，请单独指定进攻方')
  }
  if (play.type === 'period' || play.type === 'finish' || play.type === 'confirm' || play.type === 'forfeit' || (play.type === 'clock' && play.running)) assert(!pendingClockReasons(match).length, '请先补齐所有停表原因')
  if (play.clockAction) {
    assert(play.type === 'clock', '计时操作只能用于时钟')
    if (play.clockAction === 'start' || play.clockAction === 'resume') assert(play.running === true && play.remaining > 0, '开始或恢复必须运行且时间大于零')
    if (play.clockAction === 'reason') assert(false, '补原因必须更新原停表事件')
    if (play.clockAction === 'stop' || play.clockAction === 'adjust') assert(play.clockReason === undefined || !['expired','period','finished'].includes(play.clockReason), '人工操作不能使用系统原因')
    if (play.clockAction === 'stop') assert(play.running === false && (play.reasonPending === true || !!play.clockReason), '停表必须保留待补原因或原因')
    if (play.clockAction === 'adjust') assert(play.running === false && !!play.clockReason && play.previousRemaining !== undefined, '调钟必须停止并记录原因和原时间')
    if (play.clockAction === 'expire') assert(play.running === false && play.remaining === 0 && play.clockReason === 'expired', '到零事件无效')
  }
  if (play.type === 'penalty') {
    assert(play.penaltyName?.trim() && play.penaltyDecision && play.penaltyEffect && play.penaltyDetail?.trim(), '判罚必须填写名称、选择、结果和执行说明')
    assert(play.yards === undefined && play.points === undefined && !play.turnover && !play.endDrive && !play.touchdown && !play.defensiveTouchdown, '判罚不自动改变统计、得分或球权，请使用关联事务')
  }
  if (play.type === 'conversion') {
    assert(play.conversionKind && typeof play.conversionSuccess === 'boolean', '附加档必须指定类型和成功或失败')
    assert(play.points !== undefined && play.points >= 0 && (play.conversionSuccess ? play.points > 0 : play.points === 0), '附加档必须明确成功分值或失败零分')
    assert(!play.countStats || match.rules.confirmations?.conversionStats === true, '个人附加档统计口径尚未确认')
    if (play.countStats && play.conversionKind === 'pass' && play.conversionSuccess) {
      assert(play.playerId && play.targetId && play.playerId !== play.targetId, '传球附加档个人统计必须指定不同的传球者和接球者')
      assert(state.roster.find(r => r.teamId === play.teamId)?.field.includes(play.targetId), '接球者必须在本队场上')
    }
    if (!play.playerId) assert(play.note?.trim(), '球队得分必须填写原因')
  }
  if (terminal.has(state.status)) {
    assert(!sports.has(play.type) && !['clock', 'period', 'finish', 'forfeit'].includes(play.type), '比赛已结束，禁止运动和计时事件')
  }
  assert(!(state.status === '已确认' && play.type === 'correction'), '已确认比赛必须先撤销确认才能修正')
  if (play.type === 'possession') {
    assert(['未开始', '进行中', '暂停', '阶段结束'].includes(state.status), '当前比赛状态不能指定进攻方')
    assert(match.rules.confirmed, '指定进攻方前请先确认比赛规则')
    validateRoster(match, state.roster, players, true)
  }
  if (sports.has(play.type) && !['substitution', 'possession'].includes(play.type)) {
    assert(state.startedAt && (state.status === '进行中' || state.status === '暂停'), '必须先开赛，且当前节尚未结束')
    const offensiveTeam = play.type === 'flag' || play.type === 'interception' ? (play.teamId === match.home ? match.away : match.home) : play.teamId
    if (play.recordingMode !== 'team' && !['possession', 'penalty', 'conversion'].includes(play.type) && !(play.type==='score'&&play.scoreKind==='safety') && state.possession) assert(state.possession === offensiveTeam, '事件球队与当前球权不一致')
  }
  if (play.type === 'confirm') assert(state.status === '待确认', '必须先结束比赛，再确认赛果')
  if (play.type === 'finish' || play.type === 'confirm') {
    assert(state.teams[match.home] && state.teams[match.away], '比赛双方尚未确定')
    assert(state.teams[match.home]!.score !== state.teams[match.away]!.score, '平分不能结束或确认比赛，请继续加时')
  }
  if (play.type === 'period') {
    assert(play.period === state.period, '换节事件必须属于当前节')
    assert(Number.isInteger(play.nextPeriod) && play.nextPeriod! > state.period, '下一节必须晚于当前节')
  }
  if (play.type !== 'period') assert(play.period === state.period, '事件节次与当前节次不一致')
  if (play.type === 'clock' && play.running) {
    assert(match.rules.confirmed, '开赛前必须确认比赛规则')
    assert(play.status === undefined || play.status === '进行中', '运行中的时钟必须为进行中')
    validateRoster(match, state.roster, players, true)
  }
  const checkGender = (rows: Roster[], period: number) => { const gender = periodGender(match.rules, period); if(gender) for(const row of rows) for(const id of row.field) assert(players.find(p=>p.id===id)?.gender===gender,'当节场上名单性别不符') }
  if(play.type==='clock'&&play.running) checkGender(state.roster,state.period)
  if(play.type==='period'&&play.roster) checkGender(play.roster,play.nextPeriod!)
  if(play.type==='substitution'&&play.roster) checkGender(play.roster,state.period)
  if(play.type==='substitution'&&play.targetId) { const gender = periodGender(match.rules, state.period); assert(!gender || players.find(p=>p.id===play.targetId)?.gender===gender,'换上球员性别不符') }
  if (play.type === 'position') {
    assert(state.startedAt && (state.status === '进行中' || state.status === '暂停'), '必须先开赛后才能调整本场位置')
    assert(Array.isArray(play.positions) && play.positions.length <= 8 && play.positions.every(tag => typeof tag === 'string' && tag.trim() === tag && tag.length > 0 && tag.length <= 20) && new Set(play.positions).size === play.positions.length, '本场位置无效')
    const athlete = players.find(p => p.id === play.playerId)
    assert(athlete && athlete.teamId === play.teamId, '位置调整球员必须属于指定球队')
    const row = state.roster.find(r => r.teamId === play.teamId)
    assert(row?.participants.includes(play.playerId ?? ''), '位置调整球员必须在本场参赛名单内')
  }
  if (play.status !== undefined) {
    assert(play.type === 'clock', '仅计时事件可指定比赛状态')
    assert(['未开始', '进行中', '暂停', '阶段结束', '延期'].includes(play.status), '计时事件状态无效，请使用结束或确认事件设置赛果状态')
    assert((play.status === '进行中') === (play.running === true), '进行中状态必须与运行时钟一致')
  }
  if (play.roster) {
    assert(play.type === 'period' || play.type === 'substitution', '仅换人或换节事件可更新阵容')
    validateRoster(match, play.roster, players, state.startedAt !== null)
  }
  if (play.type === 'substitution' && !play.roster) {
    const row = state.roster.find(r => r.teamId === play.teamId)
    assert(row && play.playerId && row.field.includes(play.playerId), '换下球员必须在场上')
    assert(play.targetId && row.participants.includes(play.targetId) && !row.field.includes(play.targetId), '换上球员必须在替补名单中')
    const roster = state.roster.map(r => ({ ...r, field: r.teamId === play.teamId ? r.field.map(id => id === play.playerId ? play.targetId! : id) : [...r.field] }))
    validateRoster(match, roster, players, state.startedAt !== null)
  }
  const onField = (id: string | undefined, team: string, label: string) => {
    assert(id, `${label}不能为空`)
    const player = players.find(p => p.id === id)
    assert(player && player.teamId === team, `${label}必须属于指定球队`)
    assert(state.roster.find(r => r.teamId === team)?.field.includes(id), `${label}必须在场上`)
  }
  const other = play.teamId === match.home ? match.away : match.home
  if (['pass', 'run', 'flag'].includes(play.type)) onField(play.playerId, play.teamId, '球员')
  if (play.playerId && play.type === 'penalty') assert(players.some(p=>p.id===play.playerId&&p.teamId===play.teamId), '判罚球员必须属于指定球队')
  if (play.playerId && !['pass', 'run', 'flag', 'interception', 'penalty', 'position'].includes(play.type)) onField(play.playerId, play.teamId, '球员')
  if (play.type === 'pass') {
    if (play.targetId) onField(play.targetId, play.teamId, '接球员')
    assert(['complete', 'incomplete', 'intercepted'].includes(play.result ?? ''), '传球必须指定结果')
    if (play.result === 'complete') { onField(play.targetId, play.teamId, '接球员'); assert(play.targetId !== play.playerId, '传球员与接球员不能相同') }
    else assert(!play.touchdown, '只有完成传球才能进攻达阵')
    if (play.result === 'intercepted' && play.recordingMode !== 'team') onField(play.defenderId, other, '拦截球员')
    if (play.returnFlaggerId) onField(play.returnFlaggerId, play.teamId, '回攻拉旗球员')
    if (play.defensiveTouchdown) assert(play.result === 'intercepted', '拦截回攻达阵必须发生拦截')
  }
  if (play.type === 'interception') {
    onField(play.playerId ?? play.defenderId, play.teamId, '拦截球员')
    if (play.targetId) {
      onField(play.targetId, other, '被拦截传球员')
    }
  }
  if (play.type === 'flag' && play.targetId) onField(play.targetId, other, '被拉旗球员')
  if (!['pass', 'flag', 'interception', 'substitution'].includes(play.type) && play.targetId) onField(play.targetId, play.teamId, '目标球员')
  if (play.defenderId && play.type !== 'interception') onField(play.defenderId, other, '防守球员')
  if (play.type === 'score') {
    assert(play.scoreKind === 'extra' || play.scoreKind === 'safety' || play.scoreKind === 'other', '特殊得分必须指定类型')
    if (play.scoreKind === 'other') assert(play.points !== undefined, '其他得分必须指定分数')
    assert(play.points === undefined || play.points >= 0, '特殊得分不能为负数')
  }
  if (play.type === 'correction') {
    assert(play.points !== undefined, '比分修正必须指定差值')
    assert((state.teams[play.teamId]?.score ?? 0) + play.points >= 0, '修正后比分不能为负数')
  }
}

/** Validate both existing history and the append, so voiding an earlier event cannot hide an invalid tail. */
export function validatePlay(match: Match, play: Play, players: Player[]): void {
  validateMatch(match, players)
  checkEvent(match, play, players)
}

export function validateMatch(match: Match, players: Player[]): void {
  assert(match.home !== match.away || (!match.home && !match.away && match.events.length === 0), '双方球队不能相同')
  assert(Number.isInteger(match.rules.players) && match.rules.players > 0, '比赛人数无效')
  for (const value of [match.rules.quarterSeconds, match.rules.overtimeSeconds]) assert(Number.isFinite(value) && value > 0, '比赛时长无效')
  if (match.rules.periods !== undefined) {
    assert(Array.isArray(match.rules.periods) && match.rules.periods.length === 4, '四节赛制配置无效')
    for (const period of match.rules.periods) assert((period.gender === '男' || period.gender === '女') && Number.isInteger(period.seconds) && period.seconds > 0, '节次性别或时长无效')
  }
  for (const value of [match.rules.touchdown, match.rules.extra, match.rules.safety]) assert(Number.isInteger(value) && value >= 0, '得分规则无效')
  if (match.rules.confirmations !== undefined) {
    const config = match.rules.confirmations
    assert(config !== null && typeof config === 'object' && !Array.isArray(config), '规则确认配置无效')
    for (const key of ['extraScope', 'overtimePolicy'] as const) if (config[key] !== undefined) assert(typeof config[key] === 'string' && config[key]!.trim(), '规则确认说明无效')
    for (const key of ['finalKickPoints', 'safetyPoints'] as const) if (config[key] !== undefined) assert(Number.isInteger(config[key]) && config[key]! >= 0, '确认分值无效')
    if (config.conversionStats !== undefined) assert(typeof config.conversionStats === 'boolean', '附加档统计配置无效')
  }
  if (match.initialRoster.length) validateRoster(match, match.initialRoster, players, false)
  const replay: Match = { ...match, events: [] }
  for (const play of match.events) {
    try { checkEvent(replay, play, players) } catch (error) { throw new Error(`记录 ${play.id}：${error instanceof Error ? error.message : String(error)}`) }
    replay.events.push(play)
  }
}
