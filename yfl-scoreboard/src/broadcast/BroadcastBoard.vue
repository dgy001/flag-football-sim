<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconSwitchHorizontal,
  IconListDetails,
  IconX,
  IconCheck,
  IconChevronRight,
  IconArrowUpRight,
  IconPlayerPlay,
  IconPlayerPause,
} from '@tabler/icons-vue'
import type { Database, Match } from '../domain/types'
import { snapshot, remaining } from '../domain/reducer'
import { matchStatusLabel } from '../components/match-presentation'
import { hasUnprovidedPeriods } from '../services/score-breakdown'
import {
  buildGameFlow,
  buildHighlightPlays,
  buildMvpCandidates,
  buildQuarterSplit,
  buildTeamComparison,
} from './analytics'
import { exhibitionId, showcaseId } from './exhibition'
import { playerReport } from './players'
import ScoreStage from './ScoreStage.vue'
import MatchHeadline from './MatchHeadline.vue'
import TeamComparison from './TeamComparison.vue'
import GameFlowChart from './GameFlowChart.vue'
import StarDuels from './StarDuels.vue'
import PlayFeed from './PlayFeed.vue'
import LeagueStage from './LeagueStage.vue'
import RankTable from './RankTable.vue'
import MatchDetails from './MatchDetails.vue'
import './broadcast.css'
import './broadcast-dialogs.css'
import './broadcast-responsive.css'

type SceneKey = 'overview' | 'leaders' | 'flow' | 'league'

const props = defineProps<{
  db: Database
  match: Match
  source: string
  serverOffset?: number
  desk?: boolean
}>()
const emit = defineEmits<{ select: [id: string]; desk: [] }>()

const state = computed(() => snapshot(props.match))
const report = computed(() => playerReport(props.db, props.match, state.value))
const teamName = (id: string) => props.db.teams.find((t) => t.id === id)?.name ?? '对阵待定'
const teamShort = (id: string) =>
  props.db.teams.find((t) => t.id === id)?.short ?? teamName(id).slice(0, 3)

const sides = computed(() =>
  report.value.cast.map((t) => ({
    id: t.id,
    name: t.name,
    short: teamShort(t.id),
    score: state.value.teams[t.id]?.score ?? 0,
    scope: t.scope,
    players: t.players,
  })),
)
const left = computed(() => sides.value[0]!)
const right = computed(() => sides.value[1]!)

const finished = computed(() => ['已确认', '待确认'].includes(state.value.status))
const before = computed(
  () =>
    ['未开始', '延期'].includes(state.value.status) &&
    !props.match.events.some(
      (e) =>
        !e.voided &&
        ['run', 'pass', 'score', 'correction', 'conversion', 'interception', 'flag'].includes(e.type),
    ),
)
const status = computed(() =>
  state.value.status === '已确认'
    ? '已完赛'
    : state.value.status === '待确认'
      ? '赛果待确认'
      : matchStatusLabel(props.match, state.value),
)
const played = computed(() =>
  props.match.events.some(
    (e) => !e.voided && ['pass', 'run', 'interception', 'flag', 'conversion'].includes(e.type),
  ),
)
const totalOnly = computed(() => sides.value.some((s) => hasUnprovidedPeriods(props.match, s.id)))
const showAttack = computed(() => played.value && !totalOnly.value)

const comparison = computed(() => buildTeamComparison(props.match, state.value, report.value))
const flow = computed(() => buildGameFlow(props.match, state.value))
const quarterSplit = computed(() => buildQuarterSplit(props.match, state.value))
const mvps = computed(() => buildMvpCandidates(report.value))
const highlights = computed(() => buildHighlightPlays(props.db, props.match, report.value))

const featured = computed(
  () => report.value.duels.find((d) => d.best.every(Boolean)) ?? report.value.duels[0],
)
const extras = computed(() =>
  sides.value.map((t) => t.players.filter((p) => p.special).sort((a, b) => b.special - a.special)[0]),
)
const hasStars = computed(() => !!featured.value || extras.value.some(Boolean))
const highlight = computed(() =>
  finished.value ? (report.value.lastScore ?? report.value.lastPlay) : report.value.lastPlay,
)

function sampleNames(i: number) {
  const list = sides.value[i]!.players
  const chosen = ['男', '女'].flatMap((g) => list.filter((p) => p.gender === g).slice(0, 3))
  return chosen.length === 6 ? chosen : [...new Set([...chosen, ...list])].slice(0, 6)
}

