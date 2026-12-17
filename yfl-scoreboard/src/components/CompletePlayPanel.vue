<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { Match, Snapshot, Player } from '../domain/types'
import type { CompletePlayInput } from '../domain/collaboration'
import { newId } from '../domain/id'
const props = defineProps<{ match: Match; state: Snapshot; players: Player[]; busy: boolean; error: string; selectedPlayer?: Player | null; completedToken?: number; settledToken?: number }>()
const emit = defineEmits<{ submit: [payload: CompletePlayInput]; draft: [active: boolean]; clear: []; pause: []; selection: [state: { activeRole: string; selectedId: string; candidateIds: string[]; assignments: { playerId: string; label: string }[]; label: string }] }>()
type Role = 'playerId' | 'targetId' | 'defenderId' | 'returnFlaggerId'
const mode = ref<'pass' | 'run' | null>(null)
const captured = ref<{ period: number; remaining: number; possession: string; field: string[]; afterEventId?: string } | null>(null)
const id = ref(''), role = ref<Role>('playerId'), pending = ref(false), composing = ref(false)
const backfill = ref(false), backfillReason = ref('')
const blank = () => ({ playerId: '', targetId: '', defenderId: '', returnFlaggerId: '', result: '' as '' | NonNullable<CompletePlayInput['result']>, yards: '', ending: '' as '' | NonNullable<CompletePlayInput['ending']>, note: '', defensiveTouchdown: null as boolean | null, acknowledged: false })
const draft = reactive(blank())
const field = computed(() => props.state.roster.flatMap(r => r.field))
const teamId = computed(() => captured.value?.possession ?? props.state.possession)
const locked = computed(() => props.busy || pending.value)
const needsYards = computed(() => mode.value === 'run' || (mode.value === 'pass' && (draft.result === 'complete' || draft.result === 'intercepted')))
const needsDefender = computed(() => draft.result === 'intercepted' || (needsYards.value && draft.ending === 'flag'))
const roles = computed(() => [{ key: 'playerId' as const, label: mode.value === 'pass' ? '传球者' : '持球人' }, ...(mode.value === 'pass' && draft.result === 'complete' ? [{ key: 'targetId' as const, label: '接球者' }] : []), ...(needsDefender.value ? [{ key: 'defenderId' as const, label: draft.result === 'intercepted' ? '拦截球员' : '拉旗球员' }] : []), ...(draft.result === 'intercepted' && draft.ending === 'flag' ? [{ key: 'returnFlaggerId' as const, label: '回攻拉旗球员' }] : [])])
const selectedIds = computed(() => roles.value.map(r => draft[r.key]).filter(Boolean))
const conflict = computed(() => {
  const c = captured.value
  if (!c) return ''
  if (props.state.period !== c.period) return '节次已变化'
  if (props.state.possession !== c.possession) return '球权已变化'
  if (selectedIds.value.some(id => !field.value.includes(id) || !props.players.some(p => p.id === id))) return '已选球员已离场'
  return ''
})
watch(conflict, () => { backfill.value = false }, { flush: 'sync' })
function capture() {
  const afterEventId = props.match.events.findLast(event => !event.voided)?.id
  captured.value = { period: props.state.period, remaining: props.state.remaining, possession: props.state.possession, field: [...field.value], ...(afterEventId ? { afterEventId } : {}) }
  if (!id.value) id.value = newId()
}
function hasDraft() { return captured.value !== null }
function reset() {
  mode.value = null; captured.value = null; id.value = ''; pending.value = false; role.value = 'playerId'
  Object.assign(draft, blank()); backfill.value = false; backfillReason.value = ''; composing.value = false
}
watch(hasDraft, active => emit('draft', active), { flush: 'sync' })
watch(() => props.completedToken, () => { reset(); emit('clear') })
watch(() => props.settledToken, () => { pending.value = false })
watch(() => props.busy, (busy, previous) => { if (previous && !busy) pending.value = false })
watch(() => props.error, error => { if (error) pending.value = false })
function eligible(p: Player, selectedRole: Role) {
  const ids = captured.value?.field ?? field.value
  return ids.includes(p.id) && (selectedRole === 'defenderId' ? p.teamId !== teamId.value && [props.match.home, props.match.away].includes(p.teamId) : p.teamId === teamId.value)
    && (selectedRole !== 'targetId' || p.id !== draft.playerId)
}
const candidates = computed(() => props.players.filter(p => eligible(p, role.value)))
function acceptPlayer(player: Player) {
  if (locked.value || !eligible(player, role.value)) return
  if (!captured.value) capture()
  draft[role.value] = player.id
  if (draft.targetId === draft.playerId) draft.targetId = ''
  advanceRole()
}
function choose(type: 'pass' | 'run', player?: Player) {
  if (locked.value) return
  if (!captured.value) capture()
  if (mode.value !== type) {
    mode.value = type; draft.result = ''; draft.targetId = ''; draft.defenderId = ''; draft.returnFlaggerId = ''; draft.defensiveTouchdown = null
    draft.ending = ''; draft.acknowledged = false; role.value = 'playerId'
  }
  if (player) acceptPlayer(player)
}
watch(() => props.selectedPlayer, player => { if (player) acceptPlayer(player) }, { immediate: true })
watch(() => draft.result, (value, previous) => {
  if (value !== 'complete') draft.targetId = ''
  if ((value === 'intercepted') !== (previous === 'intercepted')) { draft.defenderId = ''; draft.returnFlaggerId = ''; draft.defensiveTouchdown = null }
  if (value === 'incomplete') { draft.ending = ''; draft.yards = '' }
  draft.acknowledged = false; advanceRole()
}, { flush: 'sync' })
watch(() => draft.ending, () => {
  if (draft.result !== 'intercepted' && draft.ending !== 'flag') draft.defenderId = ''
  if (draft.ending !== 'flag') draft.returnFlaggerId = ''
  if (draft.result === 'intercepted') draft.defensiveTouchdown = draft.ending === 'touchdown'
  draft.acknowledged = false; advanceRole()
}, { flush: 'sync' })
watch(selectedIds, () => { draft.acknowledged = false }, { flush: 'sync' })
function setReturnTouchdown(value: boolean) {
  draft.defensiveTouchdown = value
  if (value) draft.ending = 'touchdown'
  else if (draft.ending === 'touchdown') draft.ending = ''
  draft.acknowledged = false
}
const touchdown = computed(() => needsYards.value ? draft.ending === 'touchdown' : draft.result === 'intercepted' && draft.defensiveTouchdown === true)
const yardsValid = computed(() => /^-?\d+$/.test(draft.yards) && Number(draft.yards) >= -120 && Number(draft.yards) <= 120)
function validPlayer(id: string, selectedRole: Role) { return props.players.some(p => p.id === id && eligible(p, selectedRole)) }
const missing = computed(() => {
  const reasons: { label: string; role?: Role }[] = []
  if (conflict.value && !(backfill.value && backfillReason.value.trim())) reasons.push({ label: '请核对草稿上下文或填写补记原因' })
  for (const r of roles.value) if (!validPlayer(draft[r.key], r.key)) reasons.push({ label: `请选择${r.label}`, role: r.key })
  if (mode.value === 'pass' && !draft.result) reasons.push({ label: '请选择传球结果' })
  if (needsYards.value && !yardsValid.value) reasons.push({ label: '请填写 -120 至 120 的整数码数（零码填 0）' })
  if (needsYards.value && !draft.ending) reasons.push({ label: '请选择结束方式' })
  if (needsYards.value && draft.ending === 'other' && !draft.note.trim()) reasons.push({ label: '请填写其他结束说明' })
  if (touchdown.value && !draft.acknowledged) reasons.push({ label: '请勾选达阵核对确认' })
  return reasons
})
const valid = computed(() => !!mode.value && !!captured.value && !!teamId.value && !locked.value && !missing.value.length)
function advanceRole() {
  const next = roles.value.find(r => !validPlayer(draft[r.key], r.key))
  if (next) role.value = next.key
  else if (!roles.value.some(r => r.key === role.value)) role.value = 'playerId'
}
function recheck() {
  if (locked.value) return
  capture(); backfill.value = false; backfillReason.value = ''
  for (const key of ['playerId', 'targetId', 'defenderId', 'returnFlaggerId'] as const) if (!validPlayer(draft[key], key)) draft[key] = ''
  draft.acknowledged = false
}
function submit() {
  if (!valid.value || composing.value || !captured.value || !mode.value) return
  const c = captured.value
  const payload: CompletePlayInput = { id: id.value, type: mode.value, teamId: c.possession, playerId: draft.playerId, period: c.period, remaining: c.remaining, context: { possession: c.possession, field: [...c.field], ...(c.afterEventId ? { afterEventId: c.afterEventId } : {}) }, roundId: id.value + ':round', scoreId: id.value + ':score' }
  if (mode.value === 'pass' && draft.result) payload.result = draft.result
  if (mode.value === 'pass' && draft.result === 'complete') payload.targetId = draft.targetId
  if (needsYards.value) { payload.yards = Number(draft.yards); if (draft.ending) payload.ending = draft.ending }
  if (draft.result === 'intercepted' && draft.ending === 'flag') payload.returnFlaggerId = draft.returnFlaggerId
  if (needsDefender.value) payload.defenderId = draft.defenderId
  if (draft.result === 'intercepted') payload.defensiveTouchdown = draft.defensiveTouchdown === true
  if (draft.note.trim()) payload.note = draft.note.trim()
  if (conflict.value && backfill.value) payload.backfillReason = backfillReason.value.trim()
  pending.value = true
  emit('submit', payload)
}
function key(event: KeyboardEvent) {
  event.stopPropagation()
  if (event.key !== 'Enter') return
  if (event.isComposing || composing.value || event.keyCode === 229 || event.repeat) { event.preventDefault(); return }
  if ((event.target as HTMLElement).matches('[data-yards]')) { event.preventDefault(); submit() }
  else if ((event.target as HTMLElement).matches('input:not([type=checkbox]), textarea')) event.preventDefault()
}
function digit(value: string) {
  if (value === 'clear') draft.yards = ''
  else if (value === '-') draft.yards = draft.yards.startsWith('-') ? draft.yards.slice(1) : '-' + draft.yards
  else if (draft.yards.replace('-', '').length < 3) draft.yards += value
}
function label(id: string) { const p = props.players.find(p => p.id === id); return p ? `#${p.number} ${p.name}` : '未选择' }
let selectionText = ''
watch(() => ({ activeRole: role.value, selectedId: draft[role.value], candidateIds: hasDraft() ? candidates.value.map(p => p.id) : [], assignments: roles.value.filter(r => draft[r.key]).map(r => ({ playerId: draft[r.key], label: r.label })), label: roles.value.find(r => r.key === role.value)?.label ?? '持球人' }), value => { const next = JSON.stringify(value); if (next === selectionText) return; selectionText = next; emit('selection', value) }, { immediate: true, deep: true })
defineExpose({ hasDraft, reset, choose, acceptPlayer })
</script>
<template>
  <section class="complete-play-panel" aria-label="完整进攻记录" @keydown="key" @keyup.stop @compositionstart="composing = true" @compositionend="composing = false">
    <header><h2>本次进攻</h2><button type="button" @click="emit('pause')">停表</button></header>
    <div class="choices actions"><button v-for="action in (['pass', 'run'] as const)" :key="action" type="button" :aria-pressed="mode === action" :disabled="locked" @click="choose(action)">{{ action === 'pass' ? '传球' : '跑球' }}</button></div>
    <p v-if="!mode" class="hint">选择动作，再点选球员；也可以先从名单选人。</p>
    <form v-if="mode" @submit.prevent="submit">
      <p v-if="captured" class="stamp">发生时间：第 {{ captured.period }} 节 · {{ Math.floor(captured.remaining / 60) }}:{{ String(captured.remaining % 60).padStart(2, '0') }}</p>
      <div v-if="conflict" role="alert" class="context-warning">
        <p>{{ conflict }}，草稿已保留，请核对。</p>
        <button type="button" :disabled="locked" @click="recheck">核对并采用当前上下文</button>
        <button type="button" :disabled="locked" @click="reset(); emit('clear')">重置草稿</button>
        <label>补记原因<input v-model="backfillReason" :disabled="locked" placeholder="按原发生时间补记的原因"></label>
        <label class="check"><input v-model="backfill" type="checkbox" :disabled="locked || !backfillReason.trim()">已核对，按原时间及名单补记</label>
      </div>
      <fieldset :disabled="locked">
        <legend>参与球员</legend>
        <div class="roles"><button v-for="r in roles" :key="r.key" type="button" :aria-pressed="role === r.key" :data-role="r.key" @click="role = r.key">{{ r.label }}：{{ label(draft[r.key]) }}</button></div>
        <div class="chips" :aria-label="`${roles.find(r => r.key === role)?.label ?? '球员'}候选`"><button v-for="p in candidates" :key="p.id" type="button" :data-player="p.id" :aria-pressed="draft[role] === p.id" @click="acceptPlayer(p)"><b>#{{ p.number }}</b> {{ p.name }}</button><span v-if="!candidates.length" class="hint">暂无可选场上球员，请检查球权和名单。</span></div>
      </fieldset>
      <fieldset v-if="mode === 'pass'" :disabled="locked"><legend>传球结果</legend><div class="choices"><button v-for="r in ([['complete', '成功接球'], ['incomplete', '未完成'], ['intercepted', '被拦截']] as const)" :key="r[0]" type="button" :aria-pressed="draft.result === r[0]" @click="draft.result = r[0]">{{ r[1] }}</button></div></fieldset>
      <fieldset v-if="draft.result === 'intercepted'" :disabled="locked"><legend>拦截回攻结果（必选）</legend><div class="choices"><button type="button" :aria-pressed="draft.defensiveTouchdown === false" @click="setReturnTouchdown(false)">未回攻达阵</button><button type="button" :aria-pressed="draft.defensiveTouchdown === true" @click="setReturnTouchdown(true)">回攻达阵</button></div></fieldset>
      <p v-if="draft.result === 'intercepted'" class="hint">填写拦截后的回攻码数及结束方式；拦截球员不作为拉旗球员。结束方式会同步回攻达阵；回攻拉旗请选择原进攻方球员。</p>
      <div v-if="needsYards" class="yard-ending">
        <fieldset :disabled="locked"><legend>{{ draft.result === 'intercepted' ? '回攻码数' : '推进码数' }}（-120 至 120）</legend><input v-model="draft.yards" data-yards :aria-label="draft.result === 'intercepted' ? '回攻码数' : '推进码数'" type="text" inputmode="numeric" autocomplete="off" placeholder="必填，零码请填 0"><div class="keypad"><button v-for="n in ['1','2','3','4','5','6','7','8','9','-','0','clear']" :key="n" type="button" @click="digit(n)">{{ n === 'clear' ? '清空' : n }}</button></div></fieldset>
        <fieldset :disabled="locked"><legend>结束方式（必选）</legend><div class="choices endings"><button v-for="e in ([['flag', '拉旗'], ['out', '出界'], ['touchdown', '达阵'], ['other', '其他']] as const)" :key="e[0]" type="button" :aria-pressed="draft.ending === e[0]" @click="draft.ending = e[0]">{{ e[1] }}</button></div></fieldset>
      </div>
      <label v-if="needsYards && draft.ending === 'other'">其他结束说明（必填）<input v-model="draft.note" aria-label="其他结束说明" maxlength="300" :disabled="locked"></label>
      <details v-else><summary>备注（可选）</summary><label>备注<input v-model="draft.note" maxlength="300" :disabled="locked"></label></details>
      <label v-if="touchdown" class="check"><input v-model="draft.acknowledged" type="checkbox" :disabled="locked" data-confirm-td>已核对本次{{ draft.result === 'intercepted' ? '防守回攻' : '进攻' }}达阵，计 {{ match.rules.touchdown }} 分</label>
      <p class="preview" aria-live="polite">{{ mode === 'pass' ? '传球' : '跑球' }} · {{ label(draft.playerId) }}<template v-if="draft.targetId"> → {{ label(draft.targetId) }}</template><template v-if="needsYards"> · {{ draft.yards === '' ? '码数待填' : draft.yards + ' 码' }}</template><template v-if="needsDefender"> · 防守 {{ label(draft.defenderId) }}</template></p>
      <p v-if="error" role="alert" class="error-text">{{ error }}</p>
      <ul v-if="missing.length" class="missing-reasons" aria-label="尚需填写" aria-live="polite"><li v-for="item in missing" :key="item.label"><button v-if="item.role" type="button" :disabled="locked" @click="role = item.role!">{{ item.label }}</button><span v-else>{{ item.label }}</span></li></ul>
      <footer><button type="button" :disabled="locked" @click="reset(); emit('clear')">清空</button><button type="submit" class="save" :disabled="!valid">{{ locked ? '正在保存…' : '保存本次进攻' }}</button></footer>
    </form>
  </section>
