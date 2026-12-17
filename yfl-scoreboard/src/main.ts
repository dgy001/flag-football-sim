import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
const Home = () => import('./views/Home.vue')
const Referee = () => import('./views/Referee.vue')
const MatchView = () => import('./views/MatchView.vue')
const Score = () => import('./views/Score.vue')
const Manage = () => import('./views/Manage.vue')
const Display = () => import('./views/Display.vue')
import './styles/tokens.css'
const router=createRouter({history:createWebHashHistory(),routes:[{path:'/',component:Referee},{path:'/matches',component:Home},{path:'/matches/:id',component:MatchView},{path:'/matches/:id/score',component:Score},{path:'/manage',component:Manage},{path:'/display/:id',component:Display}]})
createApp(App).use(router).mount('#app')
