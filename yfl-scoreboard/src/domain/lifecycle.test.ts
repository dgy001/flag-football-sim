import { expect, it } from 'vitest'
import { seed } from '../data/seed'
import { snapshot } from './reducer'
import { periodGender } from './rules'
import { validatePlay } from './validation'
import type { Play } from './types'
it('defensive flag turnover gives possession to the defender team and charges the attacking team',()=>{
 const db=seed(),m=db.matches.at(-1)!;let n=0
 function add(p:Partial<Play>){const e={id:String(n++),matchId:m.id,period:1,remaining:700,teamId:m.home,type:'clock',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),operator:'test',...p} as Play;validatePlay(m,e,db.players);m.events.push(e)}
 add({running:true});add({type:'possession'});add({type:'flag',teamId:m.away,playerId:'demo-rc-5',targetId:'demo-g12-1',turnover:true});const s=snapshot(m);expect(s.possession).toBe(m.away);expect(s.teams[m.home]!.turnovers).toBe(1);expect(s.teams[m.away]!.turnovers).toBe(0)
})
it('interception keeps the new offense even when end Drive is selected',()=>{
 const db=seed(),m=db.matches.at(-1)!;let n=0
 function add(p:Partial<Play>){const e={id:String(n++),matchId:m.id,period:1,remaining:700,teamId:m.home,type:'clock',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),operator:'test',...p} as Play;validatePlay(m,e,db.players);m.events.push(e)}
 add({running:true});add({type:'possession'});add({type:'pass',playerId:'demo-g12-0',defenderId:'demo-rc-5',result:'intercepted',endDrive:true});expect(snapshot(m).possession).toBe(m.away)
})
it('replays all four quarters, overtime, confirmation and historical conflicts',()=>{
 const db=seed(),m=db.matches.at(-1)!;let counter=0
 function add(patch:Partial<Play>){const s=snapshot(m);const at=new Date().toISOString();const e:Play={id:`life-${counter++}`,matchId:m.id,type:'clock',period:s.period,remaining:s.remaining,teamId:m.home,operator:'test',createdAt:at,updatedAt:at,...patch};validatePlay(m,e,db.players);m.events.push(e);return e}
 add({running:true});add({type:'possession'});add({type:'run',playerId:'demo-g12-0',yards:10,touchdown:true});
 for(let period=2;period<=4;period++){
 const roster=m.initialRoster.map(r=>({...r,field:db.players.filter(p=>p.teamId===r.teamId&&p.gender===periodGender(m.rules,period)).slice(0,7).map(p=>p.id)}));add({type:'period',nextPeriod:period,roster});add({running:true});
 }
 add({type:'possession',teamId:m.away});add({type:'run',teamId:m.away,playerId:'demo-rc-10',yards:12,touchdown:true});
 expect(()=>add({type:'finish'})).toThrow('平分');
 add({type:'period',nextPeriod:5,roster:snapshot(m).roster});add({running:true,remaining:600});add({type:'possession'});add({type:'run',playerId:'demo-g12-10',yards:3,touchdown:true});add({type:'finish'});add({type:'confirm'});
 expect(snapshot(m)).toMatchObject({status:'已确认',period:5});expect(snapshot(m).teams.g12!.score).toBe(12);expect(snapshot(m).quarters.g12).toEqual([6,0,0,0,6]);expect(snapshot(m).teams.rc!.score).toBe(6)
})
