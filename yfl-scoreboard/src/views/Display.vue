<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BroadcastBoard from '../broadcast/BroadcastBoard.vue'
import { store, collaboration } from '../store'
import { withExhibition } from '../broadcast/exhibition'
const db = computed(()=>withExhibition(store.db))
const route = useRoute()
const router = useRouter()
const match = computed(() => db.value.matches.find(m=>m.id===route.params.id))
const sync = computed(() => collaboration.mode==='local' ? '本机记分台同步' : collaboration.status==='disconnected' ? '主机已断线 · 显示上次比分' : '局域网记分台同步')
</script>
<template>
  <BroadcastBoard v-if="match" :db="db" :match="match" :source="sync" :server-offset="collaboration.mode==='lan'?collaboration.serverOffset:0" desk @select="id=>router.push('/display/'+encodeURIComponent(id))" @desk="router.push('/')" />
  <main v-else class="page">找不到比赛。<RouterLink to="/">返回裁判工作台</RouterLink></main>
</template>
