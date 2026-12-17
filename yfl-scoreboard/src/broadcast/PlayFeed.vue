<script setup lang="ts">
import type { HighlightPlay } from './analytics'

defineProps<{
  plays: HighlightPlay[]
}>()

const kindLabels: Record<HighlightPlay['kind'], string> = {
  td: '达阵 TD',
  int: '抄截 INT',
  conv: '附加分',
  big: '大码推进',
  flag: '拉旗',
}
</script>

<template>
  <article class="broadcast-card play-feed" aria-label="关键回合战报">
    <header class="card-head">
      <div class="head-title">
        <i class="accent-slash" aria-hidden="true"></i>
        <div>
          <small>KEY PLAYS REEL</small>
          <h2>关键回合高光轴</h2>
        </div>
      </div>
      <span class="head-unit">共 {{ plays.length }} 次关键回合</span>
    </header>

    <div v-if="plays.length" class="feed-scroll" tabindex="0" role="region" aria-label="关键回合列表">
      <ol class="feed-list">
        <li
          v-for="item in plays"
          :key="item.id"
          class="feed-item"
          :class="[item.teamSide === 'home' ? 'hosts' : 'visitors', 'kind-' + item.kind]"
        >
          <div class="feed-time">
            <b>{{ item.periodLabel }}</b>
            <time>{{ item.clock }}</time>
          </div>
          <div class="feed-main">
            <div class="feed-top">
              <span class="feed-badge" :class="item.kind">{{ kindLabels[item.kind] }}</span>
              <strong class="feed-actor">
                {{ item.actorName }}
                <small v-if="item.actorJersey !== undefined">#{{ item.actorJersey }}</small>
              </strong>
              <span class="feed-team">{{ item.teamName }}</span>
            </div>
            <p class="feed-desc">
              <b>{{ item.action }}</b>
              <span v-if="item.yards !== undefined"> · {{ item.yards }} 码</span>
              <span v-if="item.points !== undefined"> · +{{ item.points }} 分</span>
              <span v-if="item.detail"> · {{ item.detail }}</span>
            </p>
          </div>
          <div v-if="item.scoreAfter" class="feed-score">{{ item.scoreAfter }}</div>
        </li>
      </ol>
    </div>
    <p v-else class="flow-empty">暂无关键回合明细记录</p>
  </article>
</template>
