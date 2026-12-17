<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ClockReason } from '../domain/types'
const props=defineProps<{busy:boolean; adjusting?:boolean; teamNames?:{home:string;away:string}}>()
const emit=defineEmits<{submit:[reason:ClockReason,detail:string]}>()
const reason=ref<ClockReason|''>(''), detail=ref('')
const options=computed<{value:ClockReason;label:string}[]>(()=>[{value:'home-timeout',label:(props.teamNames?.home??'球队一')+'暂停'},{value:'away-timeout',label:(props.teamNames?.away??'球队二')+'暂停'},{value:'injury',label:'伤停'},{value:'penalty',label:'判罚处理'},{value:'referee',label:'裁判要求'},{value:'correction',label:'计时纠正'},{value:'other',label:'其他'}])
const valid=computed(()=>!!reason.value&&(reason.value!=='other'||!!detail.value.trim()))
function submit(){if(valid.value&&reason.value)emit('submit',reason.value,detail.value.trim())}
</script>
<template><form class="clock-reason-form" @submit.prevent="submit"><p class="notice">{{ adjusting?'时钟已停止；填写调整原因后保存新时间。':'时钟已停止。补齐原因前不能恢复、换节或结束比赛。' }}</p><fieldset><legend>选择停表原因（必选）</legend><div class="reason-choices"><button v-for="o in options" :key="o.value" type="button" :aria-pressed="reason===o.value" :class="{selected:reason===o.value}" @click="reason=o.value">{{ o.label }}</button></div></fieldset><label>说明{{ reason==='other'?'（必填）':'（可选）' }}<input v-model="detail" :required="reason==='other'" maxlength="300"></label><slot /><button class="button primary full" :disabled="busy||!valid">{{ busy?'保存中…':adjusting?'保存时钟与原因':'确认停表原因' }}</button></form></template>
