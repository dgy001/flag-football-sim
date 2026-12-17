// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CompletePlayPanel from './CompletePlayPanel.vue'
import type { CompletePlayInput } from '../domain/collaboration'
import { toRaw } from 'vue'
import { seed } from '../data/seed'
import { snapshot } from '../domain/reducer'

const db = seed(), match = db.matches.at(-1)!
const offense = db.players.filter(p => match.initialRoster[0]!.field.includes(p.id))
const defense = db.players.filter(p => match.initialRoster[1]!.field.includes(p.id))
function panel() {
  const state = { ...snapshot(match), period: 1, remaining: 300, possession: match.home }
  return mount(CompletePlayPanel, { props: { match, state, players: db.players, busy: false, error: '', completedToken: 0 } })
}
type Panel = ReturnType<typeof panel>
async function click(w: Panel, text: string) { const b = w.findAll('button').find(b => b.text() === text); expect(b, text).toBeTruthy(); await b!.trigger('click') }
async function actor(w: Panel, which = 0) { await w.get(`[data-player="${offense[which]!.id}"]`).trigger('click') }
async function startRun(w: Panel) { await click(w, '跑球'); await actor(w); await click(w, '出界') }
async function save(w: Panel) { await w.get('form').trigger('submit') }
function payload(w: Panel) { return w.emitted('submit')!.at(-1)![0] as CompletePlayInput }
function blocked(w: Panel) { expect(w.get('button[type=submit]').attributes('disabled')).toBeDefined() }

