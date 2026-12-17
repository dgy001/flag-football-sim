<script setup lang="ts">
import { computed } from 'vue'
import type { Match, Snapshot } from '../domain/types'
import { periodLabel } from '../domain/rules'
import { matchStatusLabel } from './match-presentation'
import { hasUnprovidedPeriods, scoreBreakdown } from '../services/score-breakdown'
const props = defineProps<{ match: Match; state: Snapshot; homeName: string; awayName: string; clock: string; seconds: number }>()
const parts = computed(() => scoreBreakdown(props.match, props.state))
const hasExtra = computed(() => [props.match.home, props.match.away].some(id => (parts.value.overtime[id] ?? 0) !== 0 || (parts.value.unassigned[id] ?? 0) !== 0))
</script>
<template>
<section class="official-score">
  <div class="official-phase"><span>{{ periodLabel(match.rules, state.period) }}</span><span class="status">{{ matchStatusLabel(match, state) }}</span></div>
  <div class="official-scoreline"><div><span>{{ homeName }}</span><strong>{{ state.teams[match.home]?.score ?? 0 }}</strong></div><span class="score-colon">:</span><div><span>{{ awayName }}</span><strong>{{ state.teams[match.away]?.score ?? 0 }}</strong></div></div>
  <div class="gender-scores" aria-label="男女队比分">
    <p><span>男队</span><b>{{ hasUnprovidedPeriods(match, match.home) ? '未提供' : (parts.male[match.home] ?? 0) }} : {{ hasUnprovidedPeriods(match, match.away) ? '未提供' : (parts.male[match.away] ?? 0) }}</b></p>
    <p><span>女队</span><b>{{ hasUnprovidedPeriods(match, match.home) ? '未提供' : (parts.female[match.home] ?? 0) }} : {{ hasUnprovidedPeriods(match, match.away) ? '未提供' : (parts.female[match.away] ?? 0) }}</b></p>
    <p v-if="hasExtra"><span>加时 / 裁定</span><b>{{ (parts.overtime[match.home] ?? 0) + (parts.unassigned[match.home] ?? 0) }} : {{ (parts.overtime[match.away] ?? 0) + (parts.unassigned[match.away] ?? 0) }}</b></p>
  </div>
  <div role="timer" aria-label="比赛剩余时间" class="official-time" :class="{ warning: seconds <= 120 && state.period >= 4 }">{{ clock }}</div>
  <p v-if="seconds > 0 && seconds <= 120 && state.period >= 4" class="clock-guidance">最后两分钟 · 按裁判指令停表</p>
  <p v-else class="clock-guidance">按裁判指令停表</p>
  <p class="official-possession">{{ state.possession ? (state.possession === match.home ? homeName : awayName) + ' 进攻' : '尚未指定进攻方' }}<span>第 {{ state.drive }} 轮进攻</span></p>
  <slot />
</section>
</template>
