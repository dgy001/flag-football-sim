<script setup lang="ts">
import { computed } from 'vue'
import { standings } from '../domain/standings'
import type { Database } from '../domain/types'

const props = defineProps<{ db: Database; group: 'A' | 'B'; home: string; away: string }>()
const rows = computed(() => standings(props.db, props.group))
</script>

<template>
  <section class="tv-panel tv-ranking">
    <header class="tv-panel-heading">
      <h2>{{ group }} 组积分榜</h2>
      <small>GROUP {{ group }} / STANDINGS</small>
    </header>
    <div class="rank-table-wrap" tabindex="0" role="region" :aria-label="`${group} 组积分榜`">
      <table>
        <thead>
          <tr>
            <th scope="col">排名 / 球队</th>
            <th scope="col">赛</th>
            <th scope="col">胜 / 负</th>
            <th scope="col">得 / 失</th>
            <th scope="col">净胜分</th>
            <th scope="col">积分</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.teamId"
            :class="{ 'is-home': row.teamId === home, 'is-away': row.teamId === away }"
          >
            <th scope="row">
              <span class="tv-place">{{ row.rank ? String(row.rank).padStart(2, '0') : '—' }}</span>
              <span class="tv-swatch" :class="{ home: row.teamId === home, away: row.teamId === away }"></span>
              {{ db.teams.find((t) => t.id === row.teamId)?.name }}
            </th>
            <td>{{ row.played }}</td>
            <td>{{ row.wins }} / {{ row.losses }}</td>
            <td>{{ row.for }} : {{ row.against }}</td>
            <td>{{ row.diff > 0 ? '+' : '' }}{{ row.diff }}</td>
            <td class="tv-points">{{ row.points }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
