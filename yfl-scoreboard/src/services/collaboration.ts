import { reactive } from 'vue'
import type { Database } from '../domain/types'
import type { Command, Session, SharedState } from '../domain/collaboration'
export const collaboration = reactive({ mode: 'local' as 'local' | 'lan', status: 'local' as 'local' | 'connecting' | 'connected' | 'saving' | 'saved' | 'disconnected', session: null as Session | null, serverOffset: 0, error: '', joinCodes: null as null | { referee: string; home: string; away: string } })
let token = typeof sessionStorage === 'undefined' ? '' : sessionStorage.getItem('yfl-session') ?? ''
let source: EventSource | undefined
let accept: (db: Database, generation?: string) => void = () => {}
export function onSharedState(callback: (db: Database, generation?: string) => void) { accept = callback }
function clearSession() {
 token = ''; sessionStorage.removeItem('yfl-session')
 collaboration.session = null; collaboration.joinCodes = null
 source?.close(); source = undefined
}
async function request(path: string, body?: unknown) {
 const start = Date.now()
 const response = await fetch('/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
 const data = await response.json()
 if (!response.ok) { if (response.status === 401) clearSession(); const error = new Error(data.error ?? '共享服务请求失败'); error.name = response.status === 409 ? 'VersionConflictError' : 'Error'; throw error }
 if (data.serverNow) collaboration.serverOffset = data.serverNow - (start + Date.now()) / 2
 return data
}
function apply(data: SharedState, authoritativeSession = true) {
 const expired = authoritativeSession && !data.session && !!(token || collaboration.session)
 if (expired) clearSession()
 else if (authoritativeSession || data.session) collaboration.session = data.session ?? null
 accept(data.db, data.serverGeneration)
 return expired
}
function listen() {
 source?.close()
 source = new EventSource('/api/events?token=' + encodeURIComponent(token))
 source.onopen = () => { void refreshShared().catch(() => {}) }
 source.onmessage = () => { void refreshShared().catch(() => {}) }
 source.onerror = () => { collaboration.status = 'disconnected'; collaboration.error = '与主机断线，草稿已保留；连接恢复后请核对再提交' }
}
export async function refreshShared() {
 try { const data = await request('state'); const expired = apply(data); collaboration.status = expired ? 'disconnected' : 'connected'; collaboration.error = expired ? '共享会话已失效，请重新加入比赛' : ''; return data.db as Database }
 catch(e) { collaboration.status = 'disconnected'; collaboration.error = e instanceof Error ? e.message : String(e); throw e }
}
export async function initCollaboration() {
 // The server marker distinguishes a LAN endpoint from standalone IndexedDB development.
 let response: Response
 try { response = await fetch('/api/health') } catch { if(sessionStorage.getItem('yfl-lan')) { collaboration.mode = 'lan'; collaboration.status = 'disconnected'; throw new Error('共享主机不可达；保留共享模式，不会切换到本地数据库') } return false }
 if (!response.ok) { if(sessionStorage.getItem('yfl-lan')) { collaboration.mode = 'lan'; collaboration.status = 'disconnected'; throw new Error('共享主机不可达') } return false }
 let data: { service?: string }
 try { data = await response.json() } catch { if(sessionStorage.getItem('yfl-lan')) { collaboration.mode='lan'; collaboration.status='disconnected'; throw new Error('共享 API 返回无效响应') } return false }
 if (data.service !== 'yfl-scoreboard') { if(sessionStorage.getItem('yfl-lan')) { collaboration.mode='lan'; collaboration.status='disconnected'; throw new Error('当前地址不是共享主机') } return false }
 collaboration.mode = 'lan'; collaboration.status = 'connecting'; sessionStorage.setItem('yfl-lan', '1')
 await refreshShared(); if (!collaboration.error) listen(); return true
}
async function establish(path: string, body: unknown) {
 collaboration.mode = 'lan'; collaboration.status = 'connecting'; sessionStorage.setItem('yfl-lan', '1')
 try { const data = await request(path, body); token = data.token; sessionStorage.setItem('yfl-session', token); collaboration.session = data.session; collaboration.joinCodes = data.joinCodes ?? null; apply(data); listen(); collaboration.status = 'connected'; return data.session as Session }
 catch(e) { collaboration.error = e instanceof Error ? e.message : String(e); collaboration.status = 'disconnected'; throw e }
}
export const connectSession = (matchId: string, operator: string) => establish('sessions/connect', { matchId, operator })
export const createSession = (matchId: string, operator: string, hostKey: string) => establish('sessions/create', { matchId, operator, hostKey })
export const joinSession = (code: string, operator: string) => establish('sessions/join', { code, operator })
export async function leaveSession() { if(token) await request('sessions/leave', {}); clearSession(); listen() }
export async function sharedCommand(command: Command) {
 if (!collaboration.session) throw new Error('请先连接本场比赛')
 collaboration.status = 'saving'; collaboration.error = ''
 try { const data = await request('commands', command); const expired = apply(data, false); collaboration.status = expired ? 'disconnected' : 'saved'; collaboration.error = expired ? '共享会话已失效，请重新加入比赛' : ''; return data.db as Database }
 catch(e) {
  const stopping=command.kind==='clock'&&['stop','adjust'].includes(command.action)
  const transportFailure=e instanceof TypeError
  collaboration.error = stopping&&transportFailure?'停表未同步，联系现场计时员。请核对主机状态后重试。':e instanceof Error?e.message:String(e)
  collaboration.status = transportFailure || !collaboration.session ? 'disconnected' : 'connected'
  if(e instanceof Error&&e.name==='VersionConflictError')await refreshShared().catch(()=>{})
  if(stopping&&transportFailure)throw new Error(collaboration.error)
  throw e
 }
}
export const serverNow = () => Date.now() + collaboration.serverOffset
