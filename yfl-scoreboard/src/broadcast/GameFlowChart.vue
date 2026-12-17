<script setup lang="ts">
import { computed } from 'vue'
import type { GameFlowData, QuarterSplitData } from './analytics'

const props = defineProps<{
  flow: GameFlowData
  quarterSplit: QuarterSplitData
  leftName: string
  rightName: string
  leftShort: string
  rightShort: string
  expanded?: boolean
}>()

const W = 600
const H = 190
const PAD_L = 34
const PAD_R = 46
const PAD_T = 18
const PAD_B = 28
const plotW = W - PAD_L - PAD_R
const plotH = H - PAD_T - PAD_B

const yMax = computed(() => Math.max(12, Math.ceil(props.flow.maxScore / 6) * 6))
const xAt = (t: number) => PAD_L + t * plotW
const yAt = (score: number) => PAD_T + plotH - (score / yMax.value) * plotH

function stepPath(pick: (p: GameFlowData['points'][number]) => number) {
  const pts = props.flow.points
  if (!pts.length) return ''
  let d = `M ${xAt(pts[0]!.t).toFixed(1)} ${yAt(pick(pts[0]!)).toFixed(1)}`
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1]!
    const cur = pts[i]!
    // Step horizontally to current event time, then jump vertically on score change
    d += ` L ${xAt(cur.t).toFixed(1)} ${yAt(pick(prev)).toFixed(1)}`
    d += ` L ${xAt(cur.t).toFixed(1)} ${yAt(pick(cur)).toFixed(1)}`
  }
  return d
}

function areaPath(pick: (p: GameFlowData['points'][number]) => number) {
  const pts = props.flow.points
  if (!pts.length) return ''
  const line = stepPath(pick)
  const base = yAt(0).toFixed(1)
  return `${line} L ${xAt(pts.at(-1)!.t).toFixed(1)} ${base} L ${xAt(pts[0]!.t).toFixed(1)} ${base} Z`
}

const homeLine = computed(() => stepPath((p) => p.homeScore))
const awayLine = computed(() => stepPath((p) => p.awayScore))
const homeArea = computed(() => areaPath((p) => p.homeScore))
const awayArea = computed(() => areaPath((p) => p.awayScore))

const gridLevels = computed(() => {
  const max = yMax.value
  const step = max <= 24 ? 6 : 12
  const levels: number[] = []
  for (let v = step; v <= max; v += step) levels.push(v)
  return levels
})

const quarterDividers = computed(() => {
  const count = props.flow.quarterCount
  return Array.from({ length: count }, (_, i) => ({
    label: i >= 4 ? `OT${i - 3}` : `Q${i + 1}`,
    gender: props.quarterSplit.quarters[i]?.gender ?? '',
    xStart: xAt(i / count),
    xMid: xAt((i + 0.5) / count),
  }))
})

const eventMarkers = computed(() =>
  props.flow.points.filter((p) => p.delta > 0 && p.teamSide),
)

const endPoint = computed(() => props.flow.points.at(-1))

const quarterBarMax = computed(() =>
  Math.max(
    12,
    ...props.quarterSplit.quarters.flatMap((q) => [q.home, q.away]),
    ...props.quarterSplit.male,
    ...props.quarterSplit.female,
  ),
)
</script>

