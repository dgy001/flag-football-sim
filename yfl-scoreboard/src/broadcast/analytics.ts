import { snapshot } from '../domain/reducer'
import { periodGender, periodSeconds } from '../domain/rules'
import type { Database, Match, Play, Player, Snapshot } from '../domain/types'
import { displayClock } from '../services/event-display'
import { hasUnprovidedPeriods, scoreBreakdown } from '../services/score-breakdown'
import { jersey, type Athlete, type PlayerReport } from './players'

export interface TeamCompareMetric {
  key: string
  label: string
  enLabel: string
  homeVal: number
  awayVal: number
  homeDisplay: string
  awayDisplay: string
  homeSub?: string
  awaySub?: string
  homeShare: number
  awayShare: number
  diffLabel: string
  leader: 'home' | 'away' | 'tie'
}

export interface TeamComparisonSummary {
  metrics: TeamCompareMetric[]
  drives: [number, number]
  extra: [number, number]
  turnovers: [number, number]
}

export interface FlowPoint {
  id: string
  t: number
  period: number
  clock: string
  homeScore: number
  awayScore: number
  delta: number
  teamSide?: 'home' | 'away'
  label: string
  isTouchdown?: boolean
  isInterception?: boolean
}

export interface GameFlowData {
  valid: boolean
  points: FlowPoint[]
  maxScore: number
  quarterCount: number
}

export interface MvpCandidate {
  player: Athlete
  teamSide: 'home' | 'away'
  teamName: string
  score: number
  chips: string[]
}

export interface HighlightPlay {
  id: string
  periodLabel: string
  clock: string
  teamSide: 'home' | 'away'
  teamName: string
  actorName: string
  actorJersey?: number
  action: string
  detail: string
  yards?: number
  points?: number
  scoreAfter?: string
  kind: 'td' | 'int' | 'conv' | 'big' | 'flag'
}

export interface QuarterSplitData {
  hasPeriods: boolean
  quarters: { period: number; label: string; gender: string; home: number; away: number }[]
  male: [number, number]
  female: [number, number]
}

function makeMetric(
  key: string,
  label: string,
  enLabel: string,
  homeVal: number,
  awayVal: number,
  unit: string,
  options?: { homeDisplay?: string; awayDisplay?: string; homeSub?: string; awaySub?: string },
): TeamCompareMetric {
  const h = Math.max(0, homeVal)
  const a = Math.max(0, awayVal)
  const total = h + a
  const homeShare = total > 0 ? Math.round((h / total) * 1000) / 10 : 50
  const awayShare = total > 0 ? Math.round((100 - homeShare) * 10) / 10 : 50
  const diff = Math.abs(homeVal - awayVal)
  const leader: 'home' | 'away' | 'tie' = homeVal > awayVal ? 'home' : awayVal > homeVal ? 'away' : 'tie'
  const diffLabel = leader === 'tie' ? '平手' : `+${diff}${unit}`
  return {
    key,
    label,
    enLabel,
    homeVal,
    awayVal,
    homeDisplay: options?.homeDisplay ?? String(homeVal),
    awayDisplay: options?.awayDisplay ?? String(awayVal),
    homeSub: options?.homeSub,
    awaySub: options?.awaySub,
    homeShare,
    awayShare,
    diffLabel,
    leader,
  }
}

