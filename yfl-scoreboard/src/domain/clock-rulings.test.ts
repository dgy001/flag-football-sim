import { describe, expect, it } from 'vitest'
import { seed } from '../data/seed'
import { validateDatabase } from '../repositories'
import { applyClockIntent, expireClock, pendingClockReasons, remaining, snapshot } from './reducer'
import { validateMatch, validatePlay } from './validation'
import type { ClockIntent } from './collaboration'
import type { Play } from './types'
const time = Date.parse('2026-11-05T00:00:00Z')
function setup() {
 const db = seed(); let match = db.matches.find(m=>m.id==='demo')!; let sequence = 0
 const clock = (intent: ClockIntent, seconds = 0) => { match = applyClockIntent(match, intent, { id: 'clock-'+sequence++, at: new Date(time + seconds*1000).toISOString(), operator: '裁判' }); validateMatch(match, db.players); return match }
 const play = (patch: Partial<Play>): Play => ({id:'play-'+sequence++,matchId:match.id,type:'run',teamId:match.home,period:1,remaining:700,playerId:'demo-g12-1',createdAt:new Date(time).toISOString(),updatedAt:new Date(time).toISOString(),operator:'裁判',recordingMode:'team',...patch})
 return {db, clock, play, get match(){return match}}
}
describe('modern clock and rulings',()=>{
 it('stops immediately, persists pending reason and patches the exact stop without moving its clock',()=>{
  const f=setup(); f.clock({action:'start'}); f.clock({action:'stop'},7)
  const stop=f.match.events.at(-1)!
  expect(remaining(snapshot(f.match),time+100000)).toBe(713)
  expect(pendingClockReasons(f.match).map(e=>e.id)).toEqual([stop.id])
  expect(()=>f.clock({action:'resume'},10)).toThrow('补齐')
  for(const patch of [{type:'period',nextPeriod:2},{type:'finish'},{type:'confirm'}] as Partial<Play>[]) expect(()=>validatePlay(f.match,f.play(patch),f.db.players)).toThrow('补齐')
  expect(()=>f.clock({action:'reason',eventId:'wrong',reason:'injury'},10)).toThrow('不存在')
  expect(()=>f.clock({action:'reason',eventId:stop.id,reason:'other'},10)).toThrow('说明')
  f.clock({action:'reason',eventId:stop.id,reason:'injury'},12)
  expect(snapshot(f.match).remaining).toBe(713)
  expect(f.match.events.at(-1)).toMatchObject({id:stop.id,createdAt:stop.createdAt,reasonPending:false,clockReason:'injury'})
  expect(f.match.audit.at(-1)?.before?.reasonPending).toBe(true)
  f.clock({action:'resume'},15); expect(remaining(snapshot(f.match),time+20000)).toBe(708)
 })
 it('makes concurrent stops safe and adjustment explicit, and records authoritative zero once',()=>{
  const f=setup();f.clock({action:'start'}); f.clock({action:'stop'},2);const count=f.match.events.length;f.clock({action:'stop'},3);expect(f.match.events).toHaveLength(count)
  const stop=f.match.events.at(-1)!;f.clock({action:'reason',eventId:stop.id,reason:'referee'},4);f.clock({action:'resume'},5)
  expect(()=>f.clock({action:'adjust',remaining:3},6)).toThrow('原因')
  f.clock({action:'adjust',remaining:3,reason:'correction'},6)
  expect(f.match.events.at(-1)).toMatchObject({remaining:3,previousRemaining:717,running:false})
  f.clock({action:'resume'},7)
  const expired=expireClock(f.match,{id:'expiry',at:new Date(time+11000).toISOString(),operator:'系统'})
  validateMatch(expired,f.db.players);expect(snapshot(expired)).toMatchObject({remaining:0,runningSince:null,status:'暂停'})
  expect(expireClock(expired,{id:'expiry-2',at:new Date(time+12000).toISOString(),operator:'系统'}).events).toHaveLength(expired.events.length)
  expect(()=>validatePlay(expired,f.play({type:'run',touchdown:true}),f.db.players)).not.toThrow()
 })
 it('records penalties without mutating statistics and keeps conversion failures separate',()=>{
  const f=setup();f.clock({action:'start'});const before=snapshot(f.match)
  const penalty=f.play({type:'penalty',penaltyName:'越位',penaltyDecision:'accepted',penaltyEffect:'replay',penaltyDetail:'裁判要求重打',playerId:undefined,roundId:'round-1'})
  validatePlay(f.match,penalty,f.db.players);validatePlay(f.match,{...penalty,playerId:'demo-g12-9'},f.db.players);f.match.events.push(penalty);expect(snapshot(f.match)).toEqual(before)
  const failed=f.play({type:'conversion',conversionKind:'pass',conversionSuccess:false,points:0,scoreId:'extra-1'})
  validatePlay(f.match,failed,f.db.players);f.match.events.push(failed)
  const success=f.play({type:'conversion',conversionKind:'run',conversionSuccess:true,points:2,scoreId:'extra-1'})
  validatePlay(f.match,success,f.db.players);f.match.events.push(success)
  expect(snapshot(f.match).teams[f.match.home]!.score).toBe(2);expect(snapshot(f.match).players).toEqual({})
  expect(()=>validatePlay(f.match,f.play({...penalty,id:'bad',yards:10}),f.db.players)).toThrow('判罚不自动')
 })
 it('rejects malformed optional fields, including audit payloads and rules, while accepting old clocks',()=>{
  const f=setup();f.clock({action:'start'});f.db.matches[f.db.matches.findIndex(m=>m.id==='demo')]=f.match
  expect(()=>validateDatabase(f.db)).not.toThrow()
  const bad=structuredClone(f.db);bad.matches.find(m=>m.id==='demo')!.events[0]!.reasonPending='yes' as never;expect(()=>validateDatabase(bad)).toThrow('布尔')
  const rules=structuredClone(f.db);rules.matches[0]!.rules.confirmations={conversionStats:'yes' as never};expect(()=>validateDatabase(rules)).toThrow('配置')
  const legacy=structuredClone(f.db);const e=legacy.matches.find(m=>m.id==='demo')!.events[0]!;delete e.clockAction;e.running=false;e.status='暂停';expect(()=>validateDatabase(legacy)).not.toThrow()
 })
})
