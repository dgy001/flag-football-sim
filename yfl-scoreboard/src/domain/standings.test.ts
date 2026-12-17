import { describe, expect, it } from 'vitest'
import { seed } from '../data/seed'
import { deriveFixtures, resolveFixtures } from './standings'
import type { Database, Play } from './types'

function result(db: Database, id: string, homeWins = true) {
 const m=db.matches.find(m=>m.id===id)!,at='2026-11-01T12:00:00.000Z'
 m.events=(['forfeit','confirm'] as const).map((type,index): Play=>({id:`${id}-${index}`,matchId:id,type,teamId:type==='forfeit'&&!homeWins?m.home:m.away,period:1,remaining:720,createdAt:at,updatedAt:at,operator:'test'}))
}
function qualified() {
 const db=seed()
 for(const id of ['m1','m2','m3','m4','m5','m6'])result(db,id)
 return resolveFixtures(db)
}
describe('independent knockout qualification',()=>{
 it('derives new semifinal teams despite a saved roster and history without mutating either',()=>{
  const db=qualified(),m=db.matches.find(m=>m.id==='s1')!
  m.initialRoster=[{teamId:m.home,participants:[],field:[]}];result(db,'s1')
  result(db,'m1',false)
  const before=structuredClone(db)
  expect(deriveFixtures(db).s1).toEqual({home:'rc',away:'yg'})
  expect(resolveFixtures(db).matches.find(m=>m.id==='s1')).toEqual(m)
  expect(db).toEqual(before)
 })
 it('clears derived qualifications for incomplete groups while keeping saved histories attached',()=>{
  const db=qualified();result(db,'s1');db.matches.find(m=>m.id==='m1')!.events.pop()
  expect(deriveFixtures(db)).toEqual({s1:{home:'',away:''},s2:{home:'',away:''},f1:{home:'',away:''}})
  expect(resolveFixtures(db).matches.find(m=>m.id==='s1')!.home).toBe('g12')
 })
 it('derives a new final winner despite final history and rejects semifinal results for obsolete pairings',()=>{
  const db=qualified();result(db,'s1');result(db,'s2')
  const resolved=resolveFixtures(db);result(resolved,'f1')
  result(resolved,'s1',false)
  expect(deriveFixtures(resolved).f1).toEqual({home:'yg',away:'g11'})
  expect(resolveFixtures(resolved).matches.find(m=>m.id==='f1')!.home).toBe('g12')
  result(resolved,'m1',false)
  expect(deriveFixtures(resolved).f1).toEqual({home:'',away:''})
 })
})
