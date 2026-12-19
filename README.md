# 云谷腰旗 · Flag Football Lab

Draw a route, play the last 12 yards, then replay the same situation with a different playbook. The simulator and the league scoreboard run independently.

![云谷腰旗的比赛、战术和训练入口](docs/preview.webp)

## 第一次上场

使用 Node.js 24.15+ 或 26。在仓库根目录运行

```sh
cd simulator
node server.js --local
```

打开终端显示的地址，通常是 [localhost:8080](http://localhost:8080/)。选择「新手 · 最后 12 码」练习第一球，或进入 [模拟实验室](http://localhost:8080/lab) 比较跑线。默认只连接本机，3D 球场需要 WebGL 2。模拟结果反映游戏内规则，未经过真实赛事数据校准。

**English quick start** · Run the commands above and use the first button to start a match. The simulator bundles its dependencies. See [controls, replay and multiplayer](simulator/README.md).

## League scoreboard

In a second terminal, start from the repository root. The Vue scoreboard has its own dependencies and test suite.

```sh
cd yfl-scoreboard
npm ci
npm run dev
```

Read the [match-day guide](yfl-scoreboard/README现场使用.md) before starting LAN mode. Keep live match records and credentials out of Git.

## Verify a change

| Directory | Command | Coverage |
| --- | --- | --- |
| [simulator](simulator/) | `node --test tests/*.test.cjs` | Match rules, drills, passing, replays and local clients |
| [yfl-scoreboard](yfl-scoreboard/) | `npm test` | Scoring, storage, match state and views |
| [yfl-scoreboard](yfl-scoreboard/) | `npm run lint && npm run build` | Lint, Vue types and production bundle |