</template>
<style scoped>
.complete-play-panel{padding:16px;border:1px solid var(--line,#d7dde2);border-radius:14px;background:var(--surface,#fff);color:var(--text,#202a33)}
header,footer,.choices,.roles,.chips{display:flex;gap:8px;align-items:center;flex-wrap:wrap}header,footer{justify-content:space-between}h2{font-size:18px;margin:0}form{display:grid;gap:10px;margin-top:10px}fieldset{border:0;padding:0;margin:0;min-width:0}legend{font-size:12px;margin-bottom:6px;color:#566573}button,input{font:inherit}button{min-height:36px;padding:6px 10px;border:1px solid #cdd5dc;border-radius:8px;background:#f8fafb;color:inherit;cursor:pointer}button[aria-pressed=true]{background:#e4f1fa;border-color:#3685b6;color:#15577d}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible{outline:2px solid #3685b6;outline-offset:2px}.actions{margin-top:12px}.actions button{flex:1;font-weight:600}.roles{margin-bottom:6px}.roles button{font-size:12px}.chips{gap:5px}.chips button{font-size:12px;min-height:32px;padding:4px 8px}.stamp,.hint{font-size:12px;color:#63717d;margin:0}.yard-ending{display:grid;grid-template-columns:minmax(130px,1fr) 1fr;gap:12px}.keypad{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin-top:6px}.keypad button{padding:4px;min-height:32px}.endings{display:grid;grid-template-columns:1fr 1fr}label{display:grid;gap:4px;font-size:13px}input:not([type=checkbox]){box-sizing:border-box;width:100%;min-height:36px;border:1px solid #cdd5dc;border-radius:6px;padding:6px 8px}.check{display:flex;align-items:center;gap:7px}.context-warning{padding:10px;background:#fff4dc;border:1px solid #e6c06e;border-radius:8px;display:grid;gap:6px}.context-warning p{margin:0}.preview{font-size:13px;padding:8px;background:#f0f5f8;border-radius:6px;margin:0}details{font-size:12px;color:#566573}.save{flex:1;background:#155f87;color:white;font-weight:600}.missing-reasons{margin:0;padding-left:20px;font-size:12px;color:#86551a}.missing-reasons button{min-height:28px;padding:2px 5px;color:inherit}.error-text{color:#a02929;margin:0;font-size:13px}@media(max-width:420px){.yard-ending{grid-template-columns:1fr}.complete-play-panel{padding:12px}.roles button{flex:1}}
</style>
