import type { Database, Match, Player, PlayerStats, Play, Snapshot } from '../domain/types'
import { registeredPlayers } from '../data/registeredPlayers'

const provisional = new Map(registeredPlayers.map((p) => [p.id, p.number]))
export const jersey = (p: Player) => (provisional.get(p.id) === p.number ? undefined : p.number)
type Role = 'pass' | 'receive' | 'run' | 'defense'
export interface Athlete extends Player {
  stats?: PlayerStats
  active: boolean
  position: string
  special: number
}
export interface Cast {
  id: string
  name: string
  scope: string
  players: Athlete[]
}
export interface RoleCard {
  role: Role
  label: string
  unit: string
  value: (s: PlayerStats) => number
  eligible: (s: PlayerStats) => boolean
  details: (s: PlayerStats) => [string, string | number][]
}
export const roles: RoleCard[] = [
  {
    role: 'pass',
    label: '传球',
    unit: '传球码数',
    value: (s) => s.passYards,
    eligible: (s) => s.attempts > 0 || s.passTD > 0,
    details: (s) => [
      ['完成 / 尝试', s.completions + ' / ' + s.attempts],
      ['传球达阵', s.passTD],
      ['被抄截', s.intercepted],
    ],
  },
  {
    role: 'receive',
    label: '接球',
    unit: '接球码数',
    value: (s) => s.receiveYards,
    eligible: (s) => s.receptions > 0,
    details: (s) => [
      ['接球次数', s.receptions],
      ['接球达阵', s.receiveTD],
    ],
  },
  {
    role: 'run',
    label: '跑球',
    unit: '跑球码数',
    value: (s) => s.rushYards,
    eligible: (s) => s.rushes > 0,
    details: (s) => [
      ['持球次数', s.rushes],
      ['跑球达阵', s.rushTD],
    ],
  },
  {
    role: 'defense',
    label: '防守',
    unit: '拉旗次数',
    value: (s) => s.flags,
    eligible: (s) => s.flags > 0 || s.interceptions > 0 || s.defenseTD > 0,
    details: (s) => [
      ['抄截', s.interceptions],
      ['防守达阵', s.defenseTD],
    ],
  },
]

export interface Duel {
  role: RoleCard
  best: (Athlete | undefined)[]
}
export interface Moment {
  actorId: string
  event: Play
  name: string
  team: string
  detail: string
  action: string
  yards?: number
}
const unique = <T>(values: T[]) => [...new Set(values)]

function creditedExtras(match: Match) {
  const points = new Map<string, number>()
  const seen = new Set<string>()
  for (const e of match.events) {
    if (e.voided) continue
    const scoringTeam =
      e.type === 'pass' && e.defensiveTouchdown
        ? e.teamId === match.home
          ? match.away
          : match.home
        : e.teamId
    const key = scoringTeam + ':' + e.scoreId
    const scoring =
      e.touchdown ||
      e.defensiveTouchdown ||
      e.type === 'score' ||
      (e.type === 'conversion' && e.conversionSuccess)
    if (!scoring || (e.scoreId && seen.has(key))) continue
    if (e.scoreId) seen.add(key)
    if (!e.playerId || (e.type !== 'score' && e.type !== 'conversion')) continue
    const value =
      e.points ??
      (e.scoreKind === 'extra' ? match.rules.extra : e.scoreKind === 'safety' ? match.rules.safety : 0)
    points.set(e.playerId, (points.get(e.playerId) ?? 0) + value)
  }
  return points
}

