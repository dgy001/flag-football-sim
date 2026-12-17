<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import type { Player, Play, Rules, ConversionKind } from '../domain/types'
import { actionPayload, recommendedActions } from '../domain/official-actions'
import type { Action } from '../domain/official-actions'

const props = defineProps<{ player: Player | null; teammates: Player[]; opponents: Player[]; bench: Player[]; possession: string; rules: Rules; busy: boolean; error: string; enabled: boolean; forcedAction: Action | null; picked: Player | null; teamOnly?: boolean }>()
const emit = defineEmits<{ submit: [payload: Partial<Play>]; clear: []; target: [ids: string[], label: string] }>()
const mode = ref<Action | null>(null)
const more = ref(false)
const stage = ref(1)
const method = ref<'' | 'run' | 'receive'>('')
const stale = ref(false)
const pickField = ref<'targetId' | 'defenderId' | 'playerId' | null>(null)
const emptyDraft = () => ({ targetId: '', defenderId: '', playerId: '', result: '' as '' | NonNullable<Play['result']>, yards: '' as number | '', touchdown: false, defensiveTouchdown: false, turnover: false, endDrive: false, points: '' as number | '', scoreKind: '' as '' | NonNullable<Play['scoreKind']>, conversionKind: '' as ''|ConversionKind, conversionOutcome:'', scoreId:'', note: '' })
const draft = reactive(emptyDraft())
const labels: Record<Action, string> = { pass: '传球', receive: '接球', run: '跑球', touchdown: '得分 / 达阵', flag: '拉旗', interception: '拦截', score: '附加 / 特殊得分', substitution: '换人' }
const recommendations = computed(() => props.player ? recommendedActions(props.player, props.possession) : [])
const offense = computed(() => !props.possession || props.possession === props.player?.teamId)
const passing = computed(() => mode.value === 'pass' || mode.value === 'receive' || (mode.value === 'touchdown' && method.value === 'receive'))
const receiving = computed(() => mode.value === 'receive' || (mode.value === 'touchdown' && method.value === 'receive'))
const resultOptions = [{ value: 'complete', label: '成功接球' }, { value: 'incomplete', label: '未完成' }, { value: 'intercepted', label: '被拦截' }] as const
const candidates = computed(() => props.teammates.filter(p => p.id !== props.player?.id).slice().sort((a, b) => Number(b.positions.includes('WR') || b.positions.includes('RB')) - Number(a.positions.includes('WR') || a.positions.includes('RB'))))
function hasDraft(): boolean { return mode.value !== null }
function reset() {
  mode.value = null; stage.value = 1; method.value = ''; more.value = false; stale.value = false; pickField.value = null
  Object.assign(draft, emptyDraft())
  emit('target', [], '')
}
function choose(action: Action) { reset(); mode.value = action }
const context = computed(() => JSON.stringify({ player: props.player, possession: props.possession, teammates: props.teammates, opponents: props.opponents, bench: props.bench, rules: props.rules, teamOnly: !!props.teamOnly, forcedAction: props.forcedAction }))
watch(context, () => {
  if (hasDraft()) { stale.value = true; pickField.value = null; emit('target', [], '') }
  else if (props.forcedAction) choose(props.forcedAction)
}, { flush: 'sync' })
if (props.forcedAction) choose(props.forcedAction)
watch(() => props.picked, p => {
  if (p && pickField.value && !stale.value) { draft[pickField.value] = p.id; pickField.value = null; emit('target', [], '') }
})
function pick(field: 'targetId' | 'defenderId' | 'playerId', players: Player[], label: string) {
  if (stale.value) return
  pickField.value = field; emit('target', players.map(p => p.id), label)
}
watch(() => draft.result, () => { draft.defenderId = ''; draft.defensiveTouchdown = false; draft.touchdown = false; pickField.value = null; emit('target', [], '') }, { flush: 'sync' })
watch(() => draft.touchdown, value => { if (value) draft.defenderId = '' }, { flush: 'sync' })
function playerLabel(id: string) {
  const p = [...props.teammates, ...props.opponents, ...props.bench].find(p => p.id === id)
  return p ? `#${p.number} ${p.name}` : '未选择'
}
const passingValid = computed(() => {
  if (!resultOptions.some(r => r.value === draft.result)) return false
  if ((receiving.value || mode.value === 'touchdown') && draft.result !== 'complete') return false
  if (receiving.value && !candidates.value.some(p => p.id === draft.playerId)) return false
  if (!receiving.value && draft.result === 'complete' && !candidates.value.some(p => p.id === draft.targetId)) return false
  return draft.result !== 'intercepted' || props.teamOnly || props.opponents.some(p => p.id === draft.defenderId)
})
const needsConversionReceiver = computed(() => mode.value === 'score' && draft.scoreKind === 'extra' && draft.conversionKind === 'pass' && draft.conversionOutcome === 'success' && !!props.rules.confirmations?.conversionStats)
const ready = computed(() => !!props.player && !!mode.value && !stale.value && !props.busy && props.enabled)
const needsYards = computed(() => mode.value === 'run' || (mode.value === 'touchdown' && method.value !== '') || (passing.value && draft.result === 'complete'))
const valid = computed(() => {
  if (!ready.value || !mode.value) return false
  if (needsConversionReceiver.value && !candidates.value.some(p => p.id === draft.targetId)) return false
  if (mode.value === 'touchdown' && !method.value) return false
  if (passing.value && !passingValid.value) return false
  if (needsYards.value && (typeof draft.yards !== 'number' || !Number.isFinite(draft.yards) || draft.yards < -120 || draft.yards > 120)) return false
  if ((mode.value === 'flag' || mode.value === 'interception') && !props.teamOnly && !props.opponents.some(p => p.id === draft.targetId)) return false
  if (mode.value === 'substitution' && !props.bench.some(p => p.id === draft.targetId)) return false
  if (mode.value === 'score') { if (!['extra','safety','other'].includes(draft.scoreKind)) return false; if(draft.scoreKind==='extra'&&(!draft.conversionKind||!['success','failure'].includes(draft.conversionOutcome)))return false; if(!(draft.scoreKind==='extra'&&draft.conversionOutcome==='failure')&&(typeof draft.points!=='number'||!Number.isInteger(draft.points)||draft.points<=0||draft.points>24))return false }
  return true
})
const canProceed = computed(() => ready.value && (passing.value && stage.value === 1 ? passingValid.value : valid.value))
function scoreChanged() {
  draft.points = draft.scoreKind === 'safety' ? props.rules.confirmations?.safetyPoints ?? '' : ''; draft.conversionKind=''; draft.conversionOutcome=''
}
const extrasSummary = computed(() => [draft.note ? '已填备注' : '', !props.teamOnly && draft.endDrive ? '结束本轮进攻' : '', !props.teamOnly && draft.turnover ? '球权转换' : ''].filter(Boolean).join(' · '))
const preview = computed(() => {
  if (!props.player || !mode.value) return ''
  const yards = draft.yards === '' ? '码数待填' : `推进 ${draft.yards} 码`
  const touchdown = mode.value === 'touchdown' || draft.touchdown ? ` · 达阵 +${props.rules.touchdown} 分` : ''
  const flag = !props.teamOnly && draft.defenderId ? ` · ${playerLabel(draft.defenderId)} 拉旗` : ''
  if (passing.value) {
    if (!draft.result) return ''
    if (draft.result === 'complete') return `${receiving.value ? playerLabel(draft.playerId) : playerLabel(props.player.id)} → ${receiving.value ? playerLabel(props.player.id) : playerLabel(draft.targetId)} · ${yards}${touchdown}${flag}`
    return `${playerLabel(props.player.id)} · ${draft.result === 'intercepted' ? '传球被拦截' : '传球未完成'}${!props.teamOnly && draft.defensiveTouchdown ? ` · 对方回攻达阵 +${props.rules.touchdown} 分` : ''}`
  }
  if (mode.value === 'run' || mode.value === 'touchdown') return mode.value === 'touchdown' && !method.value ? '' : `${playerLabel(props.player.id)} · 跑球 · ${yards}${touchdown}${flag}`
  if (mode.value === 'score') return draft.scoreKind ? `${draft.scoreKind === 'extra' ? '附加得分' : draft.scoreKind === 'safety' ? '安全分' : '其他得分'} · ${draft.points === '' ? '分值待填' : '+' + draft.points + ' 分'}` : ''
  if (mode.value === 'flag' || mode.value === 'interception') return `${playerLabel(props.player.id)} · ${labels[mode.value]}${draft.defensiveTouchdown ? ` · 回攻达阵 +${props.rules.touchdown} 分` : ''}`
  return `换下 ${playerLabel(props.player.id)} → 换上 ${playerLabel(draft.targetId)}`
})
function submit() {
  if (!valid.value || !props.player || !mode.value) return
  const values: Partial<Play> = { note: draft.note, ...(draft.scoreId.trim()?{scoreId:draft.scoreId.trim()}:{}) }
  if (passing.value) {
    const result = draft.result
    if (result !== 'complete' && result !== 'incomplete' && result !== 'intercepted') return
    values.result = result
    values.yards = result === 'complete' && typeof draft.yards === 'number' ? draft.yards : 0
    values.touchdown = result === 'complete' && (draft.touchdown || mode.value === 'touchdown')
    if (receiving.value) { values.playerId = draft.playerId; values.targetId = props.player.id }
    else if (result === 'complete' && draft.targetId) values.targetId = draft.targetId
    if (!props.teamOnly && draft.defenderId) values.defenderId = draft.defenderId
    if (!props.teamOnly && result === 'intercepted') values.defensiveTouchdown = draft.defensiveTouchdown
  } else if (mode.value === 'run' || mode.value === 'touchdown') {
    if (typeof draft.yards !== 'number') return
    values.yards = draft.yards; values.touchdown = draft.touchdown || mode.value === 'touchdown'
    if (!props.teamOnly && draft.defenderId) values.defenderId = draft.defenderId
  } else if (['flag', 'interception', 'substitution'].includes(mode.value)) {
    if (draft.targetId && (!props.teamOnly || mode.value === 'substitution')) values.targetId = draft.targetId
    if (mode.value === 'interception') values.defensiveTouchdown = draft.defensiveTouchdown
  } else if (mode.value === 'score') {
    if (!draft.scoreKind) return
    if(draft.scoreKind==='extra'){emit('submit',{...values,type:'conversion',teamId:props.player.teamId,playerId:props.player.id,...(needsConversionReceiver.value?{targetId:draft.targetId}:{}),conversionKind:draft.conversionKind as ConversionKind,conversionSuccess:draft.conversionOutcome==='success',points:draft.conversionOutcome==='failure'?0:Number(draft.points),countStats:props.rules.confirmations?.conversionStats??false});return}
    if(typeof draft.points!=='number')return
    values.points = draft.points; values.scoreKind = draft.scoreKind
  }
  if (!props.teamOnly && ['pass', 'receive', 'run', 'touchdown', 'flag'].includes(mode.value)) { values.turnover = draft.turnover; values.endDrive = draft.endDrive }
  if (mode.value === 'touchdown') {
    if (!method.value) return
    emit('submit', actionPayload(mode.value, props.player, values, method.value))
  } else emit('submit', actionPayload(mode.value, props.player, values))
}
function advanceOrSubmit() { if (!canProceed.value) return; if (passing.value && stage.value === 1) stage.value = 2; else submit() }
const panelRoot = ref<HTMLElement | null>(null)
function cancel() {
  if (pickField.value) { pickField.value = null; emit('target', [], '') }
  else if (hasDraft()) reset()
  else emit('clear')
  void nextTick(() => panelRoot.value?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }))
}
defineExpose({ hasDraft, cancel, reset })
function key(e: KeyboardEvent) { if (e.key === 'Escape' && !e.isComposing && !e.repeat) { e.preventDefault(); e.stopPropagation(); cancel() } }
</script>
<template>
<section ref="panelRoot" class="player-action-panel" aria-label="球员操作区" @keydown="key">
  <p v-if="stale" class="notice" role="alert">比赛状态已变，请重新填写。原内容已保留。<button type="button" @click="reset">重置草稿</button></p>
  <template v-if="player">
    <header class="action-player-header"><div><span class="action-kicker">{{ mode ? labels[mode] : '已选球员' }}</span><h2>#{{ player.number }} {{ player.name }} <small>{{ player.positions.join(' / ') }}</small></h2></div><button type="button" @click="reset(); $emit('clear')">取消选择</button></header>
    <p v-if="!enabled" class="notice">{{ busy?'正在保存…':!possession?'请先指定进攻方。':'暂时无法记录，请检查比赛状态或网络。' }}</p>
    <template v-if="!mode">
      <div class="recommended-actions"><button v-for="a in recommendations" :key="a" :disabled="!enabled" @click="choose(a)">{{ labels[a] }}</button></div>
      <button class="more-actions" :disabled="!enabled" @click="more = !more">{{ more ? '收起动作' : '更多动作' }}</button>
      <div v-if="more" class="extra-actions"><button v-for="a in (offense ? (['pass', 'receive', 'run', 'touchdown', 'score', 'substitution'] as Action[]) : (['flag', 'interception', 'score', 'substitution'] as Action[]))" :key="a" @click="choose(a)">{{ labels[a] }}</button></div>
    </template>
    <form v-else @submit.prevent="advanceOrSubmit">
      <div class="action-flow-header"><button type="button" @click="stage === 2 ? stage = 1 : reset()">← {{ stage === 2 ? '上一步' : '更换动作' }}</button><span>{{ passing ? '步骤 ' + stage + ' / 2' : '动作详情' }}</span></div>
      <template v-if="mode === 'touchdown'"><label>实际得分方式<select v-model="method" required><option value="">请选择得分方式</option><option value="run">持球跑球达阵</option><option value="receive">接球达阵（关联传球者）</option></select></label><p class="muted tiny">达阵 +{{ rules.touchdown }} 分</p></template>
      <template v-if="passing && stage === 1">
        <label v-if="receiving">传球者<select v-model="draft.playerId" required><option value="">选择本队场上球员</option><option v-for="p in candidates" :key="p.id" :value="p.id">#{{ p.number }} {{ p.name }} · {{ p.positions.join('/') }}</option></select><button type="button" class="pick-roster" @click="pick('playerId', candidates, '请选择传球者')">从两侧名单点选传球者</button></label>
        <label v-else>传球给谁<select v-model="draft.targetId" :required="draft.result === 'complete'"><option value="">未指定目标</option><option v-for="p in candidates" :key="p.id" :value="p.id">#{{ p.number }} {{ p.name }} · {{ p.positions.join('/') }}</option></select><button type="button" class="pick-roster" @click="pick('targetId', candidates, '请选择接球目标')">从两侧名单点选接球人</button></label>
        <fieldset><legend>传球结果</legend><div class="result-choices"><button v-for="r in resultOptions" :key="r.value" type="button" :class="{ selected: draft.result === r.value }" :disabled="(receiving || mode === 'touchdown') && r.value !== 'complete'" @click="draft.result = r.value">{{ r.label }}</button></div></fieldset>
        <label v-if="draft.result === 'intercepted' && !teamOnly">拦截球员<select v-model="draft.defenderId" required><option value="">选择对方场上球员</option><option v-for="p in opponents" :key="p.id" :value="p.id">#{{ p.number }} {{ p.name }}</option></select><button type="button" class="pick-roster" @click="pick('defenderId', opponents, '请选择拦截球员')">从对方名单点选</button></label>
      </template>
      <template v-if="!passing || stage === 2">
        <template v-if="needsYards"><label>推进码数<input v-model.number="draft.yards" type="number" min="-120" max="120" required inputmode="numeric"></label><label v-if="mode !== 'touchdown'" class="check"><input v-model="draft.touchdown" type="checkbox">本次达阵 · {{ rules.touchdown }} 分</label><label v-if="!teamOnly && !draft.touchdown && mode !== 'touchdown'">关联拉旗（可选）<select v-model="draft.defenderId"><option value="">不关联</option><option v-for="p in opponents" :key="p.id" :value="p.id">#{{ p.number }} {{ p.name }}</option></select></label></template>
        <label v-if="!teamOnly && (mode === 'flag' || mode === 'interception')">{{ mode === 'flag' ? '被拉旗的持球人' : '被拦截的传球者' }}<select v-model="draft.targetId" required><option value="">选择对方场上球员</option><option v-for="p in opponents" :key="p.id" :value="p.id">#{{ p.number }} {{ p.name }}</option></select><button type="button" class="pick-roster" @click="pick('targetId', opponents, mode === 'flag' ? '请选择被拉旗球员' : '请选择被拦截传球者')">从对方名单点选</button></label>
        <label v-if="mode === 'interception' || (!teamOnly && passing && draft.result === 'intercepted')" class="check"><input v-model="draft.defensiveTouchdown" type="checkbox">拦截回攻达阵 · {{ rules.touchdown }} 分</label>
        <label v-if="mode === 'substitution'">换上替补<select v-model="draft.targetId" required><option value="">选择本节替补球员</option><option v-for="p in bench" :key="p.id" :value="p.id">#{{ p.number }} {{ p.name }} · {{ p.positions.join('/') }}</option></select></label>
        <template v-if="mode === 'score'"><label>得分类型<select v-model="draft.scoreKind" required @change="scoreChanged"><option value="">请选择得分类型</option><option v-if="offense" value="extra">附加得分</option><option value="safety">安全分（请确认规则）</option><option v-if="offense" value="other">其他规则认可得分</option></select></label><template v-if="draft.scoreKind==='extra'"><label>附加档方式<select v-model="draft.conversionKind" required><option value="">选择方式</option><option value="pass">传球达阵</option><option value="run">跑球达阵</option><option value="interception-return">拦截回攻达阵</option><option value="safety">安全分</option><option value="kick">踢球</option><option value="other">其他</option></select></label><label>附加档结果<select v-model="draft.conversionOutcome" required><option value="">选择结果</option><option value="success">成功</option><option value="failure">失败</option></select></label></template><label v-if="draft.scoreKind!=='extra'||draft.conversionOutcome!=='failure'">裁判确认分值<input v-model.number="draft.points" type="number" min="1" max="24" required></label></template>
        <label v-if="needsConversionReceiver">成功传球接球者<select v-model="draft.targetId" required aria-label="附加档接球者"><option value="">选择本队场上接球者</option><option v-for="p in candidates" :key="p.id" :value="p.id">#{{ p.number }} {{ p.name }}</option></select><button type="button" @click="pick('targetId', candidates, '请选择附加档接球者')">从名单点选接球者</button></label>
        <p v-if="mode === 'flag'" class="muted tiny">已随传球或跑球记录的拉旗，无需再记。球权需手动切换。</p>
        <details><summary>备注{{ !teamOnly && ['pass', 'receive', 'run', 'touchdown', 'flag'].includes(mode) ? ' / 回合设置' : '' }}（可选）{{ extrasSummary ? ' · ' + extrasSummary : '' }}</summary><template v-if="!teamOnly && ['pass', 'receive', 'run', 'touchdown', 'flag'].includes(mode)"><label class="check"><input v-model="draft.endDrive" type="checkbox">结束本轮进攻</label><label class="check"><input v-model="draft.turnover" type="checkbox">发生球权转换</label></template><label>备注（可选）<input v-model="draft.note" maxlength="300"></label><label>同一次得分编号（可选，防重复）<input v-model="draft.scoreId" maxlength="80" placeholder="双方记录同一次得分时使用相同编号"></label></details>
      </template>
      <p v-if="preview" class="action-preview">{{ preview }}</p>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button class="button primary full" :disabled="!canProceed">{{ busy ? '正在保存…' : passing && stage === 1 ? (needsYards ? '下一步：填写码数' : '下一步：确认记录') : mode === 'substitution' ? '确认换人' : '确认记录' }}</button>
    </form>
  </template>
  <div v-else class="action-empty"><span>球员操作</span><h2>点击球员，开始记录</h2></div>
</section>
</template>
