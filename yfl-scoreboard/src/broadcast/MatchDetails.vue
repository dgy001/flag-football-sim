<script setup lang="ts">
import { computed } from 'vue'
import { IconX } from '@tabler/icons-vue'
import { hasUnprovidedPeriods, scoreBreakdown } from '../services/score-breakdown'
import type { Database, Match, Snapshot } from '../domain/types'
import { snapshot } from '../domain/reducer'
import { displayClock, eventTitle } from '../services/event-display'
import { jersey, type PlayerReport } from './players'
import RankTable from './RankTable.vue'

const props = defineProps<{
  db: Database
  match: Match
  state: Snapshot
  report: PlayerReport
  before: boolean
  finished: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const periodCount = computed(() =>
  Math.max(4, props.state.period, ...Object.values(props.state.quarters).map((q) => q.length)),
)
const played = computed(() => (props.finished ? periodCount.value : props.state.period))
const breakdown = computed(() => scoreBreakdown(props.match, props.state))
const teamName = (id: string) => props.db.teams.find((t) => t.id === id)?.name ?? '待定'
const scored = computed(() => props.report.cast.map((t) => t.players.filter((p) => p.stats || p.special)))
const plays = computed(() =>
  props.match.events
    .filter(
      (e) =>
        !e.voided &&
        ['pass', 'run', 'interception', 'flag', 'conversion', 'score', 'penalty'].includes(e.type),
    )
    .slice()
    .sort((a, b) => b.period - a.period || a.remaining - b.remaining),
)
const playerNames = computed(() => new Map(props.db.players.map((p) => [p.id, p.name])))
const actor = (id?: string) => (id ? playerNames.value.get(id) : undefined)
const schedule = computed(() =>
  props.db.matches
    .filter(
      (m) =>
        !m.demo &&
        m.id !== props.match.id &&
        m.date &&
        m.date >= props.match.date &&
        snapshot(m).status === '未开始',
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3),
)
const quarter = (id: string, q: number) =>
  props.before || !id || q > played.value || hasUnprovidedPeriods(props.match, id)
    ? '—'
    : (props.state.quarters[id]?.[q - 1] ?? 0)
const split = (id: string, bucket: 'male' | 'female') =>
  props.before || !id || hasUnprovidedPeriods(props.match, id) ? '—' : (breakdown.value[bucket][id] ?? 0)
</script>
<template>
  <header class="detail-top">
    <div>
      <small>GAME BOOK</small>
      <h2 id="match-details-title">比赛明细</h2>
    </div>
    <button aria-label="关闭比赛明细" @click="emit('close')"><IconX /></button>
  </header>
  <div class="detail-content">
    <p class="detail-match">
      {{ teamName(match.home) }}
      {{
        before
          ? 'VS'
          : (state.teams[match.home]?.score ?? 0) + ' – ' + (state.teams[match.away]?.score ?? 0)
      }}
      {{ teamName(match.away) }} · {{ match.demo ? '演示数据' : match.label }}
    </p>
    <section v-if="scored.some((rows) => rows.length)">
      <h3>个人技术统计</h3>
      <div v-for="(rows, i) in scored" :key="i">
        <template v-if="rows.length">
          <h4>{{ report.cast[i]?.name }}</h4>
          <div class="detail-scroll" tabindex="0" role="region" :aria-label="`${report.cast[i]?.name ?? '球队'} 个人技术统计`">
            <table>
              <thead>
                <tr>
                  <th>球员</th>
                  <th>传球中 / 传</th>
                  <th>传球码数</th>
                  <th>接球次 / 码</th>
                  <th>跑球次 / 码</th>
                  <th>达阵（传 / 接 / 跑 / 防）</th>
                  <th>拉旗 / 抄截</th>
                  <th>特殊得分</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in rows" :key="p.id">
                  <th>{{ p.name }}</th>
                  <td>{{ p.stats ? p.stats.completions + ' / ' + p.stats.attempts : '—' }}</td>
                  <td>{{ p.stats?.passYards ?? '—' }}</td>
                  <td>{{ p.stats ? p.stats.receptions + ' / ' + p.stats.receiveYards : '—' }}</td>
                  <td>{{ p.stats ? p.stats.rushes + ' / ' + p.stats.rushYards : '—' }}</td>
                  <td>
                    {{
                      p.stats
                        ? [p.stats.passTD, p.stats.receiveTD, p.stats.rushTD, p.stats.defenseTD].join(' / ')
                        : '—'
                    }}
                  </td>
                  <td>{{ p.stats ? p.stats.flags + ' / ' + p.stats.interceptions : '—' }}</td>
                  <td>{{ p.special }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </section>
    <section>
      <h3>两队名册</h3>
      <div class="detail-rosters">
        <article v-for="(t, i) in report.cast" :key="i">
          <h4>{{ t.name }} · {{ t.scope }}</h4>
          <template v-for="g in ['男', '女']" :key="g">
            <div v-if="t.players.some((p) => p.gender === g)">
              <strong>{{ g }}队</strong>
              <ul>
                <li v-for="p in t.players.filter((p) => p.gender === g)" :key="p.id">
                  {{ p.name }}<small v-if="jersey(p) !== undefined"> #{{ jersey(p) }}</small
                  ><small v-if="p.position"> {{ p.position }}</small
                  ><small v-if="p.active"> · 场上</small>
                </li>
              </ul>
            </div>
          </template>
          <p v-if="!t.players.length">暂无名单</p>
        </article>
      </div>
    </section>
    <section v-if="!before">
      <h3>分节得分</h3>
      <div class="detail-scroll" tabindex="0" role="region" aria-label="分节得分表">
        <table>
          <thead>
            <tr>
              <th>球队</th>
              <th v-for="q in periodCount" :key="q">{{ q > 4 ? 'OT' + (q - 4) : 'Q' + q }}</th>
              <th>男队</th>
              <th>女队</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(t, i) in report.cast" :key="i">
              <th>{{ t.name }}</th>
              <td v-for="q in periodCount" :key="q">{{ quarter(t.id, q) }}</td>
              <td>{{ split(t.id, 'male') }}</td>
              <td>{{ split(t.id, 'female') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="report.cast.some((t) => hasUnprovidedPeriods(match, t.id))">
        本场含总分补录，分节明细未提供。
      </p>
    </section>
    <details v-if="plays.length" class="detail-plays">
      <summary>逐档记录 · {{ plays.length }} 条</summary>
      <ol>
        <li v-for="e in plays" :key="e.id">
          <time
            >{{ e.period > 4 ? 'OT' + (e.period - 4) : 'Q' + e.period }} ·
            {{ displayClock(e.remaining) }}</time
          >
          <div>
            <strong>{{ eventTitle(e) }}</strong
            ><span v-if="e.yards !== undefined"> · {{ e.yards }} 码</span
            ><span v-if="e.points !== undefined"> · {{ e.points }} 分</span>
            <p>
              {{
                [
                  teamName(e.teamId),
                  actor(e.playerId),
                  actor(e.targetId),
                  actor(e.defenderId) ? '防守 ' + actor(e.defenderId) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              }}
            </p>
          </div>
        </li>
      </ol>
    </details>
    <details>
      <summary>小组积分与赛程</summary>
      <RankTable
        v-for="g in ['A', 'B'] as const"
        :key="g"
        :db="db"
        :group="g"
        :home="match.home"
        :away="match.away"
      />
      <p v-for="m in schedule" :key="m.id">
        {{ m.date.replace('T', ' ') }} {{ m.label }} {{ teamName(m.home) }} / {{ teamName(m.away) }}
      </p>
    </details>
    <details class="detail-credits">
      <summary>画面素材来源</summary>
      <p>
        接球手部特写取自 Keegan Jones 拍摄的腰旗橄榄球训练资料。公共领域影像，已裁切调色。
        <a href="https://www.dvidshub.net/image/9128470" target="_blank" rel="noreferrer">原图</a>
      </p>
      <p>
        拉旗特写取自 Kristen Wong 拍摄的腰旗橄榄球比赛资料。公共领域影像，已裁切调色。
        <a
          href="https://commons.wikimedia.org/wiki/File:Football_on_a_hot_summer%27s_day,_101_Days_of_Summer_Flag_Football_140803-M-TH981-001.jpg"
          target="_blank"
          rel="noreferrer"
          >原图</a
        >
      </p>
    </details>
    <slot />
  </div>
</template>
