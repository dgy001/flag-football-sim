import { reactive, toRaw } from 'vue'
import { newId } from './domain/id'
import type { Database, Match, Play, Rules, Roster } from './domain/types'
import type { ClockIntent, CompletePlayInput, Command, Management, TransactionChange } from './domain/collaboration'
import { seed } from './data/seed'
import { load, save, subscribe, validateDatabase } from './repositories'
import { validateMatch, validatePlay } from './domain/validation'
import { resolveFixtures } from './domain/standings'
import { normalizeCompletePlay, applyCompletePlay, applyClockIntent, remaining, snapshot } from './domain/reducer'
import { collaboration, initCollaboration, onSharedState, sharedCommand } from './services/collaboration'
export { collaboration, connectSession, createSession, joinSession, leaveSession, refreshShared, serverNow } from './services/collaboration'
export const store = reactive({ db: seed(), ready: false, busy: false, error: '', savedAt: '', notice: '' })
const plain = (): Database => structuredClone(toRaw(store.db))
let sharedLoaded = false
let sharedGeneration: string | undefined
const retiredGenerations = new Set<string>()
onSharedState((db, generation?: string)=>{
 if(generation !== undefined && retiredGenerations.has(generation)) return
 if(!sharedLoaded || (generation !== undefined && generation !== sharedGeneration) || db.version >= store.db.version) {
  if(generation !== undefined && sharedGeneration !== undefined && generation !== sharedGeneration) retiredGenerations.add(sharedGeneration)
  store.db = db; sharedLoaded = true
  if(generation !== undefined) sharedGeneration = generation
 }
})
export async function init() {
 try {
  if(await initCollaboration()) { store.ready = true; return }
  const db=await load(); if(db) store.db=db; else store.db=await save(plain(),0); store.ready=true
  subscribe(async()=>{ if(collaboration.mode === 'local' && !store.busy){const fresh=await load();if(fresh&&fresh.version>store.db.version) store.db=fresh} })
 } catch(e){store.error=message(e);store.ready=true}
}
export function message(e:unknown){return e instanceof Error?e.message:String(e)}
function validateNewScore(play:Partial<Play>){
 if(play.type==='score'){
  if(!Number.isInteger(play.points)||play.points!<=0)throw new Error('请填写裁判确认的明确分值')
  if(!play.playerId&&!play.note?.trim())throw new Error('球队得分必须填写原因')
 }
}
async function execute(command: Command) {
 if(store.busy) return false
 store.busy=true;store.error='';store.notice=''
 try { const db = await sharedCommand(command); if(db.version >= store.db.version) store.db = db; store.savedAt=new Date().toLocaleTimeString('zh-CN',{hour12:false}); return true }
 catch(e) { store.error=message(e); if(e instanceof Error && e.name === 'VersionConflictError') store.error+='。已载入最新数据，请核对后重新提交。'; return false }
 finally { store.busy=false }
}
/** Translate legacy callback callers to an allowlisted, version-checked management command. */
function managementDiff(before: Database, after: Database): Management[] {
 const changes: Management[] = []
 if(JSON.stringify(before.players)!==JSON.stringify(after.players)) changes.push({ kind:'players', players:after.players })
 if(JSON.stringify(before.teams)!==JSON.stringify(after.teams)) changes.push({ kind:'teams', teams:after.teams })
 if(before.matches.length!==after.matches.length) throw new Error('共享模式不能通过数据库回调增删比赛')
 for(const match of after.matches) {
  const old=before.matches.find(m=>m.id===match.id); if(!old) throw new Error('未知比赛')
  const compare={...match,rules:old.rules,initialRoster:old.initialRoster,events:old.events,audit:old.audit}
  if(JSON.stringify(compare)!==JSON.stringify(old)) throw new Error('此管理变更尚未提供共享命令')
  if(JSON.stringify(match.events)!==JSON.stringify(old.events)||JSON.stringify(match.audit)!==JSON.stringify(old.audit)) {
   if(match.demo&&match.events.length===0&&match.audit.length===0) changes.push({kind:'resetDemo',matchId:match.id})
   else throw new Error('请使用事件新增、修正或撤销命令修改比赛历史')
  }
  if(JSON.stringify(match.rules)!==JSON.stringify(old.rules)||JSON.stringify(match.initialRoster)!==JSON.stringify(old.initialRoster)) changes.push({kind:'prepare',matchId:match.id,rules:match.rules,initialRoster:match.initialRoster})
 }
 if(before.operator!==after.operator) throw new Error('共享操作者属于设备会话，请退出后重新加入')
 return changes
}
export async function commit(change:(db:Database)=>void) {
 if(collaboration.mode === 'lan') {
  try { const before=plain(), after=structuredClone(before); change(after); const changes=managementDiff(before,JSON.parse(JSON.stringify(after))); if(!changes.length)return true;return execute({id:newId(),kind:'manage',expectedVersion:before.version,changes}) }
  catch(e){store.error=message(e);return false}
 }
 if(store.busy) return false
 store.busy=true;store.error='';store.notice=''
 try { let db=plain();const version=db.version;change(db);db=JSON.parse(JSON.stringify(db)) as Database;db=resolveFixtures(db);const groupsChanged=(['A','B'] as const).some(group=>db.matches.some(m=>m.group===group&&JSON.stringify(m.events)!==JSON.stringify(store.db.matches.find(old=>old.id===m.id)?.events)));if(groupsChanged&&db.matches.some(m=>['半决赛','决赛'].includes(m.stage)&&m.events.some(e=>!e.voided))){const probe=structuredClone(db);for(const m of probe.matches.filter(m=>['半决赛','决赛'].includes(m.stage))){m.events=[];m.initialRoster=[]}const expected=resolveFixtures(probe);for(const m of db.matches.filter(m=>m.stage==='半决赛'&&m.events.some(e=>!e.voided))){const fixture=expected.matches.find(x=>x.id===m.id)!;if(snapshot(m).startedAt&&(fixture.home!==m.home||fixture.away!==m.away))throw new Error('此修改会改变已开赛的淘汰赛晋级队伍，请先由赛事组处理后续比赛。')}}store.db=await save(db,version);store.savedAt=new Date().toLocaleTimeString('zh-CN',{hour12:false});return true }
 catch(e){store.error=message(e);if(e instanceof Error&&e.name==='VersionConflictError'){const fresh=await load();if(fresh)store.db=fresh;store.error+='。已载入最新数据，请核对后重新提交。'}return false}finally{store.busy=false}
}
export function getMatch(db:Database,id:string):Match {const m=db.matches.find(x=>x.id===id);if(!m)throw new Error('找不到这场比赛');return m}
export async function addPlay(id:string,payload:Omit<Play,'id'|'matchId'|'createdAt'|'updatedAt'|'operator'> & {id?:string}){
 try{validateNewScore(payload)}catch(e){store.error=message(e);return false}
 const eventId=payload.id??newId()
 if(collaboration.mode === 'lan') return execute({id:eventId,kind:'add',matchId:id,play:payload,expectedVersion:store.db.version})
 return commit(db=>{const m=getMatch(db,id);if(m.events.some(e=>e.id===eventId))return;const at=new Date().toISOString();const event:Play={...JSON.parse(JSON.stringify(payload)),id:eventId,matchId:id,createdAt:at,updatedAt:at,operator:db.operator};if(!['clock','period'].includes(event.type)){const state=snapshot(m);event.period=state.period;event.remaining=remaining(state,Date.parse(at))}validatePlay(m,event,db.players);m.events.push(event);validateMatch(m,db.players);m.audit.push({id:newId(),eventId: event.id,before:null,after:structuredClone(event),at,operator:db.operator,reason:'新增事件'})})
}
export async function reopen(id:string,reason:string){
 if(collaboration.mode === 'lan') return execute({id:newId(),kind:'reopen',matchId:id,expectedVersion:store.db.version,reason})
 return commit(db=>{if(!reason.trim())throw new Error('请填写修正原因');const m=getMatch(db,id);const finalState=snapshot(m);for(const e of m.events){if(!e.voided&&['finish','confirm','forfeit'].includes(e.type)){const before=structuredClone(e);e.voided=true;e.updatedAt=new Date().toISOString();m.audit.push({id:newId(),eventId:e.id,before,after:structuredClone(e),at:e.updatedAt,operator:db.operator,reason:'开启修正模式：'+reason})}}const at=new Date().toISOString();const pause:Play={id:newId(),matchId:id,type:'clock',period:finalState.period,remaining:finalState.remaining,teamId:m.home,running:false,status:'暂停',createdAt:at,updatedAt:at,operator:db.operator,note:'修正模式：'+reason};m.events.push(pause);m.audit.push({id:newId(),eventId:pause.id,before:null,after:structuredClone(pause),at,operator:db.operator,reason:'修正时暂停计时'});validateMatch(m,db.players)})
}
export async function revise(id:string,eventId:string,patch:Partial<Play>,reason:string){
 if(collaboration.mode === 'lan') return execute({id:newId(),kind:'revise',matchId:id,eventId,expectedVersion:store.db.version,patch,reason})
 return commit(db=>{if(!reason.trim())throw new Error('请填写修正原因');const m=getMatch(db,id);const i=m.events.findIndex(e=>e.id===eventId);if(i<0)throw new Error('事件不存在');const before=structuredClone(m.events[i]!);const at=new Date().toISOString();const clean={...before};if(patch.type&&['pass','run','flag','interception','score','substitution','possession','correction'].includes(patch.type))for(const key of ['playerId','targetId','defenderId','yards','result','touchdown','defensiveTouchdown','points','scoreKind','turnover','endDrive','roster'] as const)delete clean[key];const after={...clean,...JSON.parse(JSON.stringify(patch)),id:before.id,matchId:id,createdAt:before.createdAt,updatedAt:at,operator:db.operator};normalizeCompletePlay(after);m.events[i]=after;validateMatch(m,db.players);m.audit.push({id:newId(),eventId,before,after:structuredClone(after),at,operator:db.operator,reason})})
}
export async function clockAction(matchId:string,intent:ClockIntent){
 const id=newId()
 if(collaboration.mode==='lan')return execute({id,kind:'clock',matchId,...intent,...(['stop','expire'].includes(intent.action)?{}:{expectedVersion:store.db.version})})
 return commit(db=>{
  const m=getMatch(db,matchId)
  const next=applyClockIntent(m,intent,{id,at:new Date().toISOString(),operator:db.operator})
  validateMatch(next,db.players);Object.assign(m,next)
 })
}
export async function transact(matchId:string,changes:TransactionChange[],reason:string){
 try{for(const change of changes)if(change.kind==='add')validateNewScore(change.play)}catch(e){store.error=message(e);return false}
 if(collaboration.mode==='lan')return execute({id:newId(),kind:'transaction',matchId,expectedVersion:store.db.version,changes,reason})
 return commit(db=>{
  if(!reason.trim()||!changes.length)throw new Error('请填写原因并选择要处理的记录')
  const m=getMatch(db,matchId);if(['待确认','已确认'].includes(snapshot(m).status))throw new Error('比赛已结束，请先开启修正模式')
  const at=new Date().toISOString()
  const touched=new Set<string>()
  for(const change of changes){
   if(change.kind==='revise'){
    if(touched.has(change.eventId))throw new Error('同一事务不能重复修改事件');touched.add(change.eventId)
    const index=m.events.findIndex(e=>e.id===change.eventId);if(index<0)throw new Error('找不到关联记录')
    const before=structuredClone(m.events[index]!);const after={...before,...JSON.parse(JSON.stringify(change.patch)),id:before.id,matchId,createdAt:before.createdAt,updatedAt:at,operator:before.operator,sessionId:before.sessionId,role:before.role,actorTeamId:before.actorTeamId,recordingMode:before.recordingMode}
    normalizeCompletePlay(after);m.events[index]=after;m.audit.push({id:newId(),eventId:after.id,before,after:structuredClone(after),at,operator:db.operator,reason})
   }else{
    const state=snapshot(m)
    const event:Play={...JSON.parse(JSON.stringify(change.play)),id:change.play.id??newId(),matchId,period:state.period,remaining:remaining(state),createdAt:at,updatedAt:at,operator:db.operator}
    m.events.push(event);m.audit.push({id:newId(),eventId:event.id,before:null,after:structuredClone(event),at,operator:db.operator,reason})
   }
  }
  try{validateMatch(m,db.players)}catch(e){throw new Error('关联记录无法一起生效，请检查后续记录：'+message(e))}
 })
}
export async function prepareMatch(matchId:string,rules:Rules,initialRoster:Roster[]) {
 const cleanRules:Rules=JSON.parse(JSON.stringify(rules))
 if(cleanRules.confirmations)for(const key of Object.keys(cleanRules.confirmations) as (keyof NonNullable<Rules['confirmations']>)[]){const value=cleanRules.confirmations[key];if(value===''||value===null)delete cleanRules.confirmations[key]}
 rules=cleanRules
 if(collaboration.mode==='lan') return execute({id:newId(),kind:'manage',expectedVersion:store.db.version,changes:[{kind:'prepare',matchId,rules,initialRoster}]});return commit(db=>{const m=getMatch(db,matchId);if(snapshot(m).startedAt)throw new Error('已开赛不能重设名单');m.rules=JSON.parse(JSON.stringify(rules));m.initialRoster=JSON.parse(JSON.stringify(initialRoster))}) }