export function buildTeamComparison(match: Match, state: Snapshot, report: PlayerReport): TeamComparisonSummary {
  const hStats = state.teams[match.home]
  const aStats = state.teams[match.away]
  const sumCast = (side: number, pick: (p: Athlete) => number) =>
    (report.cast[side]?.players ?? []).reduce((acc, p) => acc + pick(p), 0)

  const hPassYds = hStats?.passYards ?? 0
  const aPassYds = aStats?.passYards ?? 0
  const hRushYds = hStats?.rushYards ?? 0
  const aRushYds = aStats?.rushYards ?? 0
  const hTotalYds = hPassYds + hRushYds
  const aTotalYds = aPassYds + aRushYds

  const hComp = sumCast(0, (p) => p.stats?.completions ?? 0)
  const hAtt = sumCast(0, (p) => p.stats?.attempts ?? 0)
  const aComp = sumCast(1, (p) => p.stats?.completions ?? 0)
  const aAtt = sumCast(1, (p) => p.stats?.attempts ?? 0)
  const hPct = hAtt > 0 ? Math.round((hComp * 100) / hAtt) : 0
  const aPct = aAtt > 0 ? Math.round((aComp * 100) / aAtt) : 0

  const hTd = hStats?.touchdowns ?? 0
  const aTd = aStats?.touchdowns ?? 0
  const hFlags = sumCast(0, (p) => p.stats?.flags ?? 0)
  const aFlags = sumCast(1, (p) => p.stats?.flags ?? 0)
  const hInts = sumCast(0, (p) => p.stats?.interceptions ?? 0)
  const aInts = sumCast(1, (p) => p.stats?.interceptions ?? 0)

  const metrics: TeamCompareMetric[] = [
    makeMetric('totalYards', '总进攻码数', 'TOTAL YARDS', hTotalYds, aTotalYds, '码'),
    makeMetric('passYards', '传球码数', 'PASSING YARDS', hPassYds, aPassYds, '码'),
    makeMetric('rushYards', '跑球码数', 'RUSHING YARDS', hRushYds, aRushYds, '码'),
    makeMetric('completionPct', '传球命中率', 'COMPLETION %', hPct, aPct, '%', {
      homeDisplay: `${hPct}%`,
      awayDisplay: `${aPct}%`,
      homeSub: `${hComp}/${hAtt}`,
      awaySub: `${aComp}/${aAtt}`,
    }),
    makeMetric('touchdowns', '达阵次数', 'TOUCHDOWNS', hTd, aTd, '次'),
    makeMetric('flags', '防守拉旗', 'FLAG PULLS', hFlags, aFlags, '次'),
    makeMetric('interceptions', '防守抄截', 'INTERCEPTIONS', hInts, aInts, '次'),
  ]

  return {
    metrics,
    drives: [hStats?.drives ?? 0, aStats?.drives ?? 0],
    extra: [hStats?.extra ?? 0, aStats?.extra ?? 0],
    turnovers: [hStats?.turnovers ?? 0, aStats?.turnovers ?? 0],
  }
}

function isChronologicalPlayByPlay(match: Match): boolean {
  const scoring = match.events.filter(
    (v) =>
      !v.voided &&
      (v.touchdown ||
        v.defensiveTouchdown ||
        ['score', 'correction', 'conversion', 'forfeit'].includes(v.type)),
  )
  if (!scoring.length) return false
  return !scoring.some(
    (v, i) =>
      v.totalOnly ||
      v.backfillReason ||
      (i > 0 &&
        (v.period < scoring[i - 1]!.period ||
          (v.period === scoring[i - 1]!.period && v.remaining > scoring[i - 1]!.remaining))),
  )
}

export function buildGameFlow(match: Match, state: Snapshot): GameFlowData {
  const quarterCount = Math.max(4, state.period, ...(Object.values(state.quarters).map((q) => q.length)))
  if (!isChronologicalPlayByPlay(match)) {
    return { valid: false, points: [], maxScore: 0, quarterCount }
  }

  const startClock = displayClock(periodSeconds(match.rules, 1))
  const points: FlowPoint[] = [
    {
      id: 'flow-start',
      t: 0,
      period: 1,
      clock: startClock,
      homeScore: 0,
      awayScore: 0,
      delta: 0,
      label: '开球',
    },
  ]

  let prevHome = 0
  let prevAway = 0
  let lastT = 0

  for (let i = 0; i < match.events.length; i++) {
    const e = match.events[i]!
    if (e.voided) continue
    const isScoreEvent =
      e.touchdown ||
      e.defensiveTouchdown ||
      e.type === 'score' ||
      (e.type === 'conversion' && e.conversionSuccess) ||
      e.type === 'correction' ||
      e.type === 'forfeit'
    const isIntEvent = e.type === 'interception' || (e.type === 'pass' && e.result === 'intercepted')
    if (!isScoreEvent && !isIntEvent) continue

    const snap = snapshot({ ...match, events: match.events.slice(0, i + 1) })
    const h = snap.teams[match.home]?.score ?? 0
    const a = snap.teams[match.away]?.score ?? 0
    const delta = h - prevHome + (a - prevAway)
    if (delta === 0 && !isIntEvent) continue

    const qLen = periodSeconds(match.rules, e.period) || 720
    const qElapsed = Math.max(0, Math.min(1, (qLen - e.remaining) / qLen))
    const rawT = Math.max(0, Math.min(1, (e.period - 1 + qElapsed) / quarterCount))
    const t = Math.max(lastT, rawT)
    lastT = t

    const teamSide: 'home' | 'away' | undefined =
      h > prevHome ? 'home' : a > prevAway ? 'away' : e.teamId === match.home ? 'home' : 'away'
    const label = isIntEvent && delta === 0 ? '抄截' : e.type === 'conversion' ? `+${delta} 附加分` : `+${delta} 达阵`

    points.push({
      id: e.id,
      t,
      period: e.period,
      clock: displayClock(e.remaining),
      homeScore: h,
      awayScore: a,
      delta,
      teamSide,
      label,
      isTouchdown: !!(e.touchdown || e.defensiveTouchdown),
      isInterception: isIntEvent,
    })

    prevHome = h
    prevAway = a
  }

  const finalHome = state.teams[match.home]?.score ?? prevHome
  const finalAway = state.teams[match.away]?.score ?? prevAway
  if (lastT < 1) {
    points.push({
      id: 'flow-end',
      t: 1,
      period: state.period,
      clock: displayClock(state.remaining),
      homeScore: finalHome,
      awayScore: finalAway,
      delta: 0,
      label: ['已确认', '待确认'].includes(state.status) ? '终场' : '当前',
    })
  }

  const maxScore = Math.max(12, ...points.map((p) => Math.max(p.homeScore, p.awayScore)))
  return { valid: points.length > 1, points, maxScore, quarterCount }
}

