import 'fake-indexeddb/auto'
import { reactive } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seed } from '../data/seed'
import { load, save, subscribe, validateDatabase, VersionConflictError } from './index'

beforeEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('yfl-scoreboard')
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('数据库连接未关闭'))
  })
})

describe('database validation', () => {
  it('validates seed and returns an isolated copy', () => {
    const original = seed(), validated = validateDatabase(original)
    expect(validated).toEqual(original)
    validated.teams[0]!.name = 'changed'
    expect(original.teams[0]!.name).not.toBe('changed')
  })
  it.each([null, {}, { ...seed(), schema: 2 }, { ...seed(), version: -1 }, { ...seed(), teams: [null] }, { ...seed(), matches: 'bad' }])('rejects malformed structures %#', value => {
    expect(() => validateDatabase(value)).toThrow()
  })
  it('rejects duplicate IDs, missing team references and malformed event/audit fields', () => {
    let db = seed(); db.teams.push(db.teams[0]!); expect(() => validateDatabase(db)).toThrow('重复')
    db = seed(); db.players[0]!.teamId = 'missing'; expect(() => validateDatabase(db)).toThrow('未知球队')
    db = seed(); db.matches[0]!.events.push({ type: 'unknown' } as never); expect(() => validateDatabase(db)).toThrow()
    db = seed(); db.matches[0]!.audit.push({} as never); expect(() => validateDatabase(db)).toThrow()
  })
  it.each(['event', 'before', 'after'] as const)('rejects malformed totalOnly in %s', target => {
    const db=seed(), match=db.matches.find(m=>m.id==='demo')!, at=new Date().toISOString()
    const event={id:'total',matchId:match.id,type:'correction' as const,teamId:match.home,period:1,remaining:720,points:1,totalOnly:true,createdAt:at,updatedAt:at,operator:'test'}
    match.events.push(event);match.audit.push({id:'audit',eventId:event.id,before:{...event},after:{...event},at,operator:'test',reason:'test'})
    expect(()=>validateDatabase(db)).not.toThrow()
    const row=target==='event'?match.events[0]!:match.audit[0]![target]!
    for(const invalid of ['false',1,null]){row.totalOnly=invalid as never;expect(()=>validateDatabase(db)).toThrow('totalOnly 必须为布尔值')}
    row.totalOnly=false;expect(()=>validateDatabase(db)).not.toThrow()
  })
  it('rejects non-finite values and historical confirmation without finish', () => {
    const db = seed(); db.matches[0]!.rules.quarterSeconds = Infinity
    expect(() => validateDatabase(db)).toThrow('有限数字')
    const fresh = seed(), match = fresh.matches[0]!, now = new Date().toISOString()
    match.events.push({ id: 'invalid', matchId: match.id, type: 'confirm', period: 1, remaining: 720, teamId: match.home, createdAt: now, updatedAt: now, operator: 'test' })
    expect(() => validateDatabase(fresh)).toThrow('先结束')
  })
})

describe('IndexedDB repository', () => {
  it('persists a Vue reactive database without cloning proxies', async () => {
    const db = reactive(seed())
    const saved = await save(db, 0)
    expect(saved.version).toBe(1)
    expect(db.version).toBe(0)
    expect(await load()).toEqual(saved)
  })
  it('loads null initially, atomically saves and reloads clones', async () => {
    expect(await load()).toBeNull()
    const db = seed(), saved = await save(db, 0)
    expect(saved.version).toBe(1); expect(db.version).toBe(0)
    saved.operator = 'changed only locally'
    expect((await load())!.operator).toBe(db.operator)
    const next = await save((await load())!, 1)
    expect(next.version).toBe(2)
  })
  it('allows exactly one winner from concurrent writers with the same expected version', async () => {
    const first = seed(), second = seed(); first.operator = 'first'; second.operator = 'second'
    const results = await Promise.allSettled([save(first, 0), save(second, 0)])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const failed = results.find(r => r.status === 'rejected') as PromiseRejectedResult
    expect(failed.reason).toBeInstanceOf(VersionConflictError)
    expect(failed.reason).toMatchObject({ expectedVersion: 0, actualVersion: 1 })
    expect((await load())!.version).toBe(1)
  })
  it('rejects stale writes and invalid data without changing persisted data', async () => {
    const saved = await save(seed(), 0)
    await expect(save(saved, 0)).rejects.toBeInstanceOf(VersionConflictError)
    const invalid = seed(); invalid.schema = 2 as 1
    await expect(save(invalid, 1)).rejects.toThrow()
    expect(await load()).toEqual(saved)
  })
  it('notifies local subscribers only on successful saves and supports unsubscribe', async () => {
    const callback = vi.fn(), unsubscribe = subscribe(callback)
    await save(seed(), 0); expect(callback).toHaveBeenCalledTimes(1)
    await expect(save(seed(), 0)).rejects.toThrow(); expect(callback).toHaveBeenCalledTimes(1)
    unsubscribe(); await save(seed(), 1); expect(callback).toHaveBeenCalledTimes(1)
  })
  it('receives BroadcastChannel updates from other tabs', async () => {
    if (typeof BroadcastChannel === 'undefined') return
    let done!: () => void
    const received = new Promise<void>(resolve => { done = resolve })
    const unsubscribe = subscribe(done), other = new BroadcastChannel('yfl-scoreboard:changes')
    try {
      other.postMessage({ version: 7 })
      await received
    } finally { unsubscribe(); other.close() }
  })
})
