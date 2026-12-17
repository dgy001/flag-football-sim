<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { IconArrowUpRight, IconMoon, IconSun } from '@tabler/icons-vue'
import { init, store, collaboration } from './store'
import './styles/referee.css'
const route=useRoute();const display=computed(()=>route.path.startsWith('/display/'));const dark=ref(localStorage.getItem('yfl-theme')==='dark')
function theme(){document.documentElement.dataset.theme=dark.value?'dark':'light';localStorage.setItem('yfl-theme',dark.value?'dark':'light')}
onMounted(()=>{theme();void init()})
</script>
<template>
 <header v-if="!display" class="site-header"><RouterLink to="/" class="brand"><span class="brand-mark">YFL<span></span></span><span class="brand-caption">云谷腰旗橄榄球联赛<small>2026 SEASON</small></span></RouterLink><nav aria-label="主导航"><RouterLink to="/" :class="{active:route.path==='/'||route.path.endsWith('/score')}">裁判工作台</RouterLink><RouterLink to="/matches" :class="{active:route.path.startsWith('/matches')&&!route.path.endsWith('/score')}">比赛与记录</RouterLink><RouterLink to="/manage">名单与设置</RouterLink></nav><div class="header-end"><span class="local-label">{{ collaboration.mode==='lan'?'局域网协同':'本地模式' }}</span><button class="icon-button" aria-label="切换明暗主题" @click="dark=!dark;theme()"><IconSun v-if="dark" :size="19" /><IconMoon v-else :size="19" /></button></div></header>
 <div v-if="store.error" class="error-banner" role="alert">{{ store.error }}<button @click="store.error=''">关闭</button></div>
 <div v-if="!store.ready" class="loading">正在读取本地赛事数据…</div><RouterView v-else />
 <footer v-if="!display" class="site-footer"><span>YFL 2026 · 云谷学校</span><span>{{ collaboration.mode==='lan'?'数据由局域网主机保存；主机请保持运行':'数据保存在当前浏览器，请定期备份' }}</span><RouterLink to="/">返回裁判工作台 <IconArrowUpRight :size="14" /></RouterLink></footer>
</template>
