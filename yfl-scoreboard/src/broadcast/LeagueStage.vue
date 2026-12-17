<script setup lang="ts">
import { computed } from 'vue'
import { snapshot } from '../domain/reducer'
import type { Database, Match } from '../domain/types'
import RankTable from './RankTable.vue'

const props = defineProps<{
  db: Database
  match: Match
}>()

const teamName = (id: string) => props.db.teams.find((t) => t.id === id)?.name ?? '对阵待定'

const fixtures = computed(() =>
  props.db.matches
    .filter((m) => !m.demo && m.stage !== '模拟赛')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6)
    .map((m) => {
      const s = snapshot(m)
      return {
        id: m.id,
        stage: m.stage,
        label: m.label,
        date: m.date ? m.date.slice(5, 16).replace('T', ' ') : '待定',
        home: teamName(m.home),
        away: teamName(m.away),
        status: s.status,
        score:
          s.status === '未开始' || s.status === '延期'
            ? 'VS'
            : `${s.teams[m.home]?.score ?? 0} : ${s.teams[m.away]?.score ?? 0}`,
      }
    }),
)
</script>

<template>
  <section class="league-stage" aria-label="小组积分与赛程">
    <div class="league-groups">
      <div v-for="g in ['A', 'B'] as const" :key="g" class="broadcast-card league-card">
        <RankTable :db="db" :group="g" :home="match.home" :away="match.away" />
      </div>
    </div>

    <article class="broadcast-card league-fixtures">
      <header class="card-head">
        <div class="head-title">
          <i class="accent-slash" aria-hidden="true"></i>
          <div>
            <small>TOURNAMENT SCHEDULE</small>
            <h2>联赛赛程与战况一览</h2>
          </div>
        </div>
        <span class="head-unit">2026 YFL 正式赛程</span>
      </header>

      <div class="fixture-cards">
        <div v-for="f in fixtures" :key="f.id" class="fixture-pill" :class="{ active: f.id === match.id }">
          <div class="fixture-meta">
            <span>{{ f.stage }} · {{ f.label }}</span>
            <time>{{ f.date }}</time>
          </div>
          <div class="fixture-teams">
            <strong>{{ f.home }}</strong>
            <b class="fixture-score">{{ f.score }}</b>
            <strong>{{ f.away }}</strong>
          </div>
          <em class="fixture-status">{{ f.status }}</em>
        </div>
      </div>
    </article>
  </section>
</template>
