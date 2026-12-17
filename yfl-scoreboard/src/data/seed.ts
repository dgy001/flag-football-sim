import { m1Result } from './recordedResults'
import { registeredPlayers } from './registeredPlayers'
import type { Database, Match, Player, Rules, Team } from '../domain/types'
import { currentPeriods } from '../domain/rules'
export const rules = (): Rules => ({ players: 7, quarterSeconds: 720, overtimeSeconds: 600, touchdown: 6, extra: 3, safety: 2, confirmed: false, confirmations: {}, periods: currentPeriods() })
export const teams: Team[] = [
  { id: 'g12', name: '高三年级队', short: 'G12', group: 'A' }, { id: 'rc', name: '容川学院', short: '容川', group: 'A' }, { id: 'qy', name: '栖云学院', short: '栖云', group: 'A' },
  { id: 'g11', name: '高二年级队', short: 'G11', group: 'B' }, { id: 'yg', name: '旸谷学院', short: '旸谷', group: 'B' }, { id: 'hx', name: '含谿学院', short: '含谿', group: 'B' },
]
const make = (id: string, home: string, away: string, date: string, label: string, stage: Match['stage'], group?: 'A' | 'B'): Match => ({ id, home, away, date, label, stage, group, rules: rules(), initialRoster: [], events: [], audit: [] })
export function seed(): Database {
 const matches = [make('m1','g12','rc','2026-11-05T20:00','第 1 轮','小组赛','A'),make('m2','g11','yg','2026-11-10T20:00','第 2 轮','小组赛','B'),make('m3','g12','qy','2026-11-19T20:00','第 3 轮','小组赛','A'),make('m4','g11','hx','2026-11-26T20:00','第 4 轮','小组赛','B'),make('m5','rc','qy','2026-12-03T20:00','第 5 轮','小组赛','A'),make('m6','yg','hx','2026-12-10T20:00','第 6 轮','小组赛','B'),make('s1','','','2026-12-16T20:00','A1 对 B2','半决赛'),make('s2','','','2026-12-17T20:00','B1 对 A2','半决赛'),make('f1','','','2026-12-24T20:00','新年碗','决赛')]
 matches.find(m => m.id === 'm1')!.events = structuredClone(m1Result)
 const players: Player[] = []
 for (const team of teams.slice(0,2)) for (let i=0;i<20;i++) players.push({ id:`demo-${team.id}-${i}`, teamId:team.id, name:`演示${i<10?'男生':'女生'}${i%10+1}`, number:i+1, gender:i<10?'男':'女', positions:[i%10===0?'QB':i%10===1?'RB':i%10<5?'WR':'DEF'] })
 players.push(...structuredClone(registeredPlayers))
 const demo=make('demo','g12','rc','','练习模式','模拟赛'); demo.demo=true; demo.rules.confirmed=true
 demo.initialRoster=[demo.home,demo.away].map(teamId=>({teamId,participants:players.filter(p=>p.id.startsWith('demo-')&&p.teamId===teamId).map(p=>p.id),field:players.filter(p=>p.id.startsWith('demo-')&&p.teamId===teamId&&p.gender==='男').slice(0,7).map(p=>p.id)}))
 return { schema:1, version:0, teams:structuredClone(teams), players, matches:[...matches,demo], operator:'本地计分员' }
}
