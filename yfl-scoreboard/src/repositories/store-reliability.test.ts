import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { seed } from '../data/seed'
import { addPlay, clockAction, commit, getMatch, init, store } from '../store'
import { remaining, snapshot } from '../domain/reducer'
afterEach(()=>vi.useRealTimers())
it('stamps local single records at save-time clock rather than stale payload clock',async()=>{
 await init();await commit(db=>Object.assign(db,seed(),{version:db.version}))
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-11-10T00:00:00Z'))
 expect(await clockAction('demo',{action:'start'})).toBe(true)
 vi.setSystemTime(new Date('2026-11-10T00:00:10Z'))
 expect(await addPlay('demo',{type:'run',teamId:'g12',period:1,remaining:720,playerId:'demo-g12-0',yards:2})).toBe(true)
 expect(getMatch(store.db,'demo').events.at(-1)).toMatchObject({remaining:710})
 vi.setSystemTime(new Date('2026-11-10T00:00:20Z'))
 expect(remaining(snapshot(getMatch(store.db,'demo')))).toBe(700)
})
