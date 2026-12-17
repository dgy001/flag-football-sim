// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { SharedService } from './service'
import { apiHandler, start } from './index'
import { snapshot } from '../src/domain/reducer'
import { resolveFixtures } from '../src/domain/standings'
import type { Database, Match, Play } from '../src/domain/types'
import type { Command, CompletePlayInput } from '../src/domain/collaboration'
const dirs: string[] = [], servers: Server[] = []
afterEach(async()=>{ for(const server of servers.splice(0)) { server.closeAllConnections(); await new Promise<void>(resolve=>server.close(()=>resolve())) } await Promise.all(dirs.splice(0).map(dir=>rm(dir,{recursive:true,force:true}))) })
async function setup() {
 const dir = await mkdtemp(join(tmpdir(),'yfl-service-')); dirs.push(dir); const file=join(dir,'state.json'); const service=await new SharedService(file,'host-secret').init()
 const referee=await service.create('demo','裁判','host-secret'); const home=await service.join(referee.joinCodes.home,'主队'); const away=await service.join(referee.joinCodes.away,'客队')
 const send=(token:string,command:Omit<Command,'id'>|Record<string,unknown>)=>service.command(token,{id:randomUUID(),expectedVersion:service.state().db.version,...command} as Command)
 await send(referee.token,{kind:'add',matchId:'demo',play:{type:'clock',teamId:'g12',period:1,remaining:720,running:true,status:'进行中'}})
 await send(referee.token,{kind:'add',matchId:'demo',play:{type:'possession',teamId:'g12',period:1,remaining:720}})
 return {file,service,referee,home,away,send}
}
describe('shared service',()=>{
 it('starts Vite and API together on one HTTP entry', async()=>{
  const dir=await mkdtemp(join(tmpdir(),'yfl-entry-'));dirs.push(dir)
  const previous={PORT:process.env.PORT,YFL_DATA:process.env.YFL_DATA};process.env.PORT='0';process.env.YFL_DATA=join(dir,'state.json')
  const instance=await start()
  try { if(!instance.server.listening)await new Promise<void>(resolve=>instance.server.once('listening',resolve));const address=instance.server.address();if(!address||typeof address==='string')throw new Error('no port');const base=`http://127.0.0.1:${address.port}`;expect((await (await fetch(base+'/api/health')).json()).service).toBe('yfl-scoreboard');expect(await (await fetch(base+'/')).text()).toContain('/src/main.ts') }
  finally { await instance.vite.close();instance.server.closeAllConnections();await new Promise<void>(resolve=>instance.server.close(()=>resolve()));for(const field of ['PORT','YFL_DATA'] as const)if(previous[field]===undefined)delete process.env[field];else process.env[field]=previous[field] }
 })

 it('serializes concurrent team events, deduplicates retries and survives restart with sessions',async()=>{
  const {file,service,home,away,send}=await setup()
  const commands=Array.from({length:12},(_,i)=>({id:'run-'+i,kind:'add' as const,matchId:'demo',play:{type:'run' as const,teamId:'g12',playerId:'demo-g12-1',period:1,remaining:700,yards:1}}))
  await Promise.all(commands.map(command=>service.command(home.token,command)))
  await service.command(home.token,commands[0]!)
  await send(away.token,{kind:'add',matchId:'demo',play:{type:'flag',teamId:'rc',playerId:'demo-rc-1',period:1,remaining:700}})
  const restarted=await new SharedService(file,'host-secret').init(); const m=restarted.state().db.matches.find(m=>m.id==='demo')!
  expect(m.events.filter(e=>e.type==='run')).toHaveLength(12); expect(snapshot(m).teams.g12!.rushYards).toBe(12); expect(snapshot(m).players['demo-rc-1']!.flags).toBe(1); expect(restarted.session(home.token).operator).toBe('主队')
  await expect(service.command(home.token,{...commands[0]!,play:{...commands[0]!.play,yards:99}})).rejects.toThrow('不同内容')
 })
 it.each(['home','away'] as const)('allows legacy %s sessions to control clocks, record either team, revise others and manage data',async role=>{
  const {service,referee,home,away,send}=await setup();const actor={home,away}[role]
  await expect(service.create('demo','冒名','wrong')).rejects.toThrow('密钥')
  await expect(service.join('made-up','冒名')).rejects.toThrow('无效')
  await send(actor.token,{kind:'add',matchId:'demo',play:{type:'clock',teamId:'g12',period:1,remaining:700,running:false}})
  await send(actor.token,{kind:'add',matchId:'demo',play:{type:'clock',teamId:'g12',period:1,remaining:700,running:true}})
  for(const [teamId,playerId] of [['g12','demo-g12-1'],['rc','demo-rc-1']]) await send(actor.token,{kind:'add',matchId:'demo',play:{type:'run',teamId,playerId,period:1,remaining:700,yards:5,sessionId:'fake',operator:'fake'}})
  const own=service.state().db.matches.find(m=>m.id==='demo')!.events.at(-1)!
  expect(own).toMatchObject({sessionId:actor.session.id,operator:actor.session.operator,recordingMode:'team'})
  await send(referee.token,{kind:'add',matchId:'demo',play:{id:'other',type:'run',teamId:'g12',playerId:'demo-g12-1',period:1,remaining:700,yards:5}})
  await expect(send(actor.token,{kind:'revise',matchId:'demo',eventId:'other',expectedVersion:0,patch:{yards:7},reason:'核对'})).rejects.toThrow('版本冲突')
  await send(actor.token,{kind:'revise',matchId:'demo',eventId:'other',patch:{yards:7,sessionId:'fake',operator:'fake'},reason:'核对'})
  const match=service.state().db.matches.find(m=>m.id==='demo')!
  expect(match.events.find(e=>e.id==='other')).toMatchObject({yards:7,sessionId:referee.session.id,operator:'裁判'})
  expect(match.audit.at(-1)).toMatchObject({operator:actor.session.operator,sessionId:actor.session.id,role,reason:'核对'})
  const teams=service.state().db.teams;teams[0]!.name='共享更名'
  await send(actor.token,{kind:'manage',changes:[{kind:'teams',teams}]})
  expect(service.state().db.teams[0]!.name).toBe('共享更名')
  await send(actor.token,{kind:'import',database:service.state().db})
  const otherMatch=service.state().db.matches.find(m=>m.id!=='demo')!
  await expect(send(actor.token,{kind:'add',matchId:otherMatch.id,play:{type:'clock',teamId:otherMatch.home,period:1,remaining:700}})).rejects.toThrow('不属于本场')
  await expect(send(actor.token,{kind:'manage',changes:[{kind:'resetDemo',matchId:otherMatch.id}]})).rejects.toThrow('会话所属比赛')
  await expect(send('',{kind:'import',database:service.state().db})).rejects.toThrow('会话')
 })
 it('counts independent defense and scores once without changing possession or the unified clock',async()=>{
  const {service,home,away,send}=await setup();const before=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  await send(home.token,{kind:'add',matchId:'demo',play:{type:'pass',teamId:'g12',playerId:'demo-g12-0',result:'intercepted',period:1,remaining:600}})
  await send(away.token,{kind:'add',matchId:'demo',play:{type:'interception',teamId:'rc',playerId:'demo-rc-1',defensiveTouchdown:true,scoreId:'round1',period:1,remaining:600}})
  await send(away.token,{kind:'add',matchId:'demo',play:{type:'score',teamId:'rc',scoreKind:'other',points:6,note:'裁判确认球队得分',scoreId:'round1',period:1,remaining:600}})
  const state=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  expect(state.teams.g12!.turnovers).toBe(1);expect(state.players['demo-rc-1']!.interceptions).toBe(1);expect(state.teams.rc!.score).toBe(6);expect(state.possession).toBe('g12');expect(state.runningSince).toBe(before.runningSince);expect(state.remaining).toBe(before.remaining)
 })
 it('locks finished results, allows team sessions to reopen, and rejects stale control commands',async()=>{
  const {service,home,referee,send}=await setup()
  await send(home.token,{kind:'add',matchId:'demo',play:{id:'td',type:'run',teamId:'g12',playerId:'demo-g12-1',period:1,remaining:600,yards:10,touchdown:true}})
  await expect(send(referee.token,{kind:'add',matchId:'demo',expectedVersion:0,play:{type:'clock',teamId:'g12',period:1,remaining:600,running:false}})).rejects.toThrow('版本冲突')
  await send(referee.token,{kind:'add',matchId:'demo',play:{type:'finish',teamId:'g12',period:1,remaining:600}})
  await send(referee.token,{kind:'add',matchId:'demo',play:{type:'confirm',teamId:'g12',period:1,remaining:600}})
  await expect(send(home.token,{kind:'revise',matchId:'demo',eventId:'td',expectedVersion:service.state().db.version,patch:{yards:9},reason:'修改'})).rejects.toThrow('修正模式')
  await send(home.token,{kind:'reopen',matchId:'demo',expectedVersion:service.state().db.version,reason:'核对'})
  await send(home.token,{kind:'revise',matchId:'demo',eventId:'td',patch:{yards:9},reason:'修改'})
  expect(snapshot(service.state().db.matches.find(m=>m.id==='demo')!).status).toBe('暂停')
 })
 it('uses authoritative clock intents across operators, preserves pending reasons across restart, and expires once',async()=>{
  const {service,file,home,away,send}=await setup()
  await service.command(home.token,{id:'stop-1',kind:'clock',matchId:'demo',action:'stop'})
  await service.command(away.token,{id:'stop-2',kind:'clock',matchId:'demo',action:'stop'})
  let match=service.state().db.matches.find(m=>m.id==='demo')!
  expect(match.events.filter(e=>e.reasonPending)).toHaveLength(1)
  expect(snapshot(match).runningSince).toBeNull()
  const restarted=await new SharedService(file,'host-secret').init()
  expect(restarted.state().db.matches.find(m=>m.id==='demo')!.events.find(e=>e.id==='stop-1')?.reasonPending).toBe(true)
  await expect(send(away.token,{kind:'clock',matchId:'demo',action:'resume'})).rejects.toThrow('补齐')
  await send(away.token,{kind:'clock',matchId:'demo',action:'reason',eventId:'stop-1',reason:'injury'})
  await send(home.token,{kind:'clock',matchId:'demo',action:'adjust',reason:'correction',remaining:1})
  await send(home.token,{kind:'clock',matchId:'demo',action:'resume'})
  await service.expireDue(Date.now()+2000); await service.expireDue(Date.now()+3000)
  match=service.state().db.matches.find(m=>m.id==='demo')!
  expect(match.events.filter(e=>e.clockAction==='expire')).toHaveLength(1)
  expect(snapshot(match)).toMatchObject({remaining:0,runningSince:null,status:'暂停'})
  await send(home.token,{kind:'add',matchId:'demo',play:{type:'run',teamId:'g12',playerId:'demo-g12-1',touchdown:true,period:1,remaining:0}})
  expect(snapshot(service.state().db.matches.find(m=>m.id==='demo')!).teams.g12!.score).toBe(6)
 })
 it('commits a ruling atomically, deduplicates retries, and rolls back invalid whole-tail changes including audits',async()=>{
  const {service,home,send}=await setup()
  await send(home.token,{kind:'add',matchId:'demo',play:{id:'td-atomic',type:'run',teamId:'g12',playerId:'demo-g12-1',period:1,remaining:700,touchdown:true,yards:10,roundId:'r1'}})
  await send(home.token,{kind:'add',matchId:'demo',play:{id:'sub-atomic',type:'substitution',teamId:'g12',playerId:'demo-g12-1',targetId:'demo-g12-9',period:1,remaining:700}})
  const before=service.state().db
  await expect(send(home.token,{kind:'transaction',matchId:'demo',reason:'判罚重打',changes:[{kind:'revise',eventId:'td-atomic',patch:{voided:true}},{kind:'revise',eventId:'sub-atomic',patch:{playerId:'demo-g12-9'}}]})).rejects.toThrow('sub-atomic')
  expect(service.state().db).toEqual(before)
  const command:Command={id:'atomic-1',kind:'transaction',matchId:'demo',expectedVersion:before.version,reason:'判罚重打',changes:[{kind:'revise',eventId:'td-atomic',patch:{voided:true}},{kind:'add',play:{id:'pen-atomic',type:'penalty',teamId:'g12',period:1,remaining:700,roundId:'r1',penaltyName:'犯规',penaltyDecision:'accepted',penaltyEffect:'replay',penaltyDetail:'本次进攻无效'}}]}
  await service.command(home.token,command);await service.command(home.token,command)
  const match=service.state().db.matches.find(m=>m.id==='demo')!
  expect(snapshot(match).teams.g12!.score).toBe(0);expect(snapshot(match).players['demo-g12-1']).toBeUndefined()
  expect(match.audit.filter(a=>a.reason==='判罚重打')).toHaveLength(2)
  expect(match.audit.find(a=>a.eventId==='td-atomic'&&a.reason==='判罚重打')?.before?.touchdown).toBe(true)
 })
 it('exposes real HTTP commands and SSE notifications; revoked sessions cannot write',async()=>{
  const {service,home}=await setup();const api=apiHandler(service);const server=createServer((req,res)=>{void api(req,res)});servers.push(server)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const address=server.address();if(!address||typeof address==='string')throw new Error('no port');const base=`http://127.0.0.1:${address.port}`
  expect((await (await fetch(base+'/api/health')).json()).service).toBe('yfl-scoreboard')
  const connect=await fetch(base+'/api/sessions/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({matchId:'demo',operator:'  新设备  '})})
  expect(connect.status).toBe(200);const connected=await connect.json();expect(connected.session).toMatchObject({matchId:'demo',operator:'新设备',role:'referee'});expect(connected.token).toBeTruthy();expect(connected.joinCodes).toBeUndefined()
  const command={id:'connected-clock',kind:'add',matchId:'demo',expectedVersion:connected.db.version,play:{type:'clock',teamId:'g12',period:1,remaining:650,running:false}}
  const write=await fetch(base+'/api/commands',{method:'POST',headers:{Authorization:'Bearer '+connected.token},body:JSON.stringify(command)});expect(write.status).toBe(200)
  expect((await fetch(base+'/api/sessions/connect',{method:'POST',body:JSON.stringify({matchId:'missing',operator:'设备'})})).status).toBe(400)
  expect((await fetch(base+'/api/sessions/connect',{method:'POST',body:JSON.stringify({matchId:'demo',operator:'  '})})).status).toBe(400)
  const stream=await fetch(base+'/api/events?token='+home.token);const reader=stream.body!.getReader();expect(new TextDecoder().decode((await reader.read()).value)).toContain('ready')
  const response=await fetch(base+'/api/commands',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+home.token},body:JSON.stringify({id:'http-run',kind:'add',matchId:'demo',play:{type:'run',teamId:'g12',playerId:'demo-g12-1',period:1,remaining:700,yards:3}})})
  expect(response.status).toBe(200);expect(new TextDecoder().decode((await reader.read()).value)).toContain('changed');await reader.cancel()
  await service.leave(home.token);expect((await fetch(base+'/api/commands',{method:'POST',headers:{Authorization:'Bearer '+home.token},body:JSON.stringify({id:'x',kind:'add',matchId:'demo',play:{}})})).status).toBe(401)
 })
})

