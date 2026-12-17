<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import type { Database } from '../domain/types'
import { importBackup } from '../services/export'
import { showcaseId, withExhibition } from './exhibition'
import BroadcastBoard from './BroadcastBoard.vue'

declare const __PUBLIC_FIXTURES__: Database
const db = shallowRef(__PUBLIC_FIXTURES__)
const detailedOfficial = db.value.matches.find(
  (m) => !m.demo && m.events.some((e) => !e.voided && ['pass', 'run', 'flag', 'interception'].includes(e.type)),
)
const selected = ref(
  detailedOfficial?.id ??
    db.value.matches.find((m) => m.id === showcaseId)?.id ??
    db.value.matches.find((m) => m.events.length && !m.demo)?.id ??
    db.value.matches[0]?.id,
)
const match = computed(() => db.value.matches.find((m) => m.id === selected.value))
const source = ref('离线赛事档案')
const error = ref('')
let request = 0
async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const id = ++request
  error.value = ''
  try {
    const next = await importBackup(file)
    if (id !== request) return
    const best =
      next.matches.find(
        (m) => !m.demo && m.events.some((e) => !e.voided && (e.playerId || e.targetId || e.defenderId)),
      ) ??
      next.matches.find((m) => m.id === selected.value) ??
      next.matches[0]
    if (!best) throw new Error('这份备份里没有比赛')
    db.value = withExhibition(next)
    selected.value = best.id
    source.value = '本地备份 · ' + file.name
    input.closest('dialog')?.close()
  } catch (e) {
    if (id === request) error.value = e instanceof Error ? e.message : '无法读取比赛备份'
  } finally {
    input.value = ''
  }
}
</script>
<template>
  <BroadcastBoard v-if="match" :db="db" :match="match" :source="source" @select="(id) => (selected = id)">
    <template #archive>
      <div class="archive-load">
        <label>读取记分台 JSON 备份<input type="file" accept=".json,application/json" @change="loadFile" /></label>
        <p v-if="error" role="alert">{{ error }}</p>
      </div>
    </template>
  </BroadcastBoard>
</template>