export async function restore(input:unknown){if(collaboration.mode === 'lan') {try{return execute({id:newId(),kind:'import',expectedVersion:store.db.version,database:validateDatabase(input)})}catch(e){store.error=message(e);return false}}return commit(db=>{const incoming=validateDatabase(input);Object.assign(db,incoming,{version:db.version})})}
export const teamName=(id:string)=>store.db.teams.find(t=>t.id===id)?.name??'待定'
export const playerName=(id?:string)=>{const p=store.db.players.find(p=>p.id===id);return p?`#${p.number} ${p.name}`:'未指定'}
export const isDemoPlayer=(id:string)=>id.startsWith('demo-')

// Retain transport identity after an uncertain network result.
const completeAttempts = new Map<string, Extract<Command, {kind: 'completePlay'}>>()
const completeAttemptLimit = 256
export async function submitCompletePlay(matchId: string, input: CompletePlayInput): Promise<boolean> {
 if (store.busy) return false
 try {
  input.id ??= newId(); input.roundId ??= newId(); input.scoreId ??= newId()
  const play: CompletePlayInput = JSON.parse(JSON.stringify(input))
  const signature = JSON.stringify({matchId, play: Object.fromEntries(Object.entries(play).sort(([a], [b]) => a.localeCompare(b)))})
  const attemptKey = JSON.stringify([matchId, input.id, signature])
  const command: Extract<Command, {kind: 'completePlay'}> = completeAttempts.get(attemptKey) ?? {id: newId(), kind: 'completePlay', matchId, play, expectedVersion: store.db.version}
  // Refresh recency without tying identity to a Vue draft object's lifetime.
  completeAttempts.delete(attemptKey); completeAttempts.set(attemptKey, command)
  if (completeAttempts.size > completeAttemptLimit) completeAttempts.delete(completeAttempts.keys().next().value!)
  if (collaboration.mode === 'lan') return execute(command)
  return commit(db => {
   const match = getMatch(db, matchId)
   const next = applyCompletePlay(match, play, {id: command.id, at: new Date().toISOString(), operator: db.operator})
   validateMatch(next, db.players); Object.assign(match, next)
  })
 } catch (error) { store.error = message(error); return false }
}
export async function reviseCompletePlay(matchId: string, eventId: string, patch: Partial<Play>, reason: string): Promise<boolean> {
 const event = getMatch(store.db, matchId).events.find(e => e.id === eventId)
 if (!event || event.recordingMode !== 'complete') { store.error = '找不到完整进攻记录'; return false }
 const allowed = new Set(['type','teamId','playerId','targetId','defenderId','returnFlaggerId','result','yards','ending','touchdown','defensiveTouchdown','note','period','remaining','backfillReason','voided'])
 if (Object.keys(patch).some(key => !allowed.has(key))) { store.error = '请通过关联事务处理回合和得分编号'; return false }
 const normalized = {...patch}
 const ending = patch.ending ?? event.ending
 const result = patch.result ?? event.result
 normalized.touchdown = ending === 'touchdown' && result !== 'intercepted'
 if (result === 'intercepted' && patch.ending !== undefined) normalized.defensiveTouchdown = ending === 'touchdown'
 return transact(matchId, [{kind: 'revise', eventId, patch: normalized}], reason)
}
