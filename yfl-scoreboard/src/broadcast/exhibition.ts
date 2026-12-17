import type { Database, Match, Play, Player } from '../domain/types'
import { rules } from '../data/seed'

export const exhibitionId = 'yfl-player-exhibition'
export const showcaseId = 'yfl-tv-showcase'

const names = [
  ['周亦航', '陆星野', '沈知远', '江时雨', '叶青禾', '苏见微'],
  ['顾明川', '季言舟', '祁云帆', '林听澜', '程南星', '唐见月'],
]
const numbers = [
  [7, 24, 81, 12, 19, 30],
  [11, 22, 86, 5, 16, 27],
]
const teamIds = ['g12', 'rc']
const squad: Player[] = teamIds.flatMap((teamId, side) =>
  names[side]!.map((name, index) => ({
    id: `demo-exhibit-${side}-${index}`,
    teamId,
    name,
    number: numbers[side]![index]!,
    gender: index < 3 ? '男' : '女',
    positions: [['QB', 'RB', 'WR'][index % 3]!],
  })),
)
const records: Array<[number, number, 'run' | 'pass' | 'conversion' | 'interception', number, boolean?]> = [
  [1, 0, 'pass', 24],
  [1, 0, 'run', 12, true],
  [1, 0, 'conversion', 3],
  [1, 1, 'run', 18],
  [1, 1, 'pass', 31, true],
  [2, 1, 'pass', 27],
  [2, 1, 'run', 11, true],
  [2, 1, 'conversion', 3],
  [2, 0, 'run', 16],
  [2, 0, 'pass', 19, true],
  [3, 1, 'run', 29],
  [3, 1, 'pass', 14, true],
  [3, 0, 'pass', 32],
  [3, 0, 'run', 7, true],
  [3, 0, 'conversion', 3],
  [4, 1, 'pass', 16],
  [4, 1, 'run', 9],
  [4, 0, 'interception', 0],
  [4, 0, 'run', 18],
  [4, 0, 'pass', 22, true],
]

function makeExhibition(): Match {
  const match: Match = {
    id: exhibitionId,
    home: 'g12',
    away: 'rc',
    stage: '模拟赛',
    date: '',
    label: '球员战报示例',
    demo: true,
    rules: rules(),
    events: [],
    audit: [],
    initialRoster: [],
  }
  match.initialRoster = teamIds.map((id) => ({
    teamId: id,
    participants: squad.filter((p) => p.teamId === id).map((p) => p.id),
    field: [],
  }))
  const at = '2026-11-01T12:00:00Z'
  const base = { matchId: match.id, createdAt: at, updatedAt: at, operator: '' }
  const quarterIndexes = [0, 0, 0, 0]
  for (const [period, side, type, yards, touchdown] of records) {
    const i = quarterIndexes[period - 1]!++
    const genderOffset = period % 2 ? 0 : 3
    const id = (team: number, role: number) => `demo-exhibit-${team}-${genderOffset + role}`
    const event: Play = {
      ...base,
      id: 'exhibit-' + match.events.length,
      period,
      remaining: 660 - 115 * i,
      teamId: teamIds[side]!,
      type,
      playerId: id(side, type === 'run' ? 1 : type === 'interception' ? 2 : 0),
    }
    if (type === 'conversion') Object.assign(event, { points: yards, conversionSuccess: true, conversionKind: 'kick' })
    else if (type === 'interception') event.targetId = id(1 - side, 0)
    else {
      Object.assign(event, { yards, touchdown })
      if (type === 'pass') Object.assign(event, { result: 'complete', targetId: id(side, 2) })
      if (!touchdown) event.defenderId = id(1 - side, 1)
    }
    match.events.push(event)
  }
  for (const type of ['finish', 'confirm'] as const)
    match.events.push({ ...base, id: 'exhibit-' + type, period: 4, remaining: 0, teamId: match.home, type })
  return match
}

// Showcase roster: 4 men (QB/WR/RB/DEF) + 4 women (QB/WR/RB/DEF) per team.
const showcaseNames = [
  ['陈宇轩', '林致远', '张子墨', '王浩然', '周若曦', '许清欢', '沈语桐', '陆知夏'],
  ['谢景行', '方知节', '宋明哲', '徐嘉言', '温书瑶', '韩星语', '顾清浅', '唐念安'],
]
const showcaseNumbers = [
  [8, 17, 23, 55, 9, 14, 28, 41],
  [3, 88, 21, 52, 6, 18, 25, 37],
]
const showcaseRoles = ['QB', 'WR', 'RB', 'DEF'] as const

const showcaseSquad: Player[] = teamIds.flatMap((teamId, side) =>
  showcaseNames[side]!.map((name, index) => ({
    id: `demo-show-${side}-${index}`,
    teamId,
    name,
    number: showcaseNumbers[side]![index]!,
    gender: index < 4 ? '男' : '女',
    positions: [showcaseRoles[index % 4]!],
  })),
)