export function buildMvpCandidates(report: PlayerReport): MvpCandidate[] {
  const list: MvpCandidate[] = []
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const side = report.cast[sideIdx]
    if (!side) continue
    const teamSide: 'home' | 'away' = sideIdx === 0 ? 'home' : 'away'
    for (const p of side.players) {
      const s = p.stats
      if (!s && !p.special) continue
      const tds = s ? s.passTD + s.receiveTD + s.rushTD + s.defenseTD : 0
      const yards = s ? s.passYards + s.receiveYards + s.rushYards : 0
      const ints = s?.interceptions ?? 0
      const flags = s?.flags ?? 0
      const score = tds * 6 + p.special + Math.round(yards / 10) + ints * 5 + flags * 2
      if (score <= 0) continue

      const chips: string[] = []
      if (s?.passYards) chips.push(`传球 ${s.passYards}码`)
      if (s?.receiveYards) chips.push(`接球 ${s.receiveYards}码`)
      if (s?.rushYards) chips.push(`跑球 ${s.rushYards}码`)
      if (tds > 0) chips.push(`${tds} 达阵`)
      if (ints > 0) chips.push(`${ints} 抄截`)
      if (flags > 0) chips.push(`${flags} 拉旗`)
      if (p.special > 0) chips.push(`附加分 +${p.special}`)

      list.push({
        player: p,
        teamSide,
        teamName: side.name,
        score,
        chips: chips.slice(0, 3),
      })
    }
  }
  return list
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.player.stats
          ? b.player.stats.passTD + b.player.stats.receiveTD + b.player.stats.rushTD + b.player.stats.defenseTD
          : 0) -
          (a.player.stats
            ? a.player.stats.passTD + a.player.stats.receiveTD + a.player.stats.rushTD + a.player.stats.defenseTD
            : 0) ||
        a.player.name.localeCompare(b.player.name, 'zh-CN'),
    )
    .slice(0, 3)
}

function periodShort(period: number): string {
  return period > 4 ? `OT${period - 4}` : `Q${period}`
}

