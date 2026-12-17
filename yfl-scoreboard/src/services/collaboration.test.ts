// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { seed } from '../data/seed'
beforeEach(()=>{vi.resetModules();sessionStorage.clear()})
afterEach(()=>{vi.unstubAllGlobals()})
it('keeps known LAN mode when the host is unreachable, including after reload',async()=>{
 sessionStorage.setItem('yfl-lan','1');vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('network')))
 const {initCollaboration,collaboration}=await import('./collaboration')
 await expect(initCollaboration()).rejects.toThrow('不会切换');expect(collaboration.mode).toBe('lan');expect(collaboration.status).toBe('disconnected')
})
it('accepts standalone development when no shared API exists',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false}))
 const {initCollaboration,collaboration}=await import('./collaboration');expect(await initCollaboration()).toBe(false);expect(collaboration.mode).toBe('local')
})
it('connects with only match and operator, persists the session and sends authenticated commands',async()=>{
 const close=vi.fn();const sources: string[]=[]
 vi.stubGlobal('EventSource',class {constructor(url:string){sources.push(url)}close=close})
 const db=seed();const session={id:'shared-session',matchId:'demo',operator:'设备',role:'referee',teamId:''}
 const fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({db,session,token:'shared-token',serverNow:Date.now()})});vi.stubGlobal('fetch',fetch)
 const module=await import('./collaboration');const accept=vi.fn();module.onSharedState(accept)
 expect(await module.connectSession('demo','设备')).toEqual(session)
 expect(fetch).toHaveBeenNthCalledWith(1,'/api/sessions/connect',expect.objectContaining({method:'POST',body:JSON.stringify({matchId:'demo',operator:'设备'})}))
 expect(sessionStorage.getItem('yfl-session')).toBe('shared-token');expect(sessionStorage.getItem('yfl-lan')).toBe('1')
 expect(module.collaboration).toMatchObject({mode:'lan',status:'connected',session,joinCodes:null});expect(accept).toHaveBeenCalledWith(db, undefined);expect(sources).toEqual(['/api/events?token=shared-token'])
 await module.sharedCommand({id:'manage',kind:'manage',expectedVersion:0,changes:[{kind:'teams',teams:db.teams}]})
 expect(fetch).toHaveBeenLastCalledWith('/api/commands',expect.objectContaining({headers:expect.objectContaining({Authorization:'Bearer shared-token'})}))
})
it('reports an unsynced stop explicitly without pretending the shared clock stopped',async()=>{
 vi.stubGlobal('EventSource',class {close(){}})
 const db=seed();const session={id:'clock-session',matchId:'demo',operator:'计时',role:'referee',teamId:''}
 const fetch=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({db,session,token:'clock-token'})}).mockRejectedValue(new TypeError('network'))
 vi.stubGlobal('fetch',fetch)
 const module=await import('./collaboration');await module.connectSession('demo','计时')
 await expect(module.sharedCommand({id:'stop',kind:'clock',matchId:'demo',action:'stop'})).rejects.toThrow('停表未同步')
 expect(module.collaboration.status).toBe('disconnected')
 expect(module.collaboration.error).toContain('联系现场计时员')
})
it('reconnect fetches the latest state without replaying a command',async()=>{
 const sources: Array<{onopen?:()=>void;onmessage?:()=>void;onerror?:()=>void}> = []
 vi.stubGlobal('EventSource',class { constructor(){sources.push(this)}close(){}onopen?:()=>void;onmessage?:()=>void;onerror?:()=>void })
 const db=seed();db.version=3
 const fetch=vi.fn().mockImplementation(async(url:string)=>({ok:true,json:async()=>url.endsWith('health')?{service:'yfl-scoreboard'}:{db,serverNow:Date.now()}}));vi.stubGlobal('fetch',fetch)
 const module=await import('./collaboration');const accept=vi.fn();module.onSharedState(accept);await module.initCollaboration();const source=sources[0];source!.onerror!();expect(module.collaboration.status).toBe('disconnected');source!.onopen!();await vi.waitFor(()=>expect(accept).toHaveBeenCalledTimes(2));expect(module.collaboration.status).toBe('connected')
 expect(accept).toHaveBeenCalledTimes(2);expect(fetch.mock.calls.every(([url])=>!String(url).includes('commands'))).toBe(true)
})

