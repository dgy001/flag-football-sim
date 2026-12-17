<script setup lang="ts">
import { computed } from 'vue'
import { standings } from '../domain/standings'
import { store, teamName } from '../store'
const props=defineProps<{group:'A'|'B'}>();const rows=computed(()=>standings(store.db,props.group))
</script>
<template><section class="standing-section"><div class="section-title"><h2>{{ group }} 半区</h2><span>小组积分</span></div><div class="table-scroll"><table class="standings-table"><thead><tr><th>排名 / 球队</th><th>赛</th><th>胜</th><th>负</th><th>净胜</th><th>积分</th></tr></thead><tbody><tr v-for="r in rows" :key="r.teamId"><td><span class="rank">{{ r.rank??(r.played?'待定':'·') }}</span><strong>{{ teamName(r.teamId) }}</strong></td><td>{{ r.played }}</td><td>{{ r.wins }}</td><td>{{ r.losses }}</td><td>{{ r.diff>0?'+':'' }}{{ r.diff }}</td><td class="points">{{ r.points }}</td></tr></tbody></table></div><p class="muted tiny">胜 2 分 · 同分依次比较相互战绩、净胜分、总得分</p></section></template>
