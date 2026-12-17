// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import Referee from './Referee.vue'
import Home from './Home.vue'
import App from '../App.vue'
import { seed as populatedSeed } from '../data/seed'
import { snapshot } from '../domain/reducer'
import type { Play, Status } from '../domain/types'
import { store } from '../store'

vi.mock('../store', async importOriginal => ({ ...await importOriginal<typeof import('../store')>(), init: vi.fn() }))
const wrappers: ReturnType<typeof mount>[] = []
beforeEach(() => {
  localStorage.clear()
  store.db = seed()
  store.ready = true
  store.error = ''
})
afterEach(() => { wrappers.splice(0).forEach(wrapper => wrapper.unmount()); vi.restoreAllMocks() })
async function setup(path = '/', shell = false) {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', component: Referee }, { path: '/matches', component: Home },
    { path: '/matches/:id/score', component: { template: '<div>测试记分台</div>' } },
    { path: '/manage', component: { template: '<div>测试名单</div>' } },
    { path: '/matches/:id', component: { template: '<div>测试记录</div>' } },
  ] })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(shell ? App : path === '/matches' ? Home : Referee, { global: { plugins: [router] } })
  wrappers.push(wrapper)
  return { wrapper, router }
}
function event(type: Play['type'], status?: Status) {
  const match = store.db.matches.find(match => match.id === 'm1')!
  match.events.push({ id: `event-${match.events.length}`, matchId: match.id, type, status, period: 1, remaining: 720, teamId: match.home, running: status === '进行中', createdAt: '2026-11-05T20:00:00Z', updatedAt: '2026-11-05T20:00:00Z', operator: '测试' })
}

