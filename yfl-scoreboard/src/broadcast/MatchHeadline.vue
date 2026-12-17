<script setup lang="ts">
import { computed } from 'vue'
import type { Match, Snapshot } from '../domain/types'
import { snapshot } from '../domain/reducer'
import { displayClock } from '../services/event-display'
import type { Moment, Athlete } from './players'
import { jersey } from './players'

const props = defineProps<{
  match: Match
  state: Snapshot
  sides: { id: string; name: string; score: number; players: Athlete[] }[]
  moment?: Moment
  before: boolean
  finished: boolean
  date: string
  status: string
  clock: string
  scoreCue: { teamId: string; points: number } | null
  hero?: boolean
}>()

const winning = computed(() =>
  props.sides[0]!.score >= props.sides[1]!.score ? props.sides[0]! : props.sides[1]!,
)
const gap = computed(() => Math.abs(props.sides[0]!.score - props.sides[1]!.score))
const forfeited = computed(() => props.match.events.some((e) => !e.voided && e.type === 'forfeit'))
const play = computed(() => {
  const m = props.moment
  if (props.before || forfeited.value || !m) return
  if (props.scoreCue && m.event.id !== props.match.events.at(-1)?.id) return
  return m
})
const featuredPlayer = computed(() =>
  props.sides.flatMap((s) => s.players).find((p) => p.id === play.value?.actorId),
)
const owner = computed(() => props.sides.find((t) => t.id === props.scoreCue?.teamId))
const phase = computed(() => (props.before ? '赛前对阵' : props.finished ? '终场赛果' : '场上比分'))
const title = computed(() => {
  if (play.value) return play.value.name
  if (props.scoreCue && owner.value) return owner.value.name
  if (props.before) return props.match.label || '即将开赛'
  return gap.value ? winning.value.name : '双方战平'
})
const call = computed(() => {
  if (play.value) return play.value.action
  if (props.scoreCue) return '达阵得分'
  if (props.before) return props.status === '延期' ? '比赛延期' : '等待开赛'
  if (forfeited.value) return '弃赛裁定'
  if (!gap.value) return props.finished ? '终场平局' : '比赛进行中'
  if (props.state.status !== '已确认') return '分领先'
  return gap.value <= 3 ? '分险胜' : '分胜出'
})
const showGap = computed(
  () => !play.value && !props.scoreCue && !props.before && !forfeited.value && gap.value > 0,
)
const quarter = computed(() => {
  const q = play.value?.event.period
  if (!q) return ''
  return q > 4 ? '加时 ' + (q - 4) : '第' + (['一', '二', '三', '四'][q - 1] ?? q) + '节'
})
const credit = computed(() => {
  const m = play.value
  if (!m) return ''
  return m.detail.startsWith('传球队员 · ') ? m.detail.slice('传球队员 · '.length) + ' 传球' : m.detail
})
const change = computed(() => {
  const e = play.value?.event
  if (!e || !(e.touchdown || e.defensiveTouchdown || e.type === 'score' || e.type === 'conversion')) return
  const scoring = props.match.events.filter(
    (v) =>
      !v.voided &&
      (v.touchdown ||
        v.defensiveTouchdown ||
        ['score', 'correction', 'conversion', 'forfeit'].includes(v.type)),
  )
  if (
    scoring.some(
      (v, i) =>
        v.totalOnly ||
        v.backfillReason ||
        (i > 0 &&
          (v.period < scoring[i - 1]!.period ||
            (v.period === scoring[i - 1]!.period && v.remaining > scoring[i - 1]!.remaining))),
    )
  )
    return
  const i = props.match.events.findIndex((v) => v.id === e.id)
  if (i < 0) return
  const scoresAt = (n: number) => {
    const teams = snapshot({ ...props.match, events: props.match.events.slice(0, n) }).teams
    return props.sides.map((t) => teams[t.id]?.score ?? 0).join('–')
  }
  const before = scoresAt(i)
  const after = scoresAt(i + 1)
  return before !== after ? { before, after } : undefined
})
</script>

<template>
  <section
    class="story broadcast-card"
    :class="{ 'story-play': play, 'story-cue': scoreCue, 'story-hero': hero }"
    aria-label="比赛焦点"
  >
    <div
      class="story-image"
      :class="
        play && ['接球达阵', '传出达阵', '完成抄截', '抄截回攻达阵'].includes(play.action)
          ? 'catch-image'
          : 'flag-image'
      "
      aria-hidden="true"
    ></div>
    <div class="story-copy">
      <div class="story-slug">
        <i></i>
        <b>{{ play ? '关键回合 · SPOTLIGHT' : phase }}</b>
        <span v-if="play">
          {{ quarter }} <time>{{ displayClock(play.event.remaining).padStart(5, '0') }}</time>
        </span>
        <span v-else-if="date"><time>{{ date }}</time></span>
      </div>
      <div class="story-title" :class="{ compact: title.length > 5, extended: title.length > 10 }">
        <h1>{{ title }}</h1>
        <small v-if="featuredPlayer && jersey(featuredPlayer) !== undefined">#{{ jersey(featuredPlayer) }}</small>
      </div>
      <h2 class="story-action" :class="{ compact: call.length > 6 }">
        <strong v-if="play?.yards !== undefined">{{ play.yards }}</strong>
        <span v-if="play?.yards !== undefined" class="action-unit">码</span>
        <strong v-else-if="showGap">{{ gap }}</strong>
        <span>{{ call }}</span>
      </h2>
      <div class="story-credit">
        <span v-if="play">{{ play.team }}</span>
        <strong v-if="credit">{{ credit }}</strong>
        <span v-if="change" class="score-trace">
          本档比分 <b>{{ change.before }}</b><i aria-label="变为">→</i><b>{{ change.after }}</b>
        </span>
        <span v-if="!play && before">单节 {{ clock }}</span>
        <span v-else-if="!play && state.status === '待确认'">赛果待确认</span>
        <span v-else-if="!play && finished && match.events.some((e) => !e.voided && e.totalOnly)">
          本场档案仅收录终场比分
        </span>
      </div>
    </div>
  </section>
</template>