type ShowStep =
  | { q: number; rem: number; side: number; kind: 'pass'; yards: number; res: 'complete' | 'incomplete' | 'intercepted'; td?: boolean; flag?: boolean }
  | { q: number; rem: number; side: number; kind: 'run'; yards: number; td?: boolean; flag?: boolean }
  | { q: number; rem: number; side: number; kind: 'conv'; pts: number; ok: boolean }
  | { q: number; rem: number; side: number; kind: 'flag' }
  | { q: number; rem: number; side: number; kind: 'int'; td?: boolean }

// Four-quarter showcase script with lead changes, incomplete passes, rushing, flags, pick-6 & Q4 rally (39–33).
const showcaseScript: ShowStep[] = [
  // Q1 (男) — g12 opens hot 15–6
  { q: 1, rem: 685, side: 0, kind: 'pass', yards: 0, res: 'incomplete' },
  { q: 1, rem: 642, side: 0, kind: 'pass', yards: 22, res: 'complete', flag: true },
  { q: 1, rem: 590, side: 0, kind: 'pass', yards: 14, res: 'complete', td: true },
  { q: 1, rem: 575, side: 0, kind: 'conv', pts: 3, ok: true },
  { q: 1, rem: 510, side: 1, kind: 'run', yards: 16, flag: true },
  { q: 1, rem: 455, side: 1, kind: 'run', yards: 11, flag: true },
  { q: 1, rem: 398, side: 1, kind: 'pass', yards: 18, res: 'complete', td: true },
  { q: 1, rem: 382, side: 1, kind: 'conv', pts: 3, ok: false },
  { q: 1, rem: 315, side: 0, kind: 'run', yards: 9, flag: true },
  { q: 1, rem: 240, side: 0, kind: 'pass', yards: 28, res: 'complete', td: true },
  { q: 1, rem: 220, side: 0, kind: 'conv', pts: 3, ok: false },
  { q: 1, rem: 120, side: 1, kind: 'pass', yards: 0, res: 'incomplete' },
  { q: 1, rem: 65, side: 0, kind: 'flag' },

  // Q2 (女) — rc storms back 0–15 in quarter to lead 15–21 at halftime
  { q: 2, rem: 670, side: 1, kind: 'pass', yards: 19, res: 'complete', flag: true },
  { q: 2, rem: 615, side: 1, kind: 'run', yards: 15, td: true },
  { q: 2, rem: 600, side: 1, kind: 'conv', pts: 3, ok: true },
  { q: 2, rem: 530, side: 0, kind: 'pass', yards: 12, res: 'complete', flag: true },
  { q: 2, rem: 475, side: 0, kind: 'pass', yards: 0, res: 'incomplete' },
  { q: 2, rem: 410, side: 0, kind: 'pass', yards: 0, res: 'intercepted' },
  { q: 2, rem: 345, side: 1, kind: 'run', yards: 14, flag: true },
  { q: 2, rem: 280, side: 1, kind: 'pass', yards: 21, res: 'complete', td: true },
  { q: 2, rem: 265, side: 1, kind: 'conv', pts: 3, ok: false },
  { q: 2, rem: 180, side: 0, kind: 'run', yards: 15, flag: true },
  { q: 2, rem: 115, side: 0, kind: 'pass', yards: 11, res: 'complete' },
  { q: 2, rem: 48, side: 1, kind: 'flag' },

  // Q3 (男) — tight back-and-forth 24–27
  { q: 3, rem: 668, side: 0, kind: 'pass', yards: 24, res: 'complete', flag: true },
  { q: 3, rem: 605, side: 0, kind: 'run', yards: 8, td: true },
  { q: 3, rem: 590, side: 0, kind: 'conv', pts: 3, ok: true },
  { q: 3, rem: 505, side: 1, kind: 'run', yards: 21, flag: true },
  { q: 3, rem: 430, side: 1, kind: 'run', yards: 13, flag: true },
  { q: 3, rem: 355, side: 1, kind: 'run', yards: 10, td: true },
  { q: 3, rem: 340, side: 1, kind: 'conv', pts: 3, ok: false },
  { q: 3, rem: 210, side: 0, kind: 'pass', yards: 0, res: 'incomplete' },
  { q: 3, rem: 95, side: 1, kind: 'flag' },

  // Q4 (女) — Pick-6 + late shootout, g12 rallies 39–33
  { q: 4, rem: 660, side: 1, kind: 'run', yards: 14, flag: true },
  { q: 4, rem: 605, side: 1, kind: 'pass', yards: 0, res: 'incomplete' },
  { q: 4, rem: 540, side: 0, kind: 'int', td: true },
  { q: 4, rem: 525, side: 0, kind: 'conv', pts: 3, ok: false },
  { q: 4, rem: 440, side: 1, kind: 'pass', yards: 17, res: 'complete', flag: true },
  { q: 4, rem: 375, side: 1, kind: 'run', yards: 16, flag: true },
  { q: 4, rem: 305, side: 1, kind: 'pass', yards: 12, res: 'complete', td: true },
  { q: 4, rem: 290, side: 1, kind: 'conv', pts: 3, ok: false },
  { q: 4, rem: 215, side: 0, kind: 'pass', yards: 18, res: 'complete', flag: true },
  { q: 4, rem: 155, side: 0, kind: 'run', yards: 9, flag: true },
  { q: 4, rem: 92, side: 0, kind: 'pass', yards: 25, res: 'complete', td: true },
  { q: 4, rem: 80, side: 0, kind: 'conv', pts: 3, ok: true },
  { q: 4, rem: 35, side: 1, kind: 'pass', yards: 0, res: 'incomplete' },
  { q: 4, rem: 18, side: 0, kind: 'flag' },
]