export function playerReport(db: Database, match: Match, state: Snapshot) {
  const all = new Map(db.players.map((p) => [p.id, p]))
  const extras = creditedExtras(match)
  const observed = unique([...Object.keys(state.players), ...extras.keys()])
  const cast: Cast[] = [match.home, match.away].map((id) => {
    const rows = [
      ...match.initialRoster,
      ...match.events.filter((e) => !e.voided).flatMap((e) => e.roster ?? []),
      ...state.roster,
    ].filter((r) => r.teamId === id)
    const selected = unique(rows.flatMap((r) => [...r.participants, ...r.field]))
    const inGame = unique([...selected, ...observed])
      .map((key) => all.get(key))
      .filter((p): p is Player => !!p && p.teamId === id)
    const registered = db.players.filter(
      (p) =>
        id &&
        p.teamId === id &&
        p.id.startsWith('demo-') === !!match.demo &&
        !p.id.startsWith('demo-exhibit-') &&
        !p.id.startsWith('demo-show-'),
    )
    const source = inGame.length ? inGame : registered
    const current = state.roster.find((r) => r.teamId === id)?.field ?? []
    const live = ['进行中', '暂停', '阶段结束'].includes(state.status)
    return {
      id,
      name: db.teams.find((t) => t.id === id)?.name ?? '对阵待定',
      scope: selected.length ? '本场名单' : inGame.length ? '本场记录球员' : '联赛报名',
      players: source.map((p) => ({
        ...p,
        stats: state.players[p.id],
        active: live && current.includes(p.id),
        position: (state.positions[p.id] ?? p.positions).filter((v) => v && v !== '待确认').join(' / '),
        special: extras.get(p.id) ?? 0,
      })),
    }
  })
  const anyFlags = cast.some((t) => t.players.some((p) => p.stats?.flags))
  const categories = roles.map(
    (role): RoleCard =>
      role.role === 'defense' && !anyFlags
        ? {
            ...role,
            unit: '抄截次数',
            value: (s) => s.interceptions,
            details: (s) => [
              ['拉旗', s.flags],
              ['防守达阵', s.defenseTD],
            ],
          }
        : role,
  )
  const duels: Duel[] = categories
    .map((role) => ({
      role,
      best: cast.map(
        (team) =>
          team.players
            .filter((p) => p.stats && role.eligible(p.stats))
            .sort(
              (a, b) =>
                role.value(b.stats!) - role.value(a.stats!) || a.name.localeCompare(b.name, 'zh-CN'),
            )[0],
      ),
    }))
    .filter((d) => d.best.some(Boolean))
  const name = (id?: string) => (id ? all.get(id)?.name : undefined)
  const moments: Moment[] = []
  const ordered = match.events
    .filter((e) => !e.voided)
    .slice()
    .sort((a, b) => a.period - b.period || b.remaining - a.remaining)
  let lastPlay: Moment | undefined
  const seenMoments = new Set<string>()
  for (const e of ordered) {
    const actor = name(e.playerId),
      receiver = name(e.targetId),
      defender = name(e.defenderId)
    let who: string | undefined,
      action = '',
      detail = '',
      actorId = e.playerId
    if (e.type === 'pass' && e.result === 'intercepted' && e.recordingMode !== 'team' && defender) {
      who = defender
      actorId = e.defenderId
      action = e.defensiveTouchdown ? '抄截回攻达阵' : '完成抄截'
      detail = actor ? '拦下' + actor + '的传球' : ''
    } else if (e.type === 'interception' && (actor || defender)) {
      who = actor || defender
      actorId = actor ? e.playerId : e.defenderId
      action = e.touchdown || e.defensiveTouchdown ? '抄截回攻达阵' : '完成抄截'
    } else if (e.type === 'pass' && e.result === 'complete' && e.touchdown && (receiver || actor)) {
      who = receiver || actor
      actorId = receiver ? e.targetId : e.playerId
      action = receiver ? '接球达阵' : '传出达阵'
      detail = receiver && actor ? '传球队员 · ' + actor : ''
    } else if (e.type === 'run' && e.touchdown && actor) {
      who = actor
      action = '跑球达阵'
    } else if (e.type === 'flag' && actor) {
      who = actor
      action = '完成拉旗'
    } else if (
      defender &&
      e.recordingMode !== 'team' &&
      (e.recordingMode !== 'complete' || e.ending === 'flag') &&
      (e.type === 'run' || (e.type === 'pass' && e.result === 'complete')) &&
      !e.touchdown
    ) {
      who = defender
      actorId = e.defenderId
      action = '完成拉旗'
      const carrier = e.type === 'pass' ? receiver : actor
      detail = carrier ? '持球人 · ' + carrier : ''
    } else if (e.type === 'score' && actor && e.points) {
      who = actor
      action = '取得 ' + e.points + ' 分'
    }
    const notable = !!who
    if (!who && e.type === 'run' && actor) {
      who = actor
      action = '跑球'
    } else if (!who && e.type === 'pass' && e.result === 'complete' && (receiver || actor)) {
      who = receiver || actor
      actorId = receiver ? e.targetId : e.playerId
      action = receiver ? '完成接球' : '完成传球'
      detail = receiver && actor ? '传球队员 · ' + actor : ''
    } else if (!who && e.type === 'conversion' && e.conversionSuccess && e.points && actor) {
      who = actor
      action = '取得 ' + e.points + ' 分附加分'
    }
    if (!who) continue
    const team = cast.find((side) => side.id === all.get(actorId ?? '')?.teamId)
    if (!team || !actorId) continue
    const key = e.scoreId ? team.id + ':' + e.scoreId + ':' + action : e.id
    if (seenMoments.has(key)) continue
    seenMoments.add(key)
    lastPlay = {
      actorId,
      event: e,
      name: who,
      team: team.name,
      action,
      detail,
      yards:
        (e.touchdown || !notable) && (e.type === 'pass' || e.type === 'run') && !e.defensiveTouchdown
          ? e.yards
          : undefined,
    }
    if (notable || e.type === 'conversion') moments.push(lastPlay)
  }
  const lastScore = moments.findLast(
    (m) =>
      m.event.touchdown ||
      m.event.defensiveTouchdown ||
      m.event.type === 'score' ||
      m.event.type === 'conversion',
  )
  return { cast, duels, lastScore, lastPlay, moments: moments.slice(-3).reverse() }
}

export type PlayerReport = ReturnType<typeof playerReport>
