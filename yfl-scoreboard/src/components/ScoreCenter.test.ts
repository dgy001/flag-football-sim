// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import ScoreCenter from './ScoreCenter.vue'
import { seed } from '../data/seed'
import { snapshot } from '../domain/reducer'
import type { Play } from '../domain/types'
function fixture(){const match=seed().matches.at(-1)!;return match}
it('换节已选新节但未启动时显示节间休息，不改变底层状态',()=>{
 const match=fixture();match.rules.quarterSeconds=900;match.events.push({id:'next',type:'period',nextPeriod:2,period:1,remaining:0,teamId:match.home,createdAt:new Date().toISOString(),status:'阶段结束'} as Play)
 const state=snapshot(match);const w=mount(ScoreCenter,{props:{match,state,homeName:'甲',awayName:'乙',clock:'15:00',seconds:900}})
 expect(w.get('.status').text()).toBe('节间休息 · 本节待开始');expect(state.status).toBe('阶段结束');expect(w.text()).toContain('15:00');w.unmount()
})
it('仅补总分时男女明细显示未提供，裁定差额保留，总分不变',()=>{
 const match=fixture();match.events.push({id:'total',type:'correction',totalOnly:true,points:24,teamId:match.home,period:1,remaining:0,createdAt:new Date().toISOString()} as Play)
 const state=snapshot(match),w=mount(ScoreCenter,{props:{match,state,homeName:'甲',awayName:'乙',clock:'00:00',seconds:0}})
 expect(w.findAll('.gender-scores p').slice(0,2).map(p=>p.text())).toEqual(['男队未提供 : 0','女队未提供 : 0']);expect(w.get('.official-scoreline').text()).toContain('24');expect(w.get('.gender-scores').text()).toContain('24 : 0');w.unmount()
})