function makeShowcase(): Match {
  const match: Match = {
    id: showcaseId,
    home: 'g12',
    away: 'rc',
    stage: '模拟赛',
    date: '2026-12-06T19:30',
    label: '全明星数据演示赛',
    demo: true,
    rules: rules(),
    events: [],
    audit: [],
    initialRoster: [],
  }
  match.initialRoster = teamIds.map((id) => ({
    teamId: id,
    participants: showcaseSquad.filter((p) => p.teamId === id).map((p) => p.id),
    field: [],
  }))
  const at = '2026-12-06T11:30:00Z'
  const base = { matchId: match.id, createdAt: at, updatedAt: at, operator: '' }
  const pid = (team: number, genderOffset: number, roleIdx: number) =>
    `demo-show-${team}-${genderOffset + roleIdx}`

  for (const step of showcaseScript) {
    const g = step.q % 2 ? 0 : 4 // Q1/Q3 Men (0..3), Q2/Q4 Women (4..7)
    const id = 'showcase-' + match.events.length
    if (step.kind === 'pass') {
      const ev: Play = {
        ...base,
        id,
        period: step.q,
        remaining: step.rem,
        teamId: teamIds[step.side]!,
        type: 'pass',
        playerId: pid(step.side, g, 0),
        result: step.res,
        yards: step.yards,
      }
      if (step.res === 'complete') {
        ev.targetId = pid(step.side, g, 1)
        if (step.td) ev.touchdown = true
        else if (step.flag) ev.defenderId = pid(1 - step.side, g, 3)
      } else if (step.res === 'intercepted') {
        ev.defenderId = pid(1 - step.side, g, 3)
      }
      match.events.push(ev)
    } else if (step.kind === 'run') {
      const ev: Play = {
        ...base,
        id,
        period: step.q,
        remaining: step.rem,
        teamId: teamIds[step.side]!,
        type: 'run',
        playerId: pid(step.side, g, 2),
        yards: step.yards,
      }
      if (step.td) ev.touchdown = true
      else if (step.flag) ev.defenderId = pid(1 - step.side, g, 3)
      match.events.push(ev)
    } else if (step.kind === 'conv') {
      match.events.push({
        ...base,
        id,
        period: step.q,
        remaining: step.rem,
        teamId: teamIds[step.side]!,
        type: 'conversion',
        playerId: pid(step.side, g, 0),
        points: step.pts,
        conversionSuccess: step.ok,
        conversionKind: 'kick',
      })
    } else if (step.kind === 'flag') {
      match.events.push({
        ...base,
        id,
        period: step.q,
        remaining: step.rem,
        teamId: teamIds[step.side]!,
        type: 'flag',
        playerId: pid(step.side, g, 3),
        targetId: pid(1 - step.side, g, 1),
      })
    } else if (step.kind === 'int') {
      match.events.push({
        ...base,
        id,
        period: step.q,
        remaining: step.rem,
        teamId: teamIds[step.side]!,
        type: 'interception',
        playerId: pid(step.side, g, 3),
        targetId: pid(1 - step.side, g, 0),
        defensiveTouchdown: !!step.td,
      })
    }
  }
  for (const type of ['finish', 'confirm'] as const)
    match.events.push({ ...base, id: 'showcase-' + type, period: 4, remaining: 0, teamId: match.home, type })
  return match
}

const exhibition = makeExhibition()
const showcase = makeShowcase()

/** Both the showcase and exhibition exist only in the broadcast projection, outside the scoring database. */
export function withExhibition(db: Database): Database {
  if (!teamIds.every((id) => db.teams.some((t) => t.id === id))) return db
  const extraPlayers: Player[] = []
  const extraMatches: Match[] = []
  if (!db.matches.some((m) => m.id === showcaseId)) {
    extraPlayers.push(...showcaseSquad)
    extraMatches.push(showcase)
  }
  if (!db.matches.some((m) => m.id === exhibitionId)) {
    extraPlayers.push(...squad)
    extraMatches.push(exhibition)
  }
  if (!extraMatches.length) return db
  return {
    ...db,
    players: [...db.players, ...extraPlayers],
    matches: [...db.matches, ...extraMatches],
  }
}