it('clears expired credentials and allows joining again without stale authorization', async () => {
 const close = vi.fn(); vi.stubGlobal('EventSource', class { close = close })
 const db = seed(), session = { id: 'old', matchId: 'demo', operator: 'old', role: 'referee', teamId: '' }, next = { id: 'new', matchId: 'demo', operator: 'new', role: 'referee', teamId: '' }
 const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ db, session, token: 'old-token', joinCodes: { referee: 'r', home: 'h', away: 'a' } }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ db }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ db, session: next, token: 'new-token' }) })
 vi.stubGlobal('fetch', fetch)
 const module = await import('./collaboration'); await module.createSession('demo', 'old', 'host'); await module.refreshShared()
 expect(module.collaboration).toMatchObject({ session: null, joinCodes: null, status: 'disconnected' })
 expect(module.collaboration.error).toContain('重新加入'); expect(sessionStorage.getItem('yfl-session')).toBeNull(); expect(sessionStorage.getItem('yfl-lan')).toBe('1'); expect(close).toHaveBeenCalled()
 await expect(module.sharedCommand({ id: 'stop', kind: 'clock', matchId: 'demo', action: 'stop' })).rejects.toThrow('请先连接')
 expect(await module.joinSession('new-code', 'new')).toEqual(next)
 expect(fetch.mock.calls[2]![1].headers).not.toHaveProperty('Authorization')
 expect(module.collaboration).toMatchObject({ session: next, status: 'connected' })
})
it('clears an invalid persisted token at initialization without opening an event stream', async () => {
 sessionStorage.setItem('yfl-session', 'invalid'); const EventSource = vi.fn(); vi.stubGlobal('EventSource', EventSource)
 const db = seed(); vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ service: 'yfl-scoreboard' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ db }) }))
 const module = await import('./collaboration'); expect(await module.initCollaboration()).toBe(true)
 expect(module.collaboration).toMatchObject({ mode: 'lan', session: null, status: 'disconnected' }); expect(sessionStorage.getItem('yfl-session')).toBeNull(); expect(EventSource).not.toHaveBeenCalled()
})
it('clears unauthorized sessions but preserves credentials during network failures', async () => {
 vi.stubGlobal('EventSource', class { close() {} })
 const db = seed(), session = { id: 'old', matchId: 'demo', operator: 'old', role: 'referee', teamId: '' }
 vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ db, session, token: 'token' }) }).mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: '会话失效' }) }))
 const module = await import('./collaboration'); await module.connectSession('demo', 'old')
 const command = { id: 'stop', kind: 'clock', matchId: 'demo', action: 'stop' } as const
 await expect(module.sharedCommand(command)).rejects.toThrow('停表未同步'); expect(module.collaboration.session).toEqual(session); expect(sessionStorage.getItem('yfl-session')).toBe('token')
 await expect(module.sharedCommand(command)).rejects.toThrow('会话失效'); expect(module.collaboration.session).toBeNull(); expect(module.collaboration.status).toBe('disconnected'); expect(sessionStorage.getItem('yfl-session')).toBeNull()
})

it('preserves the session when a successful command omits the optional session field', async () => {
 vi.stubGlobal('EventSource', class { close() {} })
 const db = seed(), session = { id: 'old', matchId: 'demo', operator: 'old', role: 'referee', teamId: '' }
 vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ db, session, token: 'token' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ db }) }))
 const module = await import('./collaboration'); await module.connectSession('demo', 'old')
 await module.sharedCommand({ id: 'stop', kind: 'clock', matchId: 'demo', action: 'stop' })
 expect(module.collaboration).toMatchObject({ status: 'saved', session })
 expect(sessionStorage.getItem('yfl-session')).toBe('token')
})
