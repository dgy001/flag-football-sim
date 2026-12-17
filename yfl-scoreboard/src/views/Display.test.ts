// @vitest-environment jsdom
import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import Display from './Display.vue'
import { store } from '../store'
import { seed } from '../data/seed'
import { exhibitionId, showcaseId } from '../broadcast/exhibition'

async function display(id: string) {
  store.db = seed()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/display/:id', component: Display }],
  })
  await router.push('/display/' + id)
  await router.isReady()
  return mount(Display, { global: { plugins: [router] } })
}

it('终场焦点保留球员、动作、回合前后比分、七项对比与走势图', async () => {
  vi.useFakeTimers()
  const w = await display(exhibitionId)
  try {
    await vi.advanceTimersByTimeAsync(70000)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(w.findAll('.tv-digits strong').map((e) => e.text())).toEqual(['30', '21'])
    expect(w.get('.story-title h1').text()).toBe('苏见微')
    expect(w.get('.story-title small').text()).toBe('#30')
    expect(w.get('.story-action').text()).toBe('22码接球达阵')
    expect(w.get('.story-slug').text()).toContain('第四节 03:20')
    expect(w.get('.story-credit').text()).toContain('江时雨 传球')
    expect(w.findAll('.score-trace b').map((e) => e.text())).toEqual(['24–21', '30–21'])
    expect(w.findAll('.star-name h3').map((e) => e.text())).toEqual(['周亦航', '顾明川'])
    expect(w.findAll('.star-number').map((e) => e.text())).toEqual(['56码', '45码'])
    expect(w.findAll('.metric-row')).toHaveLength(7)
    expect(w.find('.flow-svg').exists()).toBe(true)
    expect(w.findAll('dialog[open]')).toHaveLength(0)
  } finally {
    w.unmount()
    vi.useRealTimers()
  }
})

it('全明星数据演示赛支持总览、四维球星对位、比赛进程与积分赛程切换及自动轮播', async () => {
  vi.useFakeTimers()
  const w = await display(showcaseId)
  try {
    expect(w.findAll('.tv-digits strong').map((e) => e.text())).toEqual(['39', '33'])
    expect(w.find('.line-score').exists()).toBe(true)
    expect(w.findAll('.metric-row')).toHaveLength(7)
    expect(w.find('.flow-svg').exists()).toBe(true)

    // Scene 2: 球星对位
    await w.findAll('.scene-tab').find((b) => b.text().includes('球星对位'))!.trigger('click')
    expect(w.findAll('.duel-card')).toHaveLength(4)
    expect(w.findAll('.mvp-card')).toHaveLength(3)

    // Scene 3: 比赛进程
    await w.findAll('.scene-tab').find((b) => b.text().includes('比赛进程'))!.trigger('click')
    expect(w.find('.quarter-bars-panel').exists()).toBe(true)
    expect(w.findAll('.feed-item').length).toBeGreaterThan(10)

    // Scene 4: 积分赛程
    await w.findAll('.scene-tab').find((b) => b.text().includes('积分赛程'))!.trigger('click')
    expect(w.findAll('.tv-ranking')).toHaveLength(2)

    // Toggle auto-rotate and advance 12s to verify scene cycles back to overview
    const rot = w.get('.rotate-toggle')
    expect(rot.text()).toContain('自动轮播')
    await rot.trigger('click')
    expect(rot.text()).toContain('暂停轮播')
    await vi.advanceTimersByTimeAsync(12100)
    expect(w.get('.tv-board').attributes('data-scene')).toBe('overview')
  } finally {
    w.unmount()
    vi.useRealTimers()
  }
})

it('正式场只录入总分时显示胜方、分差、真实报名姓名及完整明细', async () => {
  const w = await display('m1')
  try {
    expect(w.findAll('.tv-digits strong').map((e) => e.text())).toEqual(['19', '21'])
    expect(w.get('.story-title h1').text()).toBe('容川学院')
    expect(w.get('.story-action').text()).toBe('2分险胜')
    expect(w.get('.cast-pair').text()).toContain('刘沐华')
    expect(w.get('.cast-pair').text()).toContain('联赛报名 · 18 人')
    expect(w.find('.metric-row').exists()).toBe(false)
    expect(w.find('.flow-svg').exists()).toBe(false)
    expect(w.find('.score-trace').exists()).toBe(false)
    expect(w.find('.star-number').exists()).toBe(false)
    const dialog = w.get('.details-dialog').element as HTMLDialogElement
    dialog.showModal = () => {
      dialog.open = true
    }
    await w.get('button[aria-label="比赛明细"]').trigger('click')
    await flushPromises()
    expect(w.findAll('.detail-rosters li')).toHaveLength(38)
    expect(w.get('.detail-scroll tbody td').text()).toBe('—')
  } finally {
    w.unmount()
  }
})

it('记分、撤销和补记后，姓名和该档比分与真实记录对应', async () => {
  const w = await display('demo')
  try {
    expect(w.get('.story-credit').text()).toContain('12:00')
    const m = store.db.matches.find((m) => m.id === 'demo')!
    const at = new Date().toISOString()
    m.events.push({
      id: 'score-now',
      type: 'run',
      matchId: m.id,
      period: 1,
      remaining: 600,
      teamId: m.home,
      playerId: 'demo-g12-0',
      yards: 12,
      touchdown: true,
      operator: 'test',
      createdAt: at,
      updatedAt: at,
    })
    await flushPromises()
    expect(w.get('.tv-digits strong').text()).toBe('6')
    expect(w.get('.score-pop').text()).toBe('+6')
    expect(w.get('.hero-clock').text()).toBe('10:00')
    expect(w.get('.tv-possession').text()).toContain('进攻方')
    expect(w.get('.story-title h1').text()).toBe('演示男生1')
    expect(w.get('.story-action').text()).toBe('12码跑球达阵')
    expect(w.findAll('.score-trace b').map((e) => e.text())).toEqual(['0–0', '6–0'])
    expect(w.get('.star-number').text()).toBe('12码')
    m.events[0]!.backfillReason = '补录'
    await flushPromises()
    expect(w.get('.story-action').text()).toBe('12码跑球达阵')
    expect(w.find('.score-trace').exists()).toBe(false)
    m.events[0]!.voided = true
    await flushPromises()
    expect(w.find('.score-pop').exists()).toBe(false)
    expect(w.find('.star-number').exists()).toBe(false)
    expect(w.get('.cast-pair').text()).toContain('演示男生1')
    expect(w.get('.story-action').text()).not.toContain('达阵')
    m.events.push({
      ...m.events[0]!,
      id: 'rush',
      voided: false,
      touchdown: false,
      backfillReason: undefined,
      yards: 5,
    })
    await flushPromises()
    expect(w.get('.story-title h1').text()).toBe('演示男生1')
    expect(w.get('.story-action').text()).toBe('5码跑球')
    expect(w.find('.score-trace').exists()).toBe(false)
  } finally {
    w.unmount()
  }
})