// Multi-scene TV deck state
const scene = ref<SceneKey>('overview')
const autoRotate = ref(false)
const sceneTabs = computed(() => {
  const tabs: { key: SceneKey; label: string; badge: string }[] = [
    { key: 'overview', label: '总览战报', badge: '1' },
  ]
  if (showAttack.value && hasStars.value) tabs.push({ key: 'leaders', label: '球星对位', badge: '2' })
  if (showAttack.value) tabs.push({ key: 'flow', label: '比赛进程', badge: '3' })
  tabs.push({ key: 'league', label: '积分赛程', badge: showAttack.value ? '4' : '2' })
  return tabs
})

let rotateTimer: ReturnType<typeof setInterval> | undefined
function stopRotateTimer() {
  clearInterval(rotateTimer)
  rotateTimer = undefined
}
function startRotateTimer() {
  stopRotateTimer()
  if (!autoRotate.value) return
  rotateTimer = setInterval(() => {
    const keys = sceneTabs.value.map((t) => t.key)
    if (keys.length < 2) return
    const idx = keys.indexOf(scene.value)
    scene.value = keys[(idx + 1) % keys.length]!
  }, 12000)
}
function selectScene(next: SceneKey) {
  scene.value = next
  if (autoRotate.value) startRotateTimer()
}
function toggleAutoRotate() {
  autoRotate.value = !autoRotate.value
  if (autoRotate.value) startRotateTimer()
  else stopRotateTimer()
}

watch(
  () => props.match.id,
  () => {
    scene.value = 'overview'
    if (autoRotate.value) startRotateTimer()
  },
)
watch(sceneTabs, (tabs) => {
  if (!tabs.some((t) => t.key === scene.value)) scene.value = 'overview'
})

// Only a newly appended touchdown can trigger the short live scoring graphic.
const scoreCue = ref<{ teamId: string; points: number } | null>(null)
let cueTimer: ReturnType<typeof setTimeout> | undefined
function clearCue() {
  clearTimeout(cueTimer)
  scoreCue.value = null
}
watch(
  () => ({
    id: props.match.id,
    count: props.match.events.length,
    last: props.match.events.at(-1),
    scores: sides.value.map((side) => side.score),
  }),
  (next, previous) => {
    const { last } = next
    if (next.id !== previous.id || next.scores.some((n, i) => n < previous.scores[i]!)) {
      clearCue()
      return
    }
    if (finished.value || !last || last.voided || next.count !== previous.count + 1) return
    if (previous.count && props.match.events[previous.count - 1]?.id !== previous.last?.id) return
    if (
      !['run', 'pass', 'interception'].includes(last.type) ||
      !(last.touchdown || last.defensiveTouchdown)
    )
      return
    const index = next.scores.findIndex((value, i) => value > previous.scores[i]!)
    if (index < 0) return
    clearCue()
    scoreCue.value = {
      teamId: sides.value[index]!.id,
      points: next.scores[index]! - previous.scores[index]!,
    }
    cueTimer = setTimeout(clearCue, 3400)
  },
)

const now = ref(Date.now())
const displayTime = (sec: number) =>
  [Math.floor(sec / 60), Math.floor(sec % 60)].map((n) => String(n).padStart(2, '0')).join(':')
const clock = computed(() => displayTime(remaining(state.value, now.value + (props.serverOffset ?? 0))))
const date = computed(() =>
  props.match.date ? props.match.date.slice(0, 16).replaceAll('-', '.').replace('T', '  ') : '',
)
const context = computed(() =>
  props.match.id === showcaseId
    ? '全明星数据演示赛 · 测试大屏样例'
    : props.match.id === exhibitionId
      ? '示例赛 · 虚构球员及数据'
      : props.match.demo
        ? '模拟比赛 · 演示数据'
        : [props.match.stage, props.match.group ? props.match.group + ' 组' : '', props.match.label]
            .filter(Boolean)
            .join(' / '),
)
const fixtures = computed(() =>
  props.db.matches.map((m) => ({
    id: m.id,
    name: teamName(m.home) + ' / ' + teamName(m.away),
    meta: [
      m.id === showcaseId ? '大屏演示' : m.demo ? '演示数据' : m.stage,
      m.label,
      m.date.slice(5, 10),
    ]
      .filter(Boolean)
      .join(' · '),
    status: snapshot(m).status,
  })),
)