it('首次打开留在工作台，选择为空且不自动进入、修改或开赛', async () => {
  const before = JSON.stringify(store.db)
  const { wrapper, router } = await setup()
  expect(router.currentRoute.value.path).toBe('/')
  expect(wrapper.find('h1').text()).toBe('裁判工作台')
  expect(wrapper.get<HTMLSelectElement>('#referee-match').element.value).toBe('')
  expect(wrapper.find('[data-testid="resume-formal"]').exists()).toBe(false)
  expect(wrapper.find('[data-testid="enter-formal"]').exists()).toBe(false)
  expect(wrapper.find('.referee-selection button').attributes('disabled')).toBeDefined()
  expect(wrapper.get('a[href="/manage"]').text()).toContain('准备名单')
  expect(JSON.stringify(store.db)).toBe(before)
  expect(store.db.matches.every(match => snapshot(match).startedAt === null)).toBe(true)
  expect(localStorage.getItem('yfl-last-match')).toBeNull()
})
it.each(['未开始', '进行中', '暂停', '阶段结束'] as const)('最近有效正式比赛（%s）提供继续记分且不自动跳转', async status => {
  if (status !== '未开始') event('clock', status)
  localStorage.setItem('yfl-last-match', 'm1')
  const before = JSON.stringify(store.db)
  const { wrapper, router } = await setup()
  expect(wrapper.get('[data-testid="resume-formal"]').attributes('href')).toBe('/matches/m1/score')
  expect(wrapper.get('.referee-recent').text()).toContain('正式比赛')
  expect(wrapper.get('.referee-recent').text()).toContain(status)
  expect(router.currentRoute.value.path).toBe('/')
  expect(JSON.stringify(store.db)).toBe(before)
  await wrapper.get('[data-testid="resume-formal"]').trigger('click')
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/matches/m1/score'))
})
it.each(['missing', 'null', '{"id":"m1"}', 's1'])('最近记录无效或对阵待定（%s）不显示继续记分', async id => {
  localStorage.setItem('yfl-last-match', id)
  const { wrapper, router } = await setup()
  expect(wrapper.find('[data-testid="resume-formal"]').exists()).toBe(false)
  expect(router.currentRoute.value.path).toBe('/')
  expect(wrapper.find('[data-testid="enter-demo"]').exists()).toBe(true)
})
it.each(['finish', 'confirm', 'forfeit'] as const)('最近正式比赛已结束（%s）不显示继续记分或正式选择', async type => {
  event(type)
  localStorage.setItem('yfl-last-match', 'm1')
  const { wrapper } = await setup()
  expect(wrapper.find('[data-testid="resume-formal"]').exists()).toBe(false)
  expect(wrapper.find('option[value="m1"]').exists()).toBe(false)
  expect(wrapper.text()).toContain('比赛与记录')
})
it('最近模拟比赛只在独立练习区域恢复，正式列表不混入模拟赛', async () => {
  localStorage.setItem('yfl-last-match', 'demo')
  const { wrapper, router } = await setup()
  expect(wrapper.find('[data-testid="resume-formal"]').exists()).toBe(false)
  expect(wrapper.get('.referee-practice').text()).toContain('最近操作的是模拟比赛')
  expect(wrapper.get('[data-testid="enter-demo"]').text()).toContain('继续模拟练习')
  expect(wrapper.find('option[value="demo"]').exists()).toBe(false)
  expect(router.currentRoute.value.path).toBe('/')
  await wrapper.get('[data-testid="enter-demo"]').trigger('click')
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/matches/demo/score'))
})
it('即使缺少demo标记，模拟赛阶段仍不会混入正式区域', async () => {
  const demo = store.db.matches.find(match => match.id === 'demo')!
  delete demo.demo
  localStorage.setItem('yfl-last-match', 'demo')
  const { wrapper } = await setup()
  expect(wrapper.find('[data-testid="resume-formal"]').exists()).toBe(false)
  expect(wrapper.find('option[value="demo"]').exists()).toBe(false)
  expect(wrapper.get('[data-testid="enter-demo"]').attributes('href')).toBe('/matches/demo/score')
})
it('主动选择正式比赛后进入对应记分台，选择本身不写比赛数据', async () => {
  const { wrapper, router } = await setup()
  const before = JSON.stringify(store.db)
  expect(wrapper.get('option[value="s1"]').attributes('disabled')).toBeDefined()
  await wrapper.get('#referee-match').setValue('m2')
  expect(wrapper.get('[data-testid="enter-formal"]').attributes('href')).toBe('/matches/m2/score')
  expect(router.currentRoute.value.path).toBe('/')
  await wrapper.get('[data-testid="enter-formal"]').trigger('click')
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/matches/m2/score'))
  expect(JSON.stringify(store.db)).toBe(before)
})
it('本地存储不可用时仍可手动选择正式比赛', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('不可用') })
  const { wrapper } = await setup()
  expect(wrapper.find('[data-testid="resume-formal"]').exists()).toBe(false)
  await wrapper.get('#referee-match').setValue('m1')
  expect(wrapper.get('[data-testid="enter-formal"]').attributes('href')).toBe('/matches/m1/score')
})
it('没有正式赛或模拟赛时显示空态而不制造固定demo链接', async () => {
  store.db.matches = []
  const { wrapper } = await setup()
  expect(wrapper.text()).toContain('暂无未结束的正式比赛')
  expect(wrapper.text()).toContain('暂无模拟比赛')
  expect(wrapper.find('[data-testid="enter-demo"]').exists()).toBe(false)
})
it('比赛与记录以赛程为首，积分默认折叠且不显示宣传区或模拟赛', async () => {
  const { wrapper } = await setup('/matches')
  expect(wrapper.find('h1').text()).toBe('比赛与记录')
  expect(wrapper.find('.feature-match').exists()).toBe(false)
  expect(wrapper.findAll('.schedule-row')).toHaveLength(9)
  expect(wrapper.get('details').attributes('open')).toBeUndefined()
  expect(wrapper.find('a[href="/matches/demo"]').exists()).toBe(false)
  await wrapper.findAll('.segmented button').find(button => button.text() === '半决赛')!.trigger('click')
  expect(wrapper.findAll('.schedule-row')).toHaveLength(2)
})
it('主导航使用裁判工作台、比赛与记录、名单与设置，并正确高亮记分页', async () => {
  const { wrapper, router } = await setup('/', true)
  expect(wrapper.findAll('nav a').map(link => link.text())).toEqual(['裁判工作台', '比赛与记录', '名单与设置'])
  expect(wrapper.findAll('nav a').map(link => link.attributes('href'))).toEqual(['/', '/matches', '/manage'])
  expect(wrapper.find('footer a').attributes('href')).toBe('/')
  await router.push('/matches')
  expect(wrapper.get('nav a[href="/matches"]').classes()).toContain('active')
  await router.push('/matches/m1/score')
  expect(wrapper.get('nav a[href="/"]').classes()).toContain('active')
  expect(wrapper.get('nav a[href="/matches"]').classes()).not.toContain('active')
})

// 测试用未赛赛程，实际默认数据库包含已补录的首场结果。
function seed() { const db = populatedSeed(); db.matches.find(m => m.id === 'm1')!.events = []; return db }