describe('complete play observations',()=>{
 const input = (service: SharedService, patch: Partial<CompletePlayInput> = {}): CompletePlayInput => {
  const state=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  return {id:randomUUID(),roundId:randomUUID(),scoreId:randomUUID(),type:'pass',teamId:'g12',playerId:'demo-g12-0',targetId:'demo-g12-1',result:'complete',yards:0,ending:'flag',defenderId:'demo-rc-1',period:1,remaining:720,context:{possession:state.possession,field:state.roster.flatMap(r=>r.field)},...patch}
 }
 it('saves both sides atomically at captured time, retaining clock and idempotency after restart',async()=>{
  const {service,file,home}=await setup();const before=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  const play=input(service,{yards:-3});const command:Command={id:play.id!,kind:'completePlay',matchId:'demo',expectedVersion:service.state().db.version,play}
  await service.command(home.token,command);await service.command(home.token,command)
  const restarted=await new SharedService(file,'host-secret').init();await restarted.command(home.token,command)
  const m=restarted.state().db.matches.find(m=>m.id==='demo')!,state=snapshot(m)
  expect(m.events.filter(e=>e.recordingMode==='complete')).toHaveLength(1)
  expect(m.events.at(-1)).toMatchObject({period:1,remaining:720,recordingMode:'complete'})
  expect(state.players['demo-g12-0']).toMatchObject({attempts:1,completions:1,passYards:-3})
  expect(state.players['demo-g12-1']).toMatchObject({receptions:1,receiveYards:-3});expect(state.players['demo-rc-1']!.flags).toBe(1)
  expect(state).toMatchObject({remaining:before.remaining,runningSince:before.runningSince,possession:before.possession,period:before.period})
  await expect(service.command(home.token,{...command,play:{...play,yards:10}})).rejects.toThrow('不同内容')
 })
 it('accepts stale versions after clock/unrelated observations but rejects changed participants and period',async()=>{
  const {service,home,send}=await setup();const play=input(service,{type:'run',playerId:'demo-g12-1',targetId:undefined,result:undefined,ending:'out',defenderId:undefined,yards:0});const version=service.state().db.version
  await send(home.token,{kind:'clock',matchId:'demo',action:'stop'})
  await service.command(home.token,{id:play.id!,kind:'completePlay',matchId:'demo',expectedVersion:version,play})
  expect(snapshot(service.state().db.matches.find(m=>m.id==='demo')!).players['demo-rc-1']).toBeUndefined()
  const stale=input(service)
  await send(home.token,{kind:'add',matchId:'demo',play:{type:'substitution',teamId:'g12',playerId:'demo-g12-1',targetId:'demo-g12-9',period:1,remaining:700}})
  await expect(send(home.token,{kind:'completePlay',matchId:'demo',play:stale})).rejects.toThrow('离场')
  await expect(send(home.token,{kind:'completePlay',matchId:'demo',play:input(service,{period:2})})).rejects.toThrow('换节')
 })
 it('counts interception and defensive TD once with linked team scoring without changing possession',async()=>{
  const {service,home,away,send}=await setup();const play=input(service,{result:'intercepted',targetId:undefined,defensiveTouchdown:true,ending:'touchdown',yards:20})
  await send(home.token,{kind:'completePlay',matchId:'demo',play})
  await send(away.token,{kind:'add',matchId:'demo',play:{type:'score',teamId:'rc',scoreKind:'other',points:6,note:'同次得分',scoreId:play.scoreId,period:1,remaining:690}})
  const state=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  expect(state.players['demo-rc-1']).toMatchObject({interceptions:1,defenseTD:1,flags:0});expect(state.teams.rc!.score).toBe(6);expect(state.teams.g12!.turnovers).toBe(1);expect(state.possession).toBe('g12')
 })
 it('rejects missing inputs and conflicting concurrent revisions without partial audits',async()=>{
  const {service,home,away,send}=await setup()
  for(const patch of [{yards:undefined},{ending:undefined},{result:undefined},{defenderId:undefined},{result:'intercepted' as const,defensiveTouchdown:undefined}]) {
   const before=service.state().db
   await expect(send(home.token,{kind:'completePlay',matchId:'demo',play:input(service,patch)})).rejects.toThrow()
   expect(service.state().db).toEqual(before)
  }
  const play=input(service);await send(home.token,{kind:'completePlay',matchId:'demo',play})
  const version=service.state().db.version
  const results=await Promise.allSettled([home,away].map((actor,i)=>send(actor.token,{kind:'revise',matchId:'demo',eventId:play.id,expectedVersion:version,patch:{yards:i+2},reason:'核对码数'})))
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1)
  expect(results.filter(r=>r.status==='rejected')).toHaveLength(1)
 })
 it('rolls back invalid revisions of a complete play across the entire tail',async()=>{
  const {service,home,send}=await setup();const play=input(service)
  await send(home.token,{kind:'completePlay',matchId:'demo',play})
  await send(home.token,{kind:'add',matchId:'demo',play:{type:'substitution',teamId:'g12',playerId:'demo-g12-1',targetId:'demo-g12-9',period:1,remaining:700}})
  const before=service.state().db
  await expect(send(home.token,{kind:'transaction',matchId:'demo',reason:'错误修正',changes:[{kind:'revise',eventId:play.id,patch:{yards:8}},{kind:'revise',eventId:before.matches.find(m=>m.id==='demo')!.events.at(-1)!.id,patch:{playerId:'demo-g12-9'}}]})).rejects.toThrow('后续记录无效')
  expect(service.state().db).toEqual(before)
  await send(home.token,{kind:'revise',matchId:'demo',eventId:play.id,patch:{ending:'out'},reason:'更正结束方式'})
  const state=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  expect(state.players['demo-rc-1']).toBeUndefined()
 })
 it('supports incomplete without target and reasoned backfill without clock changes',async()=>{
  const {service,home,send}=await setup()
  await send(home.token,{kind:'completePlay',matchId:'demo',play:input(service,{result:'incomplete',targetId:undefined,yards:undefined,ending:undefined,defenderId:undefined})})
  await send(home.token,{kind:'clock',matchId:'demo',action:'adjust',remaining:700,reason:'correction'})
  const before=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  await send(home.token,{kind:'add',matchId:'demo',play:{type:'substitution',teamId:'g12',playerId:'demo-g12-1',targetId:'demo-g12-9',period:1,remaining:700}})
  await send(home.token,{kind:'completePlay',matchId:'demo',play:input(service,{remaining:710,context:{possession:before.possession,field:before.roster.flatMap(r=>r.field)},backfillReason:'补记换人前的进攻'})})
  expect(snapshot(service.state().db.matches.find(m=>m.id==='demo')!).runningSince).toBe(before.runningSince)
 })
 it('never credits interception return yards to offense or a flag to the interceptor',async()=>{
  const {service,home,send}=await setup()
  await send(home.token,{kind:'completePlay',matchId:'demo',play:input(service,{result:'intercepted',targetId:undefined,defensiveTouchdown:false,ending:'flag',yards:17,returnFlaggerId:'demo-g12-1'})})
  const state=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  expect(state.players['demo-rc-1']).toMatchObject({interceptions:1,flags:0})
  expect(state.players['demo-g12-0']).toMatchObject({attempts:1,completions:0,passYards:0})
  expect(state.teams.g12).toMatchObject({passYards:0,rushYards:0,turnovers:1})
 })
 it('rejects future occurrences, malformed reasons and invented historical field membership atomically',async()=>{
  const {service,home,send}=await setup()
  for(const patch of [{remaining:0},{remaining:901},{remaining:-1},{period:2,backfillReason:'补记'},{backfillReason:'   '},{backfillReason:42 as unknown as string},{context:{possession:'g12',field:[]},backfillReason:'补记'}]) {
   const before=service.state().db
   await expect(send(home.token,{kind:'completePlay',matchId:'demo',play:input(service,patch)})).rejects.toThrow()
   expect(service.state().db).toEqual(before)
  }
  await send(home.token,{kind:'clock',matchId:'demo',action:'adjust',remaining:700,reason:'correction'})
  const before=service.state().db
  await expect(send(home.token,{kind:'completePlay',matchId:'demo',play:input(service,{remaining:710,targetId:'demo-g12-9',context:{possession:'g12',field:['demo-g12-0','demo-g12-9','demo-rc-1']},backfillReason:'错误名单'})})).rejects.toThrow(/场上|发生上下文与比赛历史不一致/)
  expect(service.state().db).toEqual(before)
 })
 it('backfills a prior period against its own field and retains transitions into later captured periods',async()=>{
  const {service,home,send}=await setup()
  const captured=input(service)
  const db=service.state().db,m=db.matches.find(m=>m.id==='demo')!
  const at=new Date().toISOString()
  m.events.push({id:'p2',matchId:'demo',type:'period',teamId:'',period:1,nextPeriod:2,remaining:0,createdAt:at,updatedAt:at,operator:'裁判'})
  await send(home.token,{kind:'import',database:db})
  await send(home.token,{kind:'completePlay',matchId:'demo',play:{...captured,backfillReason:'补记第一节'}})
  const state=snapshot(service.state().db.matches.find(m=>m.id==='demo')!)
  expect(state).toMatchObject({period:2,remaining:720,status:'阶段结束',runningSince:null})
  expect(state.players['demo-g12-1']!.receptions).toBe(1)
 })

})