const fixtureDialog = ref<HTMLDialogElement>()
const detailsDialog = ref<HTMLDialogElement>()
const detailsOpen = ref(false)
async function openDetails() {
  detailsOpen.value = true
  await nextTick()
  detailsDialog.value?.showModal()
}
const isFullscreen = ref(false)
const error = ref('')
async function openPicker() {
  fixtureDialog.value?.showModal()
  await nextTick()
  fixtureDialog.value?.querySelector<HTMLElement>('[aria-current=true]')?.focus()
}
function select(id: string) {
  fixtureDialog.value?.close()
  emit('select', id)
}
const syncFull = () => {
  isFullscreen.value = !!document.fullscreenElement
}
async function full() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    error.value = '请使用浏览器菜单中的全屏功能'
  }
}
function handleShortcut(e: KeyboardEvent) {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || detailsDialog.value?.open || fixtureDialog.value?.open)
    return
  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  const key = e.key.toLowerCase()
  if (key === 'f') {
    void full()
    return
  }
  const idx = ['1', '2', '3', '4'].indexOf(key)
  if (idx >= 0) {
    const tab = sceneTabs.value[idx]
    if (tab) selectScene(tab.key)
  }
}

let timer: ReturnType<typeof setInterval>
onMounted(() => {
  timer = setInterval(() => {
    if (state.value.runningSince) now.value = Date.now()
  }, 250)
  document.addEventListener('keydown', handleShortcut)
  document.addEventListener('fullscreenchange', syncFull)
  syncFull()
})
onUnmounted(() => {
  clearInterval(timer)
  stopRotateTimer()
  clearCue()
  document.removeEventListener('keydown', handleShortcut)
  document.removeEventListener('fullscreenchange', syncFull)
})
watch(
  () => state.value.runningSince,
  () => (now.value = Date.now()),
)
</script>

