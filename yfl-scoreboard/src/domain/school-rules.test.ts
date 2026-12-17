import { expect, it } from 'vitest'
import { seed } from '../data/seed'
import { snapshot } from './reducer'
import { validatePlay } from './validation'
import { standings } from './standings'
import type { Play } from './types'
it('credits an associated flag once without duplicating offensive yards',()=>{const db=seed(),m=db.matches.at(-1)!;m.events.push({id:'a',matchId:m.id,type:'pass',period:1,remaining:700,teamId:m.home,playerId:'demo-g12-0',targetId:'demo-g12-1',defenderId:'demo-rc-0',result:'complete',yards:12,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),operator:'test'});const s=snapshot(m);expect(s.players['demo-rc-0']!.flags).toBe(1);expect(s.teams.g12!.passYards).toBe(12)})
it('uses two points for a school league win',()=>{const db=seed(),m=db.matches[0]!;const base={matchId:m.id,period:1,remaining:0,teamId:m.home,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),operator:'test'};m.events=[{...base,id:'f',type:'forfeit',teamId:m.away},{...base,id:'c',type:'confirm'}];expect(standings(db,'A').find(r=>r.teamId===m.home)!.points).toBe(2)})
it('rejects wrong gender in the first quarter',()=>{const db=seed(),m=db.matches.at(-1)!;m.initialRoster[0]!.field[0]='demo-g12-10';const play:Play={id:'start',matchId:m.id,type:'clock',period:1,remaining:720,teamId:m.home,running:true,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),operator:'test'};expect(()=>validatePlay(m,play,db.players)).toThrow('性别')})
