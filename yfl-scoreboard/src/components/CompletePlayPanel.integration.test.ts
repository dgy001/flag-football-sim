// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import CompletePlayPanel from './CompletePlayPanel.vue'
import { SharedService } from '../../server/service'
import { snapshot } from '../domain/reducer'
import type { CompletePlayInput } from '../domain/collaboration'

const dirs: string[] = []
afterEach(async () => { await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))) })
describe('真实组件 payload → SharedService 拦截保存', () => {
  it.each([
    { ending: 'out', label: '出界', td: false, yards: 0 },
    { ending: 'flag', label: '拉旗', td: false, yards: -2 },
    { ending: 'other', label: '其他', td: false, yards: 3 },
    { ending: 'touchdown', label: '达阵', td: true, yards: 20 },
  ] as const)('$ending 完整校验、落盘、幂等重试且不误计拉旗', async scenario => {
    const dir = await mkdtemp(join(tmpdir(), 'yfl-panel-')); dirs.push(dir)
    const file = join(dir, 'state.json'), service = await new SharedService(file, 'host-secret').init()
    const referee = await service.create('demo', '裁判', 'host-secret')
    const home = await service.join(referee.joinCodes.home, '主队')
    await service.command(referee.token, { id: randomUUID(), kind: 'add', matchId: 'demo', expectedVersion: service.state().db.version, play: { type: 'clock', teamId: 'g12', period: 1, remaining: 720, running: true, status: '进行中' } })
    await service.command(referee.token, { id: randomUUID(), kind: 'add', matchId: 'demo', expectedVersion: service.state().db.version, play: { type: 'possession', teamId: 'g12', period: 1, remaining: 720 } })
    const db = service.state().db, match = db.matches.find(m => m.id === 'demo')!
    const w = mount(CompletePlayPanel, { props: { match, state: snapshot(match), players: db.players, busy: false, error: '' } })
    async function click(text: string) { const button = w.findAll('button').find(b => b.text() === text); expect(button, text).toBeTruthy(); await button!.trigger('click') }
    await click('传球'); await w.get('[data-player="demo-g12-0"]').trigger('click'); await click('被拦截')
    await w.get('[data-role=defenderId]').trigger('click'); await w.get('[data-player="demo-rc-1"]').trigger('click')
    await click(scenario.td ? '回攻达阵' : '未回攻达阵')
    await w.get('[data-yards]').setValue(String(scenario.yards)); await click(scenario.label)
    if (scenario.ending === 'other') await w.get('[aria-label="其他结束说明"]').setValue('裁判吹停回攻')
    if (scenario.ending === 'flag') { await w.get('[data-role=returnFlaggerId]').trigger('click'); await w.get('[data-player="demo-g12-1"]').trigger('click') }
    if (scenario.td) await w.get('[data-confirm-td]').setValue(true)
    expect(w.get('button[type=submit]').attributes('disabled')).toBeUndefined()
    await w.get('form').trigger('submit')
    // Pass the actual emitted object to the service without filling any missing fields.
    const play = w.emitted('submit')![0]![0] as CompletePlayInput
    expect(play).toMatchObject({ result: 'intercepted', yards: scenario.yards, ending: scenario.ending, defensiveTouchdown: scenario.td, defenderId: 'demo-rc-1', ...(scenario.ending === 'flag' ? { returnFlaggerId: 'demo-g12-1' } : {}) })
    const command = { id: play.id!, kind: 'completePlay' as const, matchId: 'demo', expectedVersion: db.version, play }
    await service.command(home.token, command); await service.command(home.token, command)
    const restarted = await new SharedService(file, 'host-secret').init()
    await restarted.command(home.token, command)
    const saved = restarted.state().db.matches.find(m => m.id === 'demo')!, state = snapshot(saved)
    expect(saved.events.filter(e => e.id === play.id)).toHaveLength(1)
    expect(saved.events.find(e => e.id === play.id)).toMatchObject({ yards: scenario.yards, ending: scenario.ending })
    expect(state.players['demo-rc-1']).toMatchObject({ interceptions: 1, flags: 0, defenseTD: scenario.td ? 1 : 0 })
    if (scenario.ending === 'flag') expect(state.players['demo-g12-1']?.flags).toBe(1)
    expect(state.players['demo-g12-0']).toMatchObject({ attempts: 1, intercepted: 1, passYards: 0 })
    expect(state.teams.rc!.score).toBe(scenario.td ? match.rules.touchdown : 0)
    expect(state.teams.g12!.turnovers).toBe(1)
    w.unmount()
  })
})
