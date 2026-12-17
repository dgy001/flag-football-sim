<script setup lang="ts">
import { computed, ref } from 'vue'
import { IconArrowRight, IconArrowUpRight } from '@tabler/icons-vue'
import { snapshot } from '../domain/reducer'
import type { Match } from '../domain/types'
import { store, teamName } from '../store'
import '../styles/referee.css'

const selectedId = ref('')
// The score page stores a match ID here. An unavailable browser store must not block entry.
function readLastMatch() {
  try { return localStorage.getItem('yfl-last-match') ?? '' } catch { return '' }
}
const lastId = readLastMatch()
const isDemo = (match: Match) => !!match.demo || match.stage === '模拟赛'
const ended = (match: Match) => {
  const state = snapshot(match)
  return !!state.endedAt || state.status === '待确认' || state.status === '已确认'
}
const hasTeams = (match: Match) => match.home !== match.away && [match.home, match.away].every(id => store.db.teams.some(team => team.id === id))
const formalMatches = computed(() => store.db.matches.filter(match => !isDemo(match) && !ended(match)))
const lastMatch = computed(() => store.db.matches.find(match => match.id === lastId))
const recentFormal = computed(() => {
  const match = lastMatch.value
  return match && !isDemo(match) && !ended(match) && hasTeams(match) ? match : undefined
})
const recentDemo = computed(() => lastMatch.value && isDemo(lastMatch.value) ? lastMatch.value : undefined)
const demoMatch = computed(() => recentDemo.value ?? store.db.matches.find(isDemo))
const selectedMatch = computed(() => formalMatches.value.find(match => match.id === selectedId.value && hasTeams(match)))
const featured = computed(() => {
  const games = store.db.matches.filter(m=>!isDemo(m))
  return games.find(m=>['进行中','暂停','阶段结束'].includes(snapshot(m).status))
    ?? games.filter(ended).sort((a,b)=>b.date.localeCompare(a.date))[0]
    ?? games.find(hasTeams)
})
const scorePath = (match: Match) => `/matches/${encodeURIComponent(match.id)}/score`
const matchTitle = (match: Match) => `${teamName(match.home)} vs ${teamName(match.away)}`
function date(value: string) {
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? '时间待定' : time.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}
</script>

<template>
  <main class="page referee-page">
    <div class="page-heading">
      <div><p class="eyebrow">YFL 2026 · 本地记分</p><h1>裁判工作台</h1><p class="muted">选好比赛，核对名单，再进入记分台。</p></div>
      <div class="actions"><RouterLink v-if="featured" class="button quiet" :to="'/display/'+encodeURIComponent(featured.id)">赛事大屏 <IconArrowUpRight :size="17" /></RouterLink><RouterLink class="text-link" to="/matches">比赛与记录 <IconArrowUpRight :size="17" /></RouterLink></div>
    </div>

    <section v-if="recentFormal" class="panel referee-recent" aria-labelledby="recent-title">
      <div><p id="recent-title" class="eyebrow">最近操作 · 正式比赛</p><h2>{{ matchTitle(recentFormal) }}</h2><p class="muted">{{ recentFormal.stage }} · {{ recentFormal.label }} · {{ snapshot(recentFormal).status }}</p></div>
      <RouterLink :to="scorePath(recentFormal)" class="button primary" data-testid="resume-formal">继续记分 <IconArrowRight :size="17" /></RouterLink>
    </section>

    <section class="panel referee-selection" aria-labelledby="formal-title">
      <div class="section-title"><h2 id="formal-title">正式比赛</h2><span>进入后核对，不会自动开赛</span></div>
      <label for="referee-match">选择比赛
        <select id="referee-match" v-model="selectedId">
          <option value="" disabled>请选择一场正式比赛</option>
          <option v-for="match in formalMatches" :key="match.id" :value="match.id" :disabled="!hasTeams(match)">
            {{ date(match.date) }} · {{ match.stage }} {{ match.label }} · {{ matchTitle(match) }} · {{ hasTeams(match) ? snapshot(match).status : '对阵待定' }}
          </option>
        </select>
      </label>
      <div class="referee-selection-end">
        <p class="muted">正式比赛使用真实名单。已结束比赛请到“比赛与记录”核对。</p>
        <RouterLink v-if="selectedMatch" :to="scorePath(selectedMatch)" class="button primary" data-testid="enter-formal">进入记分台 <IconArrowRight :size="17" /></RouterLink>
        <button v-else class="button primary" disabled>进入记分台 <IconArrowRight :size="17" /></button>
      </div>
      <p v-if="!formalMatches.length" class="muted" role="status">暂无未结束的正式比赛。</p>
    </section>

    <div class="referee-tools">
      <section class="panel" aria-labelledby="roster-title"><p class="eyebrow">赛前准备</p><h2 id="roster-title">名单与设置</h2><p class="muted">录入真实球员、核对队伍与规则，完成赛前准备。</p><RouterLink to="/manage" class="button quiet">准备名单 <IconArrowRight :size="17" /></RouterLink></section>
      <section class="panel referee-practice" aria-labelledby="practice-title"><p class="eyebrow">独立练习</p><h2 id="practice-title">模拟练习</h2><p class="muted">使用演示名单熟悉记分流程，模拟赛不计入正式赛程与积分。</p><p v-if="recentDemo" class="referee-demo-note">最近操作的是模拟比赛：{{ matchTitle(recentDemo) }} · {{ snapshot(recentDemo).status }}</p><RouterLink v-if="demoMatch" :to="scorePath(demoMatch)" class="button quiet" data-testid="enter-demo">{{ recentDemo ? '继续模拟练习' : '进入模拟练习' }} <IconArrowUpRight :size="17" /></RouterLink><p v-else class="muted">暂无模拟比赛。</p></section>
    </div>
    <p class="referee-local-note muted">数据保存在当前浏览器。首次使用可先准备名单，或进入模拟练习。</p>
  </main>
</template>
