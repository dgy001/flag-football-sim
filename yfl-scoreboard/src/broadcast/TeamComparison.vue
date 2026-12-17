<script setup lang="ts">
import type { TeamComparisonSummary } from './analytics'

defineProps<{
  leftName: string
  rightName: string
  comparison: TeamComparisonSummary
}>()
</script>

<template>
  <article class="broadcast-card comparison-panel" aria-label="球队数据对比">
    <header class="card-head">
      <div class="head-title">
        <i class="accent-slash" aria-hidden="true"></i>
        <div>
          <small>TEAM STATS &amp; GAP</small>
          <h2>球队攻防对比</h2>
        </div>
      </div>
      <div class="chart-key">
        <span class="hosts"><i></i>{{ leftName }}</span>
        <span class="visitors"><i></i>{{ rightName }}</span>
      </div>
    </header>

    <div class="metric-list">
      <div v-for="m in comparison.metrics" :key="m.key" class="metric-row">
        <div class="metric-header">
          <div class="metric-val hosts" :class="{ leading: m.leader === 'home' }">
            <strong>{{ m.homeDisplay }}</strong>
            <small v-if="m.homeSub">{{ m.homeSub }}</small>
          </div>
          <div class="metric-name">
            <span>{{ m.label }}</span>
            <em class="gap-badge" :class="m.leader">
              {{ m.leader === 'home' ? '主 ' : m.leader === 'away' ? '客 ' : '' }}{{ m.diffLabel }}
            </em>
          </div>
          <div class="metric-val visitors" :class="{ leading: m.leader === 'away' }">
            <small v-if="m.awaySub">{{ m.awaySub }}</small>
            <strong>{{ m.awayDisplay }}</strong>
          </div>
        </div>
        <div
          class="metric-track"
          :class="{ empty: m.homeVal <= 0 && m.awayVal <= 0 }"
          aria-hidden="true"
        >
          <span class="track-home" :style="{ width: m.homeShare + '%' }"></span>
          <span class="track-away" :style="{ width: m.awayShare + '%' }"></span>
        </div>
      </div>
    </div>

    <footer class="comparison-summary">
      <div class="summary-pill">
        <small>进攻波次 DRIVES</small>
        <div>
          <b class="hosts-text">{{ comparison.drives[0] }}</b>
          <span>:</span>
          <b class="visitors-text">{{ comparison.drives[1] }}</b>
        </div>
      </div>
      <div class="summary-pill">
        <small>附加得分 EXTRA</small>
        <div>
          <b class="hosts-text">{{ comparison.extra[0] }}</b>
          <span>:</span>
          <b class="visitors-text">{{ comparison.extra[1] }}</b>
        </div>
      </div>
      <div class="summary-pill">
        <small>球权失误 TURNOVERS</small>
        <div>
          <b class="hosts-text">{{ comparison.turnovers[0] }}</b>
          <span>:</span>
          <b class="visitors-text">{{ comparison.turnovers[1] }}</b>
        </div>
      </div>
    </footer>
  </article>
</template>
