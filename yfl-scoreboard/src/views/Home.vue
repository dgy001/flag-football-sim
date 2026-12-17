<script setup lang="ts">
import { computed, ref } from 'vue'
import { IconArrowUpRight } from '@tabler/icons-vue'
import { store, teamName } from '../store'
import { snapshot } from '../domain/reducer'
import Standings from '../components/Standings.vue'
import '../styles/referee.css'
const filter = ref('全部')
const matches = computed(() => store.db.matches.filter(match => !match.demo && match.stage !== '模拟赛').slice().sort((a, b) => a.date.localeCompare(b.date)))
const filtered = computed(() => matches.value.filter(match => filter.value === '全部' || match.stage === filter.value).map(match => ({ match, state: snapshot(match) })))
function date(value: string) {
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? '时间待定' : time.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', weekday: 'short' })
}
function time(value: string) {
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? '待定' : time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}
</script>

<template>
  <main class="page home match-records">
    <div class="page-heading"><div><p class="eyebrow">YFL 2026 · 正式比赛</p><h1>比赛与记录</h1><p class="muted">按赛程查找比赛，查看记录与赛果。</p></div><RouterLink class="button quiet" to="/">裁判工作台 <IconArrowUpRight :size="17" /></RouterLink></div>
    <section class="schedule" aria-labelledby="schedule-title">
      <div class="section-title"><h2 id="schedule-title">比赛日程</h2><div class="segmented" aria-label="筛选比赛阶段"><button v-for="stage in ['全部', '小组赛', '半决赛', '决赛']" :key="stage" :class="{ selected: filter === stage }" :aria-pressed="filter === stage" @click="filter = stage">{{ stage }}</button></div></div>
      <RouterLink v-for="{ match, state } in filtered" :key="match.id" :to="`/matches/${encodeURIComponent(match.id)}`" class="schedule-row"><div class="schedule-date">{{ date(match.date) }}<small>{{ time(match.date) }}</small></div><span class="schedule-stage">{{ match.stage }}<small>{{ match.label }}</small></span><div class="schedule-teams"><strong>{{ teamName(match.home) }}</strong><span>{{ state.status === '未开始' || state.status === '延期' ? 'vs' : `${state.teams[match.home]?.score ?? 0} : ${state.teams[match.away]?.score ?? 0}` }}</span><strong>{{ teamName(match.away) }}</strong></div><span class="muted tiny">{{ state.status }}</span><IconArrowUpRight :size="17" /></RouterLink>
      <p v-if="!filtered.length" class="empty">暂无符合条件的比赛。</p>
    </section>
    <details class="records-standings"><summary>小组积分 <span class="muted tiny">展开查看 A / B 组</span></summary><div class="standings-grid"><Standings group="A" /><Standings group="B" /></div></details>
  </main>
</template>
