# 🏈 Flag Football Sim & YFL Scoreboard (`云谷腰旗`)

> **Draw your own 7v7 flag football routes, A/B-test plays in a physics simulation lab, and run a live league scoreboard.**
>
> *7 对 7 腰旗橄榄球比赛与战术模拟实验室：从「新手最后 12 码」入门，到自画跑线 A/B 对比推演，再到 Vue 联赛实时记分牌。*

---

### 🗂️ Two Apps, One Sideline Suite

| Directory | Stack | What It Does |
| :--- | :--- | :--- |
| [`simulator/`](./simulator) | **Vanilla JS / Node.js / HTML5** | Full 7v7 match engine, rookie 12-yard drill mode, and a **Simulation Lab** to draw custom routes and pit Playbook A vs. Playbook B |
| [`yfl-scoreboard/`](./yfl-scoreboard) | **Vue 3 + TypeScript + Vite** | League scoreboard & live match control interface for YFL |

---

### 🚀 Quick Start

#### 1. Run the 7v7 Tactics Simulator
Double-click `simulator/start_local.command` on macOS, or run:
```bash
cd simulator
node server.js --local
```

#### 2. Run the YFL League Scoreboard
```bash
cd yfl-scoreboard
npm install
npm run dev
```
