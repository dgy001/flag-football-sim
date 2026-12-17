<script setup lang="ts">
import { computed } from 'vue'
import type { MvpCandidate } from './analytics'
import { jersey, type Athlete, type Duel } from './players'

const props = defineProps<{
  duels: Duel[]
  featured?: Duel
  extras: (Athlete | undefined)[]
  mvps: MvpCandidate[]
  leftName: string
  rightName: string
  mode: 'compact' | 'full'
}>()

const compactPair = computed(() => {
  const d = props.featured
  return [0, 1].map((i) => {
    const player = d ? d.best[i] : props.extras[i]
    const second =
      d && player?.stats ? d.role.details(player.stats).find(([key]) => key.includes('达阵')) : undefined
    const val = d && player?.stats ? d.role.value(player.stats) : player?.special ?? 0
    return {
      teamName: i ? props.rightName : props.leftName,
      player,
      value: val,
      unit: d?.role.unit.includes('码') ? '码' : d ? '次' : '分',
      second,
    }
  })
})

function duelCards(duel: Duel) {
  const vals = [0, 1].map((i) => {
    const p = duel.best[i]
    return p?.stats ? duel.role.value(p.stats) : 0
  })
  const total = Math.max(0, vals[0]!) + Math.max(0, vals[1]!)
  const homeShare = total > 0 ? Math.round((Math.max(0, vals[0]!) * 1000) / total) / 10 : 50
  return {
    duel,
    homeShare,
    awayShare: 100 - homeShare,
    sides: [0, 1].map((i) => {
      const p = duel.best[i]
      return {
        teamName: i ? props.rightName : props.leftName,
        player: p,
        value: p?.stats ? duel.role.value(p.stats) : 0,
        unit: duel.role.unit.includes('码') ? '码' : '次',
        details: p?.stats ? duel.role.details(p.stats) : [],
      }
    }),
  }
}

const fullDuels = computed(() => props.duels.map(duelCards))
</script>

<template>
  <article v-if="mode === 'compact'" class="broadcast-card leaders compact-duel" aria-label="核心球员对位">
    <header class="card-head">
      <div class="head-title">
        <i class="accent-slash" aria-hidden="true"></i>
        <div>
          <small>KEY MATCHUP</small>
          <h2>{{ featured ? featured.role.label + (featured.best.every(Boolean) ? '对位' : '焦点') : '得分球员' }}</h2>
        </div>
      </div>
      <span class="head-unit">{{ featured?.role.unit ?? '特殊得分' }}</span>
    </header>

    <div class="leader-pair">
      <div v-for="(star, i) in compactPair" :key="i" class="star" :class="i ? 'visitors' : 'hosts'">
        <div class="team-label" :class="i ? 'visitors' : 'hosts'"><i></i>{{ star.teamName }}</div>
        <template v-if="star.player">
          <div class="star-name">
            <h3>{{ star.player.name }}</h3>
            <small v-if="jersey(star.player) !== undefined">#{{ jersey(star.player) }}</small>
          </div>
          <div class="stat-line">
            <span class="star-number">
              {{ star.value }}<small>{{ star.unit }}</small>
            </span>
            <span v-if="star.second" class="stat-sub">
              {{ star.second[0] }} <b>{{ star.second[1] }}</b>
            </span>
          </div>
        </template>
        <span v-else class="stat-empty">暂无对应记录</span>
      </div>
    </div>
  </article>

  <section v-else class="duels-stage" aria-label="全位置球星对位与MVP">
    <div class="duels-grid">
      <article v-for="card in fullDuels" :key="card.duel.role.role" class="broadcast-card duel-card">
        <header class="card-head">
          <div class="head-title">
            <i class="accent-slash" aria-hidden="true"></i>
            <div>
              <small>HEAD TO HEAD · {{ card.duel.role.role.toUpperCase() }}</small>
              <h2>{{ card.duel.role.label }}领衔对位</h2>
            </div>
          </div>
          <span class="head-unit">{{ card.duel.role.unit }}</span>
        </header>

        <div class="duel-pair">
          <div v-for="(side, i) in card.sides" :key="i" class="duel-side" :class="i ? 'visitors' : 'hosts'">
            <div class="team-label" :class="i ? 'visitors' : 'hosts'"><i></i>{{ side.teamName }}</div>
            <template v-if="side.player">
              <div class="star-name">
                <h3>{{ side.player.name }}</h3>
                <small v-if="jersey(side.player) !== undefined">#{{ jersey(side.player) }}</small>
                <span v-if="side.player.position" class="pos-tag">{{ side.player.position }}</span>
              </div>
              <div class="stat-line">
                <span class="star-number">
                  {{ side.value }}<small>{{ side.unit }}</small>
                </span>
              </div>
              <div class="duel-chips">
                <span v-for="[k, v] in side.details" :key="k">
                  {{ k }} <b>{{ v }}</b>
                </span>
              </div>
            </template>
            <span v-else class="stat-empty">暂无对应记录</span>
          </div>
        </div>

        <div class="metric-track duel-track" aria-hidden="true">
          <span class="track-home" :style="{ width: card.homeShare + '%' }"></span>
          <span class="track-away" :style="{ width: card.awayShare + '%' }"></span>
        </div>
      </article>
    </div>

    <article v-if="mvps.length" class="broadcast-card mvp-strip" aria-label="本场MVP与最佳球员">
      <header class="mvp-head">
        <small>PLAYER OF THE GAME</small>
        <h2>本场最佳表现榜</h2>
      </header>
      <div class="mvp-cards">
        <div
          v-for="(item, idx) in mvps"
          :key="item.player.id"
          class="mvp-card"
          :class="[item.teamSide === 'home' ? 'hosts' : 'visitors', { top: idx === 0 }]"
        >
          <div class="mvp-rank">{{ idx === 0 ? 'MVP' : '#' + (idx + 1) }}</div>
          <div class="mvp-body">
            <div class="mvp-name">
              <strong>{{ item.player.name }}</strong>
              <small v-if="jersey(item.player) !== undefined">#{{ jersey(item.player) }}</small>
              <span class="mvp-team">{{ item.teamName }}</span>
            </div>
            <div class="mvp-chips">
              <span v-for="chip in item.chips" :key="chip">{{ chip }}</span>
            </div>
          </div>
          <div class="mvp-rating">
            <small>综合指数</small>
            <b>{{ item.score }}</b>
          </div>
        </div>
      </div>
    </article>
  </section>
</template>