function fixtureEvent(match: Match, patch: Partial<Play>): Play {
 const at = '2026-11-01T12:00:00.000Z'
 return {id:randomUUID(),matchId:match.id,type:'clock',teamId:match.home,period:1,remaining:720,createdAt:at,updatedAt:at,operator:'test',...patch}
}
function confirmedWinner(db: Database, id: string, homeWins = true) {
 const m=db.matches.find(m=>m.id===id)!
 m.events=[fixtureEvent(m,{type:'forfeit',teamId:homeWins?m.away:m.home}),fixtureEvent(m,{type:'confirm'})];m.audit=[]
}
function prepareKnockout(db: Database, id: string, started = true) {
 const m=db.matches.find(m=>m.id===id)!
 m.rules.players=1;m.rules.confirmed=true
 m.initialRoster=[m.home,m.away].map(teamId=>{
  const player=db.players.find(p=>p.teamId===teamId&&!p.id.startsWith('demo-')&&p.gender==='男')!
  return {teamId,participants:[player.id],field:[player.id]}
 })
 if(started)m.events.push(fixtureEvent(m,{running:true,status:'进行中'}))
}
async function qualifiedService() {
 const context=await setup();let db=context.service.state().db
 for(const id of ['m1','m2','m3','m4','m5','m6'])confirmedWinner(db,id)
 db=resolveFixtures(db)
 await context.send(context.referee.token,{kind:'import',database:db})
 return context
}

