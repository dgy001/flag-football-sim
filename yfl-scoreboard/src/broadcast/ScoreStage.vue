<script setup lang="ts">
import { computed } from 'vue'
import { periodLabel } from '../domain/rules'
import type { Database, Match, Snapshot } from '../domain/types'
import type { QuarterSplitData } from './analytics'

const props = defineProps<{
  db: Database
  match: Match
  state: Snapshot
  sides: { id: string; name: string; score: number }[]
  before: boolean
  finished: boolean
  context: string
  clock: string
  status: string
  scoreCue: { teamId: string; points: number } | null
  quarterSplit: QuarterSplitData
}>()

const teamShort = (id: string, fallback: string) =>
  props.db.teams.find((t) => t.id === id)?.short || fallback.slice(0, 3)

const leadBadge = computed(() => {
  if (props.before) return '即将开赛'
  const a = props.sides[0]?.score ?? 0
  const b = props.sides[1]?.score ?? 0
  if (a === b) return props.finished ? '终场平局' : '双方战平'
  const leader = a > b ? props.sides[0]! : props.sides[1]!
  const short = teamShort(leader.id, leader.name)
  return `${short} +${Math.abs(a - b)}`
})
</script>

<template>
  <header class="score-rail" aria-label="比赛与比分">
    <div class="station">
      <div class="station-badge"><b>YFL</b></div>
      <div class="station-meta">
        <strong>云谷腰旗橄榄球联赛</strong>
        <small>{{ context }}</small>
      </div>
    </div>

    <div class="rail-match">
      <div v-for="(side, i) in sides" :key="side.id || i" class="rail-team" :class="i ? 'visitors' : 'hosts'">
        <div class="team-crest" aria-hidden="true">
          <span>{{ teamShort(side.id, side.name) }}</span>
        </div>
        <div class="rail-identity">
          <small>
            {{ i ? '客队 · AWAY' : '主队 · HOME' }}
            <span v-if="!before && !finished && side.id === state.possession" class="tv-possession">
              · 进攻方
            </span>
          </small>
          <h2>{{ side.name }}</h2>
        </div>
        <div v-if="!before" class="tv-digits" :class="{ long: Math.abs(side.score) > 99 }">
          <strong :key="side.score">{{ side.score }}</strong>
          <b v-if="scoreCue?.teamId === side.id" class="score-pop">+{{ scoreCue.points }}</b>
        </div>
      </div>

      <div class="rail-phase">
        <span class="phase-pill" :class="{ live: !before && !finished, final: finished }">
          {{
            before
              ? 'VS'
              : finished
                ? 'FINAL'
                : state.period > 4
                  ? 'OT' + (state.period - 4)
                  : 'Q' + state.period
          }}
        </span>
        <span class="hero-clock">{{
          before ? '赛前' : finished ? (state.status === '待确认' ? '待确认' : '终场') : clock
        }}</span>
        <em class="lead-chip">{{ leadBadge }}</em>
      </div>
    </div>

    <div v-if="!before" class="line-score" aria-label="分节与男女队得分">
      <table>
        <thead>
          <tr>
            <th scope="col">队</th>
            <th v-for="q in quarterSplit.quarters" :key="q.period" scope="col">
              {{ q.label }}<small>{{ q.gender }}</small>
            </th>
            <th scope="col" class="split-col">男</th>
            <th scope="col" class="split-col">女</th>
            <th scope="col" class="total-col">总</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(side, i) in sides" :key="side.id || i" :class="i ? 'visitors' : 'hosts'">
            <th scope="row"><i></i>{{ teamShort(side.id, side.name) }}</th>
            <td v-for="q in quarterSplit.quarters" :key="q.period">
              {{ !quarterSplit.hasPeriods || (!finished && q.period > state.period) ? '—' : i === 0 ? q.home : q.away }}
            </td>
            <td class="split-col">{{ quarterSplit.hasPeriods ? quarterSplit.male[i] : '—' }}</td>
            <td class="split-col">{{ quarterSplit.hasPeriods ? quarterSplit.female[i] : '—' }}</td>
            <td class="total-col">{{ side.score }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else class="rail-state">{{ periodLabel(match.rules, state.period) }} · {{ status }}</div>
  </header>
</template>
