// @vitest-environment jsdom
import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createRouter, createMemoryHistory } from 'vue-router'
import MatchView from './MatchView.vue'
import { store } from '../store'
import { seed } from '../data/seed'
import { exportMatch, printMatch } from '../services/export'
vi.mock('../services/export',()=>({exportMatch:vi.fn(),printMatch:vi.fn()}))
it('用户可从详情页选择 Excel、CSV 和打印；失败后显示错误',async()=>{
 store.db=seed();const router=createRouter({history:createMemoryHistory(),routes:[{path:'/matches/:id',component:MatchView}]});await router.push('/matches/demo');await router.isReady();const w=mount(MatchView,{global:{plugins:[router]}});const click=async(text:string)=>{await w.findAll('button').find(b=>b.text()===text)!.trigger('click');await flushPromises()};await click('Excel');expect(exportMatch).toHaveBeenLastCalledWith(store.db,store.db.matches.at(-1),'xlsx');await click('CSV');expect(exportMatch).toHaveBeenLastCalledWith(store.db,store.db.matches.at(-1),'csv');await click('打印 / PDF');expect(printMatch).toHaveBeenCalledOnce();vi.mocked(printMatch).mockImplementationOnce(()=>{throw new Error('请允许弹出窗口')});await click('打印 / PDF');expect(w.find('.error-text').text()).toBe('请允许弹出窗口');await click('CSV');expect(w.find('.error-text').exists()).toBe(false);w.unmount()
})

it('总分补录的男女与分节比分显示未提供，实际总分仍显示',async()=>{
 store.db=seed();const router=createRouter({history:createMemoryHistory(),routes:[{path:'/matches/:id',component:MatchView}]});await router.push('/matches/m1');await router.isReady();const w=mount(MatchView,{global:{plugins:[router]}})
 expect(w.text()).toContain('未提供');const breakdown=w.get('.result-score .center');expect(breakdown.text()).toContain('男队 未提供 : 未提供');expect(breakdown.text()).toContain('女队 未提供 : 未提供');expect(w.get('.result-panel table tbody').text()).toContain('未提供');expect(w.get('.result-score').text()).toContain('19');w.unmount()
})