<template>
  <article class="broadcast-card flow-panel" :class="{ expanded }" aria-label="比分走势图">
    <header class="card-head">
      <div class="head-title">
        <i class="accent-slash" aria-hidden="true"></i>
        <div>
          <small>GAME FLOW</small>
          <h2>比分走势与领先曲线</h2>
        </div>
      </div>
      <div class="chart-key">
        <span class="hosts"><i></i>{{ leftShort }}</span>
        <span class="visitors"><i></i>{{ rightShort }}</span>
      </div>
    </header>

    <div v-if="flow.valid" class="flow-svg-wrap">
      <svg
        class="flow-svg"
        :viewBox="`0 0 ${W} ${H}`"
        role="img"
        :aria-label="`${leftName} 对 ${rightName} 比赛比分累计走势`"
      >
        <defs>
          <linearGradient id="yfl-home-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#00b8f4" stop-opacity="0.22" />
            <stop offset="100%" stop-color="#00b8f4" stop-opacity="0.01" />
          </linearGradient>
          <linearGradient id="yfl-away-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ff4d2e" stop-opacity="0.20" />
            <stop offset="100%" stop-color="#ff4d2e" stop-opacity="0.01" />
          </linearGradient>
        </defs>

        <!-- Horizontal grid lines -->
        <line
          v-for="lvl in gridLevels"
          :key="'g-' + lvl"
          :x1="PAD_L"
          :x2="W - PAD_R"
          :y1="yAt(lvl)"
          :y2="yAt(lvl)"
          class="flow-grid-line"
        />
        <text
          v-for="lvl in gridLevels"
          :key="'gl-' + lvl"
          :x="PAD_L - 8"
          :y="yAt(lvl) + 4"
          text-anchor="end"
          class="flow-axis-label"
        >
          {{ lvl }}
        </text>

        <!-- Baseline -->
        <line :x1="PAD_L" :x2="W - PAD_R" :y1="yAt(0)" :y2="yAt(0)" class="flow-base-line" />

        <!-- Quarter dividers & labels -->
        <template v-for="(q, idx) in quarterDividers" :key="q.label">
          <line
            v-if="idx > 0"
            :x1="q.xStart"
            :x2="q.xStart"
            :y1="PAD_T"
            :y2="H - PAD_B"
            class="flow-quarter-line"
          />
          <text :x="q.xMid" :y="H - 8" text-anchor="middle" class="flow-quarter-label">
            {{ q.label }}{{ q.gender ? ' · ' + q.gender : '' }}
          </text>
        </template>

        <!-- Area fills & step curves -->
        <path :d="awayArea" fill="url(#yfl-away-fill)" />
        <path :d="homeArea" fill="url(#yfl-home-fill)" />
        <path :d="awayLine" class="flow-line away" />
        <path :d="homeLine" class="flow-line home" />

        <!-- Scoring markers -->
        <circle
          v-for="pt in eventMarkers"
          :key="pt.id"
          :cx="xAt(pt.t)"
          :cy="yAt(pt.teamSide === 'home' ? pt.homeScore : pt.awayScore)"
          :r="pt.isTouchdown ? 4.2 : 3"
          :class="['flow-dot', pt.teamSide]"
        />

        <!-- End score pills -->
        <g v-if="endPoint">
          <g :transform="`translate(${W - PAD_R + 6}, ${yAt(endPoint.homeScore)})`">
            <rect x="0" y="-10" width="34" height="20" rx="3" class="flow-end-box home" />
            <text x="17" y="4" text-anchor="middle" class="flow-end-text">{{ endPoint.homeScore }}</text>
          </g>
          <g
            :transform="`translate(${W - PAD_R + 6}, ${
              Math.abs(yAt(endPoint.awayScore) - yAt(endPoint.homeScore)) < 22
                ? yAt(endPoint.awayScore) + (endPoint.awayScore <= endPoint.homeScore ? 14 : -14)
                : yAt(endPoint.awayScore)
            })`"
          >
            <rect x="0" y="-10" width="34" height="20" rx="3" class="flow-end-box away" />
            <text x="17" y="4" text-anchor="middle" class="flow-end-text">{{ endPoint.awayScore }}</text>
          </g>
        </g>
      </svg>
    </div>
    <div v-else class="flow-empty">
      <p>本场暂无逐档时间轴记录，无法绘制实时走势曲线</p>
    </div>

    <div v-if="expanded && quarterSplit.hasPeriods" class="quarter-bars-panel">
      <div class="qb-group">
        <small class="qb-title">分节得分对比</small>
        <div class="qb-grid">
          <div v-for="q in quarterSplit.quarters" :key="q.period" class="qb-col">
            <div class="qb-bars">
              <div class="qb-bar-slot">
                <b class="hosts-text">{{ q.home }}</b>
                <span class="qb-bar home" :style="{ height: Math.max(8, (q.home / quarterBarMax) * 100) + '%' }"></span>
              </div>
              <div class="qb-bar-slot">
                <b class="visitors-text">{{ q.away }}</b>
                <span class="qb-bar away" :style="{ height: Math.max(8, (q.away / quarterBarMax) * 100) + '%' }"></span>
              </div>
            </div>
            <span class="qb-label">{{ q.label }}<small>{{ q.gender }}</small></span>
          </div>
        </div>
      </div>

      <div class="qb-group gender-group">
        <small class="qb-title">男女队得分贡献</small>
        <div class="gender-rows">
          <div class="gender-row">
            <div class="gender-meta">
              <b class="hosts-text">{{ quarterSplit.male[0] }}</b>
              <span>男队分</span>
              <b class="visitors-text">{{ quarterSplit.male[1] }}</b>
            </div>
            <div class="metric-track" aria-hidden="true">
              <span
                class="track-home"
                :style="{
                  width:
                    quarterSplit.male[0] + quarterSplit.male[1] > 0
                      ? (quarterSplit.male[0] * 100) / (quarterSplit.male[0] + quarterSplit.male[1]) + '%'
                      : '50%',
                }"
              ></span>
              <span
                class="track-away"
                :style="{
                  width:
                    quarterSplit.male[0] + quarterSplit.male[1] > 0
                      ? (quarterSplit.male[1] * 100) / (quarterSplit.male[0] + quarterSplit.male[1]) + '%'
                      : '50%',
                }"
              ></span>
            </div>
          </div>
          <div class="gender-row">
            <div class="gender-meta">
              <b class="hosts-text">{{ quarterSplit.female[0] }}</b>
              <span>女队分</span>
              <b class="visitors-text">{{ quarterSplit.female[1] }}</b>
            </div>
            <div class="metric-track" aria-hidden="true">
              <span
                class="track-home"
                :style="{
                  width:
                    quarterSplit.female[0] + quarterSplit.female[1] > 0
                      ? (quarterSplit.female[0] * 100) / (quarterSplit.female[0] + quarterSplit.female[1]) + '%'
                      : '50%',
                }"
              ></span>
              <span
                class="track-away"
                :style="{
                  width:
                    quarterSplit.female[0] + quarterSplit.female[1] > 0
                      ? (quarterSplit.female[1] * 100) / (quarterSplit.female[0] + quarterSplit.female[1]) + '%'
                      : '50%',
                }"
              ></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>