describe('CompletePlayPanel 同屏记录', () => {
  it('指定进攻方后空草稿不锁住换人，开始选人后提示候选，清空后解除', async () => {
    const w = panel()
    const latestSelection = () => w.emitted('selection')!.at(-1)![0] as { candidateIds: string[] }
    expect(latestSelection().candidateIds).toEqual([])
    await click(w, '跑球')
    expect(latestSelection().candidateIds.length).toBeGreaterThan(0)
    w.vm.reset()
    await w.vm.$nextTick()
    expect(latestSelection().candidateIds).toEqual([])
  })
  it('无默认动作和球员，球员优先不根据位置推断动作；可公开点选角色', async () => {
    const w = panel()
    expect(w.find('form').exists()).toBe(false)
    await w.setProps({ selectedPlayer: offense[2]! })
    expect(w.vm.hasDraft()).toBe(true)
    expect(w.find('form').exists()).toBe(false)
    await click(w, '传球')
    expect(w.get('[data-role=playerId]').text()).toContain(offense[2]!.name)
    expect(w.find('select').exists()).toBe(false)
    expect(w.findAll('[aria-pressed=true]')).toHaveLength(3) // action, role, actor, no result
    blocked(w)
    w.vm.reset()
    w.vm.choose('run', offense[1]!)
    await w.vm.$nextTick()
    expect(w.get('[data-role=playerId]').text()).toContain(offense[1]!.name)
    expect(w.emitted('draft')?.map(e => e[0])).toEqual([true, false, true])
    await w.setProps({ completedToken: 1 }); await click(w, '跑球')
    expect(w.get('[data-role=playerId]').text()).toContain('未选择')
  })
  it.each([-8, 0])('跑球出界支持明确码数 %s，空白不等于零', async yards => {
    const w = panel(); await startRun(w)
    blocked(w); await save(w); expect(w.emitted('submit')).toBeUndefined()
    await w.get('[data-yards]').setValue(String(yards)); await save(w)
    expect(payload(w)).toMatchObject({ type: 'run', playerId: offense[0]!.id, teamId: match.home, yards, ending: 'out', period: 1, remaining: 300 })
    expect(payload(w).defenderId).toBeUndefined()
    expect(payload(w).context.field).toEqual(w.props('state').roster.flatMap(r => r.field))
  })
  it('触屏键区有负号和清空，不默认结束方式，非法码数被阻止', async () => {
    const w = panel(); await click(w, '跑球'); await actor(w)
    await click(w, '-'); await click(w, '2'); blocked(w)
    await click(w, '出界'); await save(w)
    expect(payload(w).yards).toBe(-2)
    await w.setProps({ busy: true }); await w.setProps({ busy: false, error: '失败' })
    await click(w, '清空') // keypad clear (first match)
    expect(w.get<HTMLInputElement>('[data-yards]').element.value).toBe(''); blocked(w)
    for (const invalid of ['-', 'abc', '1.5', '121', '-121']) { await w.get('[data-yards]').setValue(invalid); blocked(w) }
  })
  it('成功传球同屏选接球者；拉旗要求明确防守人', async () => {
    const w = panel(); await click(w, '传球'); await actor(w); await click(w, '成功接球')
    await w.get('[data-role=targetId]').trigger('click'); await actor(w, 2)
    await w.get('[data-yards]').setValue('12'); await click(w, '拉旗'); blocked(w)
    await w.get('[data-role=defenderId]').trigger('click')
    expect(w.find(`[data-player="${offense[0]!.id}"]`).exists()).toBe(false)
    await w.get(`[data-player="${defense[0]!.id}"]`).trigger('click'); await save(w)
    expect(payload(w)).toMatchObject({ type: 'pass', result: 'complete', targetId: offense[2]!.id, defenderId: defense[0]!.id, yards: 12, ending: 'flag' })
  })
  it('传球未完成没有接球人、码数或结束方式，无第二阶段', async () => {
    const w = panel(); await click(w, '传球'); await actor(w); blocked(w)
    await click(w, '未完成'); expect(w.find('[data-yards]').exists()).toBe(false)
    await save(w)
    expect(payload(w)).toMatchObject({ type: 'pass', result: 'incomplete' })
    for (const field of ['yards', 'targetId', 'defenderId', 'ending', 'defensiveTouchdown']) expect(payload(w)).not.toHaveProperty(field)
    expect(w.emitted('submit')).toHaveLength(1)
  })
  it.each([false, true])('被拦截要求球员、明确回攻选择 %s；达阵另需核对', async td => {
    const w = panel(); await click(w, '传球'); await actor(w); await click(w, '被拦截'); blocked(w)
    await w.get('[data-role=defenderId]').trigger('click')
    w.vm.acceptPlayer(defense[1]!); await w.vm.$nextTick(); blocked(w)
    await click(w, td ? '回攻达阵' : '未回攻达阵'); blocked(w)
    await w.get('[data-yards]').setValue('0'); blocked(w)
    await click(w, td ? '达阵' : '出界')
    if (td) { blocked(w); await w.get('[data-confirm-td]').setValue(true) }
    await save(w)
    expect(payload(w)).toMatchObject({ result: 'intercepted', defenderId: defense[1]!.id, defensiveTouchdown: td })
    expect(payload(w)).toMatchObject({ yards: 0, ending: td ? 'touchdown' : 'out' })
  })
  it('拦截结束方式与回攻达阵保持一致，拉旗保留拦截球员并要求回攻拉旗人', async () => {
    const w = panel(); await click(w, '传球'); await actor(w); await click(w, '被拦截')
    await w.get('[data-role=defenderId]').trigger('click'); w.vm.acceptPlayer(defense[1]!)
    await w.get('[data-yards]').setValue('6'); await click(w, '未回攻达阵'); await click(w, '达阵')
    blocked(w); await w.get('[data-confirm-td]').setValue(true); await save(w)
    expect(payload(w)).toMatchObject({ ending: 'touchdown', defensiveTouchdown: true, defenderId: defense[1]!.id })
    await w.setProps({ busy: true }); await w.setProps({ busy: false })
    await click(w, '拉旗'); expect(w.get('[data-role=defenderId]').text()).toContain(defense[1]!.name); blocked(w)
    await w.get('[data-role=returnFlaggerId]').trigger('click'); w.vm.acceptPlayer(offense[1]!); await save(w)
    expect(payload(w)).toMatchObject({ result: 'intercepted', defenderId: defense[1]!.id, returnFlaggerId: offense[1]!.id, ending: 'flag', defensiveTouchdown: false, yards: 6 })
  })
  it('零码达阵仍需主动确认；其他结束必须写说明', async () => {
    const w = panel(); await startRun(w); await w.get('[data-yards]').setValue('0'); await click(w, '达阵'); blocked(w)
    await w.get('[data-confirm-td]').setValue(true); await save(w)
    expect(payload(w)).toMatchObject({ yards: 0, ending: 'touchdown' }); expect(payload(w).scoreId).toBeTruthy()
    await w.setProps({ busy: true }); await w.setProps({ busy: false, error: '失败' })
    await click(w, '其他'); blocked(w)
    await w.get('[aria-label="其他结束说明"]').setValue('裁判吹停'); await save(w)
    expect(payload(w)).toMatchObject({ ending: 'other', note: '裁判吹停' })
  })
  it('Enter 不穿透比赛快捷键，输入法与重复按键不保存，普通 Enter 仅提交一次', async () => {
    const w = panel(); await startRun(w); const input = w.get('[data-yards]'); await input.setValue('5')
    await input.trigger('compositionstart'); await input.trigger('keydown', { key: 'Enter', isComposing: true }); await save(w)
    expect(w.emitted('submit')).toBeUndefined()
    await input.trigger('compositionend'); await input.trigger('keydown', { key: 'Enter', keyCode: 229 }); await input.trigger('keydown', { key: 'Enter', repeat: true })
    expect(w.emitted('submit')).toBeUndefined()
    await input.trigger('keydown', { key: 'Enter' }); await input.trigger('keydown', { key: 'Enter' }); await save(w)
    expect(w.emitted('submit')).toHaveLength(1)
  })
  it('时钟及无关名单变化不失效，提交保留开始时的时间；停表保留草稿', async () => {
    const w = panel(); await startRun(w); await w.get('[data-yards]').setValue('7')
    const state = structuredClone(toRaw(w.props('state'))); state.remaining = 220; state.roster[0]!.field = state.roster[0]!.field.filter(id => id !== offense[3]!.id)
    await w.setProps({ state }); await click(w, '停表')
    expect(w.emitted('pause')).toHaveLength(1); expect(w.find('.context-warning').exists()).toBe(false)
    await save(w); expect(payload(w).remaining).toBe(300)
  })
  it.each(['period', 'possession', 'selected-player'] as const)('%s 变化保留草稿且要求明确核对', async change => {
    const w = panel(); await startRun(w); await w.get('[data-yards]').setValue('9')
    const state = structuredClone(toRaw(w.props('state')))
    if (change === 'period') state.period++
    if (change === 'possession') state.possession = match.away
    if (change === 'selected-player') state.roster[0]!.field = state.roster[0]!.field.filter(id => id !== offense[0]!.id)
    await w.setProps({ state }); blocked(w); await save(w)
    expect(w.find('.context-warning').exists()).toBe(true); expect(w.get<HTMLInputElement>('[data-yards]').element.value).toBe('9')
    await click(w, '核对并采用当前上下文')
    expect(w.find('.context-warning').exists()).toBe(false)
    if (change !== 'period') { blocked(w); expect(w.get('[data-role=playerId]').text()).toContain('未选择') }
    else { await save(w); expect(payload(w).period).toBe(2) }
  })
  it('补记要求原因及确认，沿用原时间和已离场球员', async () => {
    const w = panel(); await startRun(w); await w.get('[data-yards]').setValue('9')
    const state = structuredClone(toRaw(w.props('state'))); state.period = 2; state.roster[0]!.field = []
    await w.setProps({ state }); blocked(w)
    await w.get('.context-warning input:not([type=checkbox])').setValue('上一节最后一攻')
    blocked(w); await w.get('.context-warning input[type=checkbox]').setValue(true); await save(w)
    expect(payload(w)).toMatchObject({ period: 1, remaining: 300, playerId: offense[0]!.id, backfillReason: '上一节最后一攻' })
  })
  it('等待时禁止重复；失败重试保留 id；只有成功 token 自动清空且不默认球员', async () => {
    const w = panel(); await startRun(w); await w.get('[data-yards]').setValue('4'); await save(w)
    const first = payload(w); expect(first.roundId).toBeTruthy(); await save(w); expect(w.emitted('submit')).toHaveLength(1)
    await w.setProps({ busy: true }); await w.setProps({ busy: false, error: '网络失败' })
    expect(w.find('[role=alert]').text()).toContain('网络失败'); expect(w.vm.hasDraft()).toBe(true)
    await save(w); expect(payload(w)).toEqual(first)
    await w.setProps({ busy: true }); await w.setProps({ busy: false, error: '' }); expect(w.vm.hasDraft()).toBe(true)
    await w.setProps({ completedToken: 1 }); expect(w.vm.hasDraft()).toBe(false)
    await click(w, '跑球'); expect(w.get('[data-role=playerId]').text()).toContain('未选择')
    expect(w.get<HTMLInputElement>('[data-yards]').element.value).toBe('')
  })
})

it('捕获最近未作废事件作为锚点，保存和重试保持原锚点，重新核对才更新',async()=>{
 const w=panel(),base={matchId:match.id,type:'clock' as const,period:1,remaining:300,teamId:match.home,createdAt:'2026-01-01',updatedAt:'2026-01-01',operator:'test'}
 await w.setProps({match:{...match,events:[{...base,id:'anchor'},{...base,id:'voided',voided:true}]}})
 await startRun(w);await w.get('[data-yards]').setValue('3');await w.setProps({match:{...w.props('match'),events:[...w.props('match').events,{...base,id:'later'}]}});await save(w);expect(payload(w).context.afterEventId).toBe('anchor')
 await w.setProps({error:'重试'});await save(w);expect(payload(w).context.afterEventId).toBe('anchor')
 await w.setProps({error:'',settledToken:1,state:{...w.props('state'),period:2}});await click(w,'核对并采用当前上下文');await save(w);expect(payload(w).context.afterEventId).toBe('later');w.unmount()
})
