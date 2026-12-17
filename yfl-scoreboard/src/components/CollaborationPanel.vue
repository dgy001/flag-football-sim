<script setup lang="ts">
import { computed, ref } from 'vue'
import { collaboration, connectSession, leaveSession } from '../services/collaboration'
const props=defineProps<{matchId:string;canLeave:()=>boolean}>()
const operator=ref('');const busy=ref(false);const error=ref('')
const joined=computed(()=>collaboration.session?.matchId===props.matchId)
const online=computed(()=>['connected','saving','saved'].includes(collaboration.status))
async function connect(){if(!operator.value.trim()||!props.canLeave())return;busy.value=true;error.value='';try{await connectSession(props.matchId,operator.value.trim())}catch(e){error.value=e instanceof Error?e.message:String(e)}finally{busy.value=false}}
async function leave(){if(!props.canLeave())return;try{await leaveSession()}catch(e){error.value=e instanceof Error?e.message:String(e)}}
</script>
<template>
<section v-if="collaboration.mode==='lan'" class="collaboration-panel" aria-label="局域网互联">
<header><div><strong>{{ joined?'共同记分 · '+collaboration.session?.operator:'局域网互联' }}</strong><span class="sync-state" role="status">{{ collaboration.status==='saving'?'正在保存…':collaboration.status==='saved'?'已保存到主机':online?'已连接主机':collaboration.status==='connecting'?'正在连接…':'连接中断 · 未提交记录请保留' }}</span></div><button v-if="joined" @click="leave">退出记分</button></header>
<form v-if="!joined" @submit.prevent="connect"><label><span class="connection-name-label">操作员名称</span><input v-model="operator" required maxlength="40" placeholder="你的姓名"></label><button class="button primary" :disabled="busy||!operator.trim()">{{ busy?'正在加入…':'加入共同记分' }}</button></form>
<p v-if="error" class="error-text" role="alert">{{ error }}</p>
</section>
</template>
