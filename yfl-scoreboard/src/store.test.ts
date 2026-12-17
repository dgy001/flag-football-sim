import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seed } from './data/seed'
import { addPlay, collaboration, commit, getMatch, init, reopen, revise, store, transact, clockAction, prepareMatch, submitCompletePlay, reviseCompletePlay } from './store'
import type { CompletePlayInput } from './domain/collaboration'
import { snapshot } from './domain/reducer'

describe('application save and revision flow',()=>{
 beforeEach(async()=>{if(!store.ready)await init();await commit(db=>{const fresh=seed();Object.assign(db,fresh,{version:db.version})})})
 it('saves reactive payloads and replays pass, substitution, correction and confirmation',async()=>{
  const base={period:1,remaining:700,teamId:'g12'}
  expect(await addPlay('demo',{...base,type:'clock',running:true,status:'进行中'})).toBe(true)
  expect(await addPlay('demo',{...base,type:'pass',id:'unique-play',playerId:'demo-g12-0',targetId:'demo-g12-1',yards:20,result:'complete',touchdown:true})).toBe(true)
  expect(await addPlay('demo',{...base,type:'pass',id:'unique-play',playerId:'demo-g12-0',targetId:'demo-g12-1',yards:20,result:'complete',touchdown:true})).toBe(true)
  expect(snapshot(getMatch(store.db,'demo')).teams.g12!.score).toBe(6)
  expect(await addPlay('demo',{...base,type:'substitution',playerId:'demo-g12-1',targetId:'demo-g12-9'})).toBe(true)
  const m=getMatch(store.db,'demo');expect(snapshot(m).roster[0]!.field).toContain('demo-g12-9')
  expect(await addPlay('demo',{...base,type:'finish'})).toBe(true)
  expect(await addPlay('demo',{...base,type:'confirm'})).toBe(true)
  expect(await reopen('demo','核对码数')).toBe(true)
  expect(await revise('demo','unique-play',{yards:25},'修正推进码数')).toBe(true)
  expect(snapshot(getMatch(store.db,'demo')).teams.g12!.passYards).toBe(25)
  expect(getMatch(store.db,'demo').audit.length).toBeGreaterThan(5)
 })
 it('clears stale interception fields when replacing a pass result',async()=>{
  const base={period:1,remaining:700,teamId:'g12'}
  await addPlay('demo',{...base,type:'clock',running:true})
  await addPlay('demo',{...base,id:'pick',type:'pass',playerId:'demo-g12-0',defenderId:'demo-rc-0',result:'intercepted',defensiveTouchdown:true})
  expect(await revise('demo','pick',{type:'pass',teamId:'g12',playerId:'demo-g12-0',targetId:'demo-g12-1',result:'complete',yards:5,touchdown:false},'更正传球结果')).toBe(true)
  const s=snapshot(getMatch(store.db,'demo'));expect(s.teams.rc!.score).toBe(0);expect(s.teams.g12!.passYards).toBe(5);expect(s.players['demo-rc-0']).toBeUndefined()
 })
 it('allows choosing opening offense before starting the clock and changing it while paused',async()=>{
  const base={period:1,remaining:720}
  expect(await addPlay('demo',{...base,type:'possession',teamId:'rc'})).toBe(true)
  let s=snapshot(getMatch(store.db,'demo'));expect(s).toMatchObject({status:'未开始',startedAt:null,runningSince:null,possession:'rc',drive:1,remaining:720})
  expect(await addPlay('demo',{...base,type:'run',teamId:'rc',playerId:'demo-rc-0',yards:1})).toBe(false)
  expect(await addPlay('demo',{...base,type:'clock',teamId:'rc',running:true})).toBe(true)
  expect(await addPlay('demo',{...base,type:'clock',teamId:'rc',running:false})).toBe(true)
  expect(await addPlay('demo',{...base,type:'possession',teamId:'g12'})).toBe(true)
  s=snapshot(getMatch(store.db,'demo'));expect(s).toMatchObject({status:'暂停',possession:'g12',drive:2,runningSince:null})
 })
 it('rejects choosing offense before rules and rosters are ready',async()=>{
  await commit(db=>{getMatch(db,'demo').rules.confirmed=false})
  expect(await addPlay('demo',{type:'possession',period:1,remaining:720,teamId:'g12'})).toBe(false)
  expect(store.error).toContain('确认比赛规则')
 })
 it.each(['home','away'] as const)('allows legacy %s sessions to submit management changes through the store',async role=>{
  collaboration.mode='lan';collaboration.session={id:'legacy-'+role,role,teamId:role==='home'?'g12':'rc',matchId:'demo',operator:'设备'}
  const fetch=vi.fn().mockImplementation(async(_url:string,options:RequestInit)=>{
   const command=JSON.parse(options.body as string);const db=seed();db.version=store.db.version+1;db.teams=command.changes[0].teams
   return {ok:true,json:async()=>({db,serverNow:Date.now()})}
  });vi.stubGlobal('fetch',fetch)
  try {
   expect(await commit(db=>{db.teams[0]!.name='共同管理'})).toBe(true)
   expect(fetch).toHaveBeenCalledOnce();const command=JSON.parse(fetch.mock.calls[0]![1].body as string)
   expect(command).toMatchObject({kind:'manage',changes:[{kind:'teams'}]});expect(store.db.teams[0]!.name).toBe('共同管理')
  } finally {collaboration.mode='local';collaboration.session=null;vi.unstubAllGlobals()}
 })
 it('requires explicit points and a reason for new team-only scores',async()=>{
  await clockAction('demo',{action:'start'})
  const base={type:'score' as const,teamId:'g12',period:1,remaining:700,scoreKind:'safety' as const}
  expect(await addPlay('demo',base)).toBe(false)
  expect(await addPlay('demo',{...base,points:2})).toBe(false)
  expect(await addPlay('demo',{...base,points:2,note:'裁判确认安全分'})).toBe(true)
 })
 it('saves reactive roster configuration and leaves cleared optional confirmations unresolved',async()=>{
  const match=getMatch(store.db,'demo')
  expect(await prepareMatch('demo',{...match.rules,confirmations:{extraScope:''}},match.initialRoster)).toBe(true)
  expect(getMatch(store.db,'demo').rules.confirmations).toEqual({})
 })
 it('stops immediately and persists mandatory reasons before resuming',async()=>{
  expect(await clockAction('demo',{action:'start'})).toBe(true)
  expect(await clockAction('demo',{action:'stop'})).toBe(true)
  const pause=getMatch(store.db,'demo').events.at(-1)!
  expect(pause).toMatchObject({clockAction:'stop',reasonPending:true,running:false})
  expect(snapshot(getMatch(store.db,'demo')).runningSince).toBeNull()
  expect(await clockAction('demo',{action:'resume'})).toBe(false)
  expect(await clockAction('demo',{action:'reason',eventId:pause.id,reason:'other'})).toBe(false)
  expect(await clockAction('demo',{action:'reason',eventId:pause.id,reason:'injury'})).toBe(true)
  expect(await clockAction('demo',{action:'resume'})).toBe(true)
 })
 it('atomically voids linked scoring and rejects a batch with an invalid tail',async()=>{
  const base={period:1,remaining:700,teamId:'g12'}
  await addPlay('demo',{...base,type:'clock',running:true})
  await addPlay('demo',{...base,id:'score-to-void',type:'run',playerId:'demo-g12-0',yards:10,touchdown:true})
  expect(await transact('demo',[{kind:'revise',eventId:'score-to-void',patch:{voided:true}},{kind:'add',play:{...base,type:'possession',teamId:'rc'}}],'裁判判定进攻无效')).toBe(true)
  expect(snapshot(getMatch(store.db,'demo')).teams.g12!.score).toBe(0)
  const version=store.db.version
  expect(await transact('demo',[{kind:'revise',eventId:'score-to-void',patch:{voided:false}},{kind:'add',play:{...base,type:'run',playerId:'missing-player',yards:5}}],'错误组合')).toBe(false)
  expect(store.db.version).toBe(version)
  expect(getMatch(store.db,'demo').events.find(e=>e.id==='score-to-void')!.voided).toBe(true)
 })
 it('retains state after rejecting an invalid event',async()=>{
  const old=store.db.version
  expect(await addPlay('demo',{type:'run',period:1,remaining:720,teamId:'g12',playerId:'demo-g12-0',yards:1})).toBe(false)
  expect(store.db.version).toBe(old);expect(getMatch(store.db,'demo').events).toHaveLength(0)
 })
 it('retains full play identities through retries and corrects both sides with an audit',async()=>{
  await clockAction('demo',{action:'start'})
  const before=snapshot(getMatch(store.db,'demo'))
  const play:CompletePlayInput={type:'pass',teamId:'g12',playerId:'demo-g12-0',targetId:'demo-g12-1',result:'complete',yards:0,ending:'flag',defenderId:'demo-rc-0',period:1,remaining:before.remaining,context:{possession:before.possession,field:before.roster.flatMap(r=>r.field)}}
  expect(await submitCompletePlay('demo',play)).toBe(true)
  const ids={id:play.id,roundId:play.roundId,scoreId:play.scoreId}
  expect(await submitCompletePlay('demo',play)).toBe(true)
  expect(play).toMatchObject(ids);expect(getMatch(store.db,'demo').events.filter(e=>e.recordingMode==='complete')).toHaveLength(1)
  expect(await reviseCompletePlay('demo',play.id!,{yards:-5},'核对推进')).toBe(true)
  const after=snapshot(getMatch(store.db,'demo'))
  expect(after.players['demo-g12-0']!.passYards).toBe(-5);expect(after.players['demo-g12-1']!.receiveYards).toBe(-5);expect(after.players['demo-rc-0']!.flags).toBe(1)
  expect(after.runningSince).toBe(before.runningSince);expect(after.remaining).toBe(before.remaining)
  expect(await reviseCompletePlay('demo',play.id!,{ending:'out',defenderId:undefined},'更正结束方式')).toBe(true)
  expect(snapshot(getMatch(store.db,'demo')).players['demo-rc-0']).toBeUndefined()
 })
 it('reuses the exact LAN command for cloned retries after a lost response and SSE version changes',async()=>{
  const s=snapshot(getMatch(store.db,'demo'))
  const play:CompletePlayInput={type:'run',teamId:'g12',playerId:'demo-g12-0',yards:0,ending:'out',period:1,remaining:680,context:{possession:s.possession,field:s.roster.flatMap(r=>r.field)}}
  collaboration.mode='lan';collaboration.session={id:'retry-test',role:'referee',teamId:'',matchId:'demo',operator:'记录员'}
  const requests:string[]=[]
  vi.stubGlobal('fetch',vi.fn(async(_url:string,options:RequestInit)=>{requests.push(options.body as string);throw new Error('connection lost')}))
  try {
   expect(await submitCompletePlay('demo',play)).toBe(false)
   store.db.version++
   expect(await submitCompletePlay('demo',structuredClone(play))).toBe(false)
   expect(requests).toHaveLength(2);expect(requests[1]).toBe(requests[0])
   expect(await submitCompletePlay('demo',{...play,yards:5})).toBe(false)
   const first=JSON.parse(requests[0]!),changed=JSON.parse(requests[2]!)
   expect(changed.id).not.toBe(first.id);expect(changed.play.id).toBe(first.play.id)
   expect(changed.expectedVersion).toBe(store.db.version)
   expect(await submitCompletePlay('demo',{...play})).toBe(false)
   expect(requests[3]).toBe(requests[0])
  }finally{collaboration.mode='local';collaboration.session=null;vi.unstubAllGlobals()}
 })

})
