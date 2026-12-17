<script setup lang="ts">
import type { Play } from '../domain/types'
import { playerName, teamName } from '../store'
import { displayClock, eventTitle, eventDetail, eventAssociations, eventRecordedAt } from '../services/event-display'
defineProps<{events:Play[]; editable:boolean; busy:boolean; canEdit?:(event:Play)=>boolean; undoLabel?:string; canUndo?:boolean}>()
defineEmits<{undo:[];edit:[event:Play]}>()
</script>
<template>
<section class="official-timeline">
  <header><h2>最近记录 <span>{{ events.length }}</span></h2><button :disabled="busy||!events.length||!editable||canUndo===false" @click="$emit('undo')">{{ undoLabel||'撤销最近操作' }}</button></header>
  <article v-for="e in events.slice(0,5)" :key="e.id" :class="{'voided-event':e.voided}">
    <span class="timeline-clock">{{ e.period>4?'OT'+(e.period-4):'Q'+e.period }} {{ displayClock(e.remaining) }}</span>
    <div>
      <strong>{{ eventTitle(e) }}</strong>
      <p>{{ e.playerId?playerName(e.playerId):teamName(e.teamId) }}{{ e.targetId?' → '+playerName(e.targetId):'' }}{{ e.yards!==undefined?' · '+e.yards+' 码':'' }}{{ e.roundId?' · 进攻 '+e.roundId:'' }}</p>
      <p v-if="e.reasonPending" class="error-text">停表原因待补</p>
      <p v-else-if="e.type==='clock'">{{ eventDetail(e) }}</p>
      <details><summary>记录详情</summary><p v-if="e.type!=='clock'||e.reasonPending">{{ eventDetail(e) }}</p><p>{{ eventRecordedAt(e) }}</p><p>{{ eventAssociations(e) }}</p><p v-if="e.defenderId">防守球员：{{ playerName(e.defenderId) }}</p></details>
    </div>
    <button v-if="editable&&!e.voided&&(!canEdit||canEdit(e))" :disabled="busy" @click="$emit('edit',e)">修正</button>
  </article>
  <p v-if="!events.length" class="empty">还没有比赛记录，开赛后选择球员开始记录。</p>
</section>
</template>
<style scoped>
details{font-size:12px;color:var(--muted);margin-top:6px}summary{cursor:pointer}.voided-event{border-left:3px solid var(--muted);padding-left:8px}details p{overflow-wrap:anywhere}
</style>