export function buildHighlightPlays(db: Database, match: Match, report: PlayerReport): HighlightPlay[] {
  const players = new Map<string, Player>(
    [...db.players, ...report.cast.flatMap((c) => c.players)].map((p) => [p.id, p]),
  )
  const teamNames = new Map(db.teams.map((t) => [t.id, t.name]))
  const canTraceScore = isChronologicalPlayByPlay(match)
  const highlights: HighlightPlay[] = []

  const addHighlight = (e: Play, idx: number, kind: HighlightPlay['kind'], actorId: string | undefined, action: string, detail: string, teamId: string, yards?: number, points?: number) => {
    const actor = actorId ? players.get(actorId) : undefined
    const teamSide: 'home' | 'away' = teamId === match.away ? 'away' : 'home'
    let scoreAfter: string | undefined
    if (canTraceScore && (kind === 'td' || kind === 'conv' || (kind === 'int' && e.defensiveTouchdown))) {
      const snap = snapshot({ ...match, events: match.events.slice(0, idx + 1) })
      scoreAfter = `${snap.teams[match.home]?.score ?? 0}–${snap.teams[match.away]?.score ?? 0}`
    }
    highlights.push({
      id: e.id,
      periodLabel: periodShort(e.period),
      clock: displayClock(e.remaining),
      teamSide,
      teamName: teamNames.get(teamId) ?? '球队',
      actorName: actor?.name ?? teamNames.get(teamId) ?? '球队',
      actorJersey: actor ? jersey(actor) : undefined,
      action,
      detail,
      yards,
      points,
      scoreAfter,
      kind,
    })
  }

  for (let i = 0; i < match.events.length; i++) {
    const e = match.events[i]!
    if (e.voided) continue
    const actor = e.playerId ? players.get(e.playerId)?.name : undefined
    const target = e.targetId ? players.get(e.targetId)?.name : undefined
    const defender = e.defenderId ? players.get(e.defenderId)?.name : undefined

    if (e.type === 'pass' && e.result === 'intercepted' && defender) {
      const defTeam = e.teamId === match.home ? match.away : match.home
      addHighlight(
        e,
        i,
        'int',
        e.defenderId,
        e.defensiveTouchdown ? '抄截回攻达阵' : '关键抄截',
        actor ? `拦下 ${actor} 传球` : '',
        defTeam,
        undefined,
        e.defensiveTouchdown ? match.rules.touchdown : undefined,
      )
    } else if (e.type === 'interception' && (actor || defender)) {
      addHighlight(
        e,
        i,
        'int',
        actor ? e.playerId : e.defenderId,
        e.touchdown || e.defensiveTouchdown ? '抄截回攻达阵' : '完成抄截',
        target ? `拦下 ${target} 传球` : '',
        e.teamId,
        undefined,
        e.touchdown || e.defensiveTouchdown ? match.rules.touchdown : undefined,
      )
    } else if (e.type === 'pass' && e.result === 'complete' && e.touchdown) {
      addHighlight(
        e,
        i,
        'td',
        e.targetId ?? e.playerId,
        e.targetId ? '接球达阵' : '传出达阵',
        e.targetId && actor ? `${actor} 传球` : '',
        e.teamId,
        e.yards,
        match.rules.touchdown,
      )
    } else if (e.type === 'run' && e.touchdown) {
      addHighlight(e, i, 'td', e.playerId, '跑球达阵', '', e.teamId, e.yards, match.rules.touchdown)
    } else if (e.type === 'conversion' && e.conversionSuccess && e.points) {
      addHighlight(
        e,
        i,
        'conv',
        e.playerId,
        `附加分命中`,
        e.conversionKind === 'kick' ? '追加射门得分' : '附加档推进得分',
        e.teamId,
        undefined,
        e.points,
      )
    } else if ((e.type === 'pass' && e.result === 'complete' || e.type === 'run') && (e.yards ?? 0) >= 15) {
      const isPass = e.type === 'pass'
      addHighlight(
        e,
        i,
        'big',
        isPass ? (e.targetId ?? e.playerId) : e.playerId,
        isPass ? '长传连线' : '长途奔袭',
        isPass && actor && target ? `${actor} → ${target}` : defender ? `由 ${defender} 拉旗终结` : '',
        e.teamId,
        e.yards,
      )
    } else if (e.type === 'flag' && actor) {
      const oppTeam = e.teamId
      addHighlight(e, i, 'flag', e.playerId, '防守拉旗', target ? `止住 ${target} 推进` : '', oppTeam)
    }
  }

  return highlights.reverse()
}

export function buildQuarterSplit(match: Match, state: Snapshot): QuarterSplitData {
  const hasPeriods = ![match.home, match.away].some((id) => id && hasUnprovidedPeriods(match, id))
  const quarterCount = Math.max(4, state.period, ...(Object.values(state.quarters).map((q) => q.length)))
  const quarters = Array.from({ length: quarterCount }, (_, idx) => {
    const period = idx + 1
    const g = periodGender(match.rules, period)
    return {
      period,
      label: period > 4 ? `OT${period - 4}` : `Q${period}`,
      gender: period > 4 ? '加时' : g === '男' ? '男' : g === '女' ? '女' : '',
      home: state.quarters[match.home]?.[idx] ?? 0,
      away: state.quarters[match.away]?.[idx] ?? 0,
    }
  })
  const breakdown = scoreBreakdown(match, state)
  return {
    hasPeriods,
    quarters,
    male: [breakdown.male[match.home] ?? 0, breakdown.male[match.away] ?? 0],
    female: [breakdown.female[match.home] ?? 0, breakdown.female[match.away] ?? 0],
  }
}