<template>
  <main class="tv-board" :data-scene="scene">
    <ScoreStage
      :db="db"
      :match="match"
      :state="state"
      :sides="sides"
      :before="before"
      :finished="finished"
      :context="context"
      :clock="clock"
      :status="status"
      :score-cue="scoreCue"
      :quarter-split="quarterSplit"
    />

    <section class="tv-stage" aria-label="赛事数据大屏">
      <!-- Scene 1: Overview (World Cup Comparison + Game Flow + Spotlight + Featured Duel) -->
      <div v-if="scene === 'overview' && showAttack" class="stage-grid stage-overview">
        <TeamComparison
          :left-name="left.name"
          :right-name="right.name"
          :comparison="comparison"
        />
        <div class="overview-right">
          <GameFlowChart
            :flow="flow"
            :quarter-split="quarterSplit"
            :left-name="left.name"
            :right-name="right.name"
            :left-short="left.short"
            :right-short="right.short"
          />
          <div class="overview-bottom">
            <MatchHeadline
              :match="match"
              :state="state"
              :sides="sides"
              :moment="highlight"
              :before="before"
              :finished="finished"
              :date="date"
              :status="status"
              :clock="clock"
              :score-cue="scoreCue"
            />
            <StarDuels
              v-if="hasStars"
              :duels="report.duels"
              :featured="featured"
              :extras="extras"
              :mvps="mvps"
              :left-name="left.name"
              :right-name="right.name"
              mode="compact"
            />
          </div>
        </div>
      </div>

      <!-- Scene 1 fallback for total-only (m1) or pre-game (m2) -->
      <div v-else-if="scene === 'overview'" class="stage-grid stage-summary-only">
        <MatchHeadline
          :match="match"
          :state="state"
          :sides="sides"
          :moment="highlight"
          :before="before"
          :finished="finished"
          :date="date"
          :status="status"
          :clock="clock"
          :score-cue="scoreCue"
          hero
        />
        <div class="summary-side">
          <article v-if="hasStars" class="broadcast-card">
            <StarDuels
              :duels="report.duels"
              :featured="featured"
              :extras="extras"
              :mvps="mvps"
              :left-name="left.name"
              :right-name="right.name"
              mode="compact"
            />
          </article>
          <article v-else class="broadcast-card roster">
            <header class="card-head">
              <div class="head-title">
                <i class="accent-slash" aria-hidden="true"></i>
                <div>
                  <small>TEAM ROSTERS</small>
                  <h2>{{ report.cast.every((t) => t.scope === '联赛报名') ? '报名球员名单' : '本场球员名单' }}</h2>
                </div>
              </div>
              <span class="head-unit">名单节选</span>
            </header>
            <div class="cast-pair">
              <div v-for="(side, i) in sides" :key="i" class="roster-side">
                <div class="team-label" :class="i ? 'visitors' : 'hosts'">
                  <i></i>{{ side.name }} <small>{{ side.scope }} · {{ side.players.length }} 人</small>
                </div>
                <div class="roster-names">
                  <strong v-for="p in sampleNames(i)" :key="p.id">{{ p.name }}</strong>
                  <span v-if="!side.players.length">名单待公布</span>
                </div>
              </div>
            </div>
          </article>
          <div class="broadcast-card league-card compact-standings">
            <RankTable
              :db="db"
              :group="match.group ?? 'A'"
              :home="match.home"
              :away="match.away"
            />
          </div>
        </div>
      </div>

      <!-- Scene 2: All 4 Position Duels + MVP Strip -->
      <StarDuels
        v-else-if="scene === 'leaders'"
        :duels="report.duels"
        :featured="featured"
        :extras="extras"
        :mvps="mvps"
        :left-name="left.name"
        :right-name="right.name"
        mode="full"
      />

      <!-- Scene 3: Expanded Game Flow + Quarter Split + Play Feed -->
      <div v-else-if="scene === 'flow'" class="stage-grid stage-flow">
        <GameFlowChart
          :flow="flow"
          :quarter-split="quarterSplit"
          :left-name="left.name"
          :right-name="right.name"
          :left-short="left.short"
          :right-short="right.short"
          expanded
        />
        <PlayFeed :plays="highlights" />
      </div>

      <!-- Scene 4: Group A & B Standings + Fixtures -->
      <LeagueStage v-else :db="db" :match="match" />
    </section>

    <footer class="broadcast-footer">
      <div class="feed-label"><i></i>{{ source }}</div>

      <nav class="scene-switcher" aria-label="大屏画面切换">
        <button
          v-for="tab in sceneTabs"
          :key="tab.key"
          class="scene-tab"
          :aria-current="scene === tab.key ? 'page' : undefined"
          @click="selectScene(tab.key)"
        >
          <small>{{ tab.badge }}</small>
          <span>{{ tab.label }}</span>
        </button>
        <button
          v-if="sceneTabs.length > 1"
          class="rotate-toggle"
          :class="{ active: autoRotate }"
          :aria-label="autoRotate ? '暂停轮播' : '自动轮播'"
          @click="toggleAutoRotate"
        >
          <component :is="autoRotate ? IconPlayerPause : IconPlayerPlay" />
          <span>{{ autoRotate ? '暂停轮播' : '自动轮播' }}</span>
        </button>
      </nav>

      <nav class="tv-tools" aria-label="大屏控制">
        <button aria-label="切换比赛" @click="openPicker">
          <IconSwitchHorizontal /><span>切换比赛</span>
        </button>
        <button aria-label="比赛明细" @click="openDetails">
          <IconListDetails /><span>比赛明细</span>
        </button>
        <button :aria-label="isFullscreen ? '退出全屏' : '全屏播放'" @click="full">
          <component :is="isFullscreen ? IconArrowsMinimize : IconArrowsMaximize" />
          <span>{{ isFullscreen ? '退出全屏' : '全屏播放' }}</span>
        </button>
      </nav>
    </footer>

    <div v-if="error" class="tv-notice" role="status">
      {{ error }} <button @click="error = ''">关闭</button>
    </div>

    <dialog
      ref="fixtureDialog"
      class="tv-picker"
      aria-labelledby="tv-fixtures-title"
      @click="$event.target === fixtureDialog && fixtureDialog?.close()"
    >
      <header>
        <div>
          <small>MATCH SELECT</small>
          <h2 id="tv-fixtures-title">切换比赛</h2>
        </div>
        <button aria-label="关闭场次选择" @click="fixtureDialog?.close()"><IconX /></button>
      </header>
      <slot name="archive" />
      <div class="tv-fixtures">
        <button v-for="f in fixtures" :key="f.id" :aria-current="f.id === match.id" @click="select(f.id)">
          <span>
            <small>{{ f.meta }}</small>
            <strong>{{ f.name }}</strong>
          </span>
          <em>{{ f.status }}</em>
          <IconCheck v-if="f.id === match.id" />
          <IconChevronRight v-else />
        </button>
      </div>
    </dialog>

    <dialog
      ref="detailsDialog"
      class="details-dialog"
      aria-labelledby="match-details-title"
      @close="detailsOpen = false"
      @click="$event.target === detailsDialog && detailsDialog?.close()"
    >
      <MatchDetails
        v-if="detailsOpen"
        :key="match.id"
        :db="db"
        :match="match"
        :state="state"
        :report="report"
        :before="before"
        :finished="finished"
        @close="detailsDialog?.close()"
      >
        <button v-if="desk" class="desk-link" @click="emit('desk')">
          裁判工作台 <IconArrowUpRight />
        </button>
      </MatchDetails>
    </dialog>
  </main>
</template>