describe('restore receipts and knockout qualification boundaries',()=>{
 it('replays removed events after restore, persists the new receipts, and deduplicates the import itself',async()=>{
  const {service,file,home}=await setup();const backup=service.state().db
  const command:Command={id:'restored-run',kind:'add',matchId:'demo',play:{type:'run',teamId:'g12',playerId:'demo-g12-1',period:1,remaining:720,yards:4}}
  await service.command(home.token,command)
  const restore:Command={id:'restore-boundary',kind:'import',expectedVersion:service.state().db.version,database:backup}
  await service.command(home.token,restore)
  expect(service.state().db.matches.find(m=>m.id==='demo')!.events.some(e=>e.id===command.id)).toBe(false)
  const restarted=await new SharedService(file,'host-secret').init()
  await restarted.command(home.token,command)
  const afterReplay=restarted.state().db
  expect(afterReplay.matches.find(m=>m.id==='demo')!.events.filter(e=>e.id===command.id)).toHaveLength(1)
  await restarted.command(home.token,command);await restarted.command(home.token,restore)
  expect(restarted.state().db).toEqual(afterReplay)
  await expect(restarted.command(home.token,{...command,play:{...command.play,yards:8}})).rejects.toThrow('不同内容')
 })
 it('deduplicates an event already included in a restored backup without its old receipt',async()=>{
  const {service,home,send}=await setup()
  const command:Command={id:'included-run',kind:'add',matchId:'demo',play:{type:'run',teamId:'g12',playerId:'demo-g12-1',period:1,remaining:720,yards:5}}
  await service.command(home.token,command)
  await send(home.token,{kind:'import',database:service.state().db})
  await service.command(home.token,command)
  const match=service.state().db.matches.find(m=>m.id==='demo')!
  expect(match.events.filter(e=>e.id===command.id)).toHaveLength(1)
  expect(match.audit.filter(e=>e.eventId===command.id)).toHaveLength(1)
 })
 it('keeps receipts for unchanged events through a failed restore',async()=>{
  const {service,home,send}=await setup()
  const command:Command={id:'failed-restore-run',kind:'add',matchId:'demo',play:{type:'run',teamId:'g12',playerId:'demo-g12-1',period:1,remaining:720,yards:3}}
  await service.command(home.token,command)
  const before=service.state().db,invalid=structuredClone(before);invalid.schema=2 as 1
  await expect(send(home.token,{kind:'import',database:invalid})).rejects.toThrow()
  await service.command(home.token,command);expect(service.state().db).toEqual(before)
 })
 it.each(['import','reopen'] as const)('blocks changed or unresolved qualification for a started semifinal via %s',async kind=>{
  const {service,referee,send}=await qualifiedService()
  const db=service.state().db;prepareKnockout(db,'s1')
  await send(referee.token,{kind:'import',database:db})
  const before=service.state().db
  if(kind==='import') {
   const changed=structuredClone(before);confirmedWinner(changed,'m1',false)
   await expect(send(referee.token,{kind:'import',database:changed})).rejects.toThrow('已开赛淘汰赛')
  } else {
   const actor=await service.connect('m1','赛果修正')
   await expect(send(actor.token,{kind:'reopen',matchId:'m1',reason:'核对'})).rejects.toThrow('已开赛淘汰赛')
  }
  expect(service.state().db).toEqual(before)
 })
 it('blocks changing a prepared semifinal rather than silently leaving stale teams',async()=>{
  const {service,referee,send}=await qualifiedService();const db=service.state().db
  prepareKnockout(db,'s1',false);await send(referee.token,{kind:'import',database:db})
  const before=service.state().db,changed=structuredClone(before);confirmedWinner(changed,'m1',false)
  await expect(send(referee.token,{kind:'import',database:changed})).rejects.toThrow('已有名单或记录')
  expect(service.state().db).toEqual(before)
 })
 it('blocks changing the winner feeding a started final and accepts unchanged qualification',async()=>{
  const {service,referee,send}=await qualifiedService();let db=service.state().db
  confirmedWinner(db,'s1');confirmedWinner(db,'s2');db=resolveFixtures(db);prepareKnockout(db,'f1')
  await send(referee.token,{kind:'import',database:db})
  const before=service.state().db,changed=structuredClone(before);confirmedWinner(changed,'s1',false)
  await expect(send(referee.token,{kind:'import',database:changed})).rejects.toThrow('已开赛淘汰赛')
  expect(service.state().db).toEqual(before)
  await send(referee.token,{kind:'import',database:before})
  expect(service.state().db.matches.find(m=>m.id==='f1')).toEqual(before.matches.find(m=>m.id==='f1'))
 })
 it('updates an unprepared bracket when qualification changes',async()=>{
  const {service,referee,send}=await qualifiedService();const db=service.state().db
  confirmedWinner(db,'m1',false);await send(referee.token,{kind:'import',database:db})
  expect(service.state().db.matches.find(m=>m.id==='s1')).toMatchObject({home:'rc',away:'yg'})
 })
})
