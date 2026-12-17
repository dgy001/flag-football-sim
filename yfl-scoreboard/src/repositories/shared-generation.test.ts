import { expect, it, vi } from 'vitest'
import type { Database } from '../domain/types'
import { seed } from '../data/seed'
const shared = vi.hoisted(() => ({accept: undefined as undefined | ((db: Database, generation?: string) => void)}))
vi.mock('../services/collaboration', () => ({
 collaboration: {mode:'local'}, initCollaboration:vi.fn(),
 onSharedState:(callback: (db: Database, generation?: string)=>void)=>{shared.accept=callback},
 sharedCommand:vi.fn(), connectSession:vi.fn(), createSession:vi.fn(), joinSession:vi.fn(), leaveSession:vi.fn(), refreshShared:vi.fn(), serverNow:vi.fn(),
}))
import { store } from '../store'
it('accepts lower versions across host generations but rejects stale same-generation responses',()=>{
 const send=(version:number,generation?:string)=>{const db=seed();db.version=version;shared.accept!(db,generation)}
 send(200,'host-before');expect(store.db.version).toBe(200)
 send(199,'host-before');expect(store.db.version).toBe(200)
 send(150,'host-after');expect(store.db.version).toBe(150)
 send(149,'host-after');expect(store.db.version).toBe(150)
 send(151,'host-after');expect(store.db.version).toBe(151)
 send(140);expect(store.db.version).toBe(151)
})
