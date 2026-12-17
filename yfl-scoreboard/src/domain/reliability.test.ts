import { expect, it } from 'vitest'
import { seed } from '../data/seed'
import { applyCompletePlay, occurrenceSnapshot, snapshot } from './reducer'
import { validateMatch, validatePlay } from './validation'
import type { CompletePlayInput } from './collaboration'
import type { Play } from './types'
const at = '2026-11-10T00:00:00Z'
function fixture() {
 const db = seed(), match = db.matches.find(m => m.id === 'demo')!
 const add = (patch: Partial<Play>) => {
  const play: Play = {id:'event-'+match.events.length, matchId:match.id, type:'clock', teamId:'', period:1, remaining:720, createdAt:at, updatedAt:at, operator:'test', ...patch}
  validatePlay(match, play, db.players); match.events.push(play); return play
 }
 add({type:'possession', teamId:match.home}); add({running:true}); add({running:false, remaining:710})
 const input: CompletePlayInput = {type:'run', teamId:match.home, playerId:'demo-g12-0', period:1, remaining:710, yards:2, ending:'out', context:{possession:match.home, field:snapshot(match).roster.flatMap(row=>row.field)}, roundId:'round', backfillReason:'补记上一回合'}
 return {db, match, add, input}
}
it('backfills stopped same-second plays after possession change, also for legacy records',()=>{
 const f=fixture();f.add({type:'possession',teamId:f.match.away,remaining:710})
 const next=applyCompletePlay(f.match,f.input,{id:'complete',at,operator:'test'})
 expect(()=>validateMatch(next,f.db.players)).not.toThrow()
 expect(snapshot(next)).toMatchObject({possession:f.match.away,remaining:710})
 expect(snapshot(next).players['demo-g12-0']?.rushYards).toBe(2)
 delete next.events.at(-1)!.occurrenceContext
 expect(()=>validateMatch(next,f.db.players)).not.toThrow()
})
it('uses captured field and event anchor through equal-clock substitution and possession changes',()=>{
 const f=fixture();f.input.context.afterEventId=f.match.events.at(-1)!.id
 f.add({type:'substitution',teamId:f.match.home,remaining:710,playerId:'demo-g12-0',targetId:'demo-g12-9'})
 f.add({type:'possession',teamId:f.match.away,remaining:710});f.add({type:'possession',teamId:f.match.home,remaining:710})
 expect(()=>validateMatch(applyCompletePlay(f.match,f.input,{id:'complete',at,operator:'test'}),f.db.players)).not.toThrow()
 delete f.input.context.afterEventId
 expect(()=>validateMatch(applyCompletePlay(f.match,f.input,{id:'no-anchor',at,operator:'test'}),f.db.players)).not.toThrow()
 f.input.context.afterEventId='missing'
 expect(()=>validateMatch(applyCompletePlay(f.match,f.input,{id:'bad',at,operator:'test'}),f.db.players)).toThrow('关联事件')
})
it('rejects invented context without erasing earlier-clock history',()=>{
 const f=fixture();f.add({type:'possession',teamId:f.match.away,remaining:710})
 expect(()=>occurrenceSnapshot(f.match,1,709,f.input.context)).toThrow('上下文')
 f.input.context.field[0]='missing'
 expect(()=>validateMatch(applyCompletePlay(f.match,f.input,{id:'bad',at,operator:'test'}),f.db.players)).toThrow()
})
it('rejects full-roster wrong-gender substitution and retains official 12-minute quarters',()=>{
 const f=fixture(),roster=structuredClone(snapshot(f.match).roster);roster[0]!.field[0]='demo-g12-10'
 expect(()=>f.add({type:'substitution',teamId:f.match.home,remaining:710,roster})).toThrow('性别')
 expect(f.db.matches.find(m=>!m.demo&&m.stage==='小组赛')!.rules.periods).toEqual(['男','女','男','女'].map(gender=>({gender,seconds:720})))
})
