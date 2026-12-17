import { build } from 'vite'
import type { Rollup } from 'vite'
import vue from '@vitejs/plugin-vue'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { seed } from '../src/data/seed'
import { withExhibition } from '../src/broadcast/exhibition'

const db = withExhibition(seed())
db.operator = ''
db.matches = db.matches
  .filter((match) => match.id !== 'demo')
  .map((match) => ({
    ...match,
    audit: [],
    events: match.events.map((event) => ({ ...event, note: undefined, operator: '' })),
  }))
const playerIds = new Set(db.matches.flatMap((m) => m.initialRoster.flatMap((r) => r.participants)))
db.players = db.players.filter((p) => !p.id.startsWith('demo-') || playerIds.has(p.id))

const result = (await build({
  configFile: false,
  plugins: [vue()],
  define: {
    'process.env.NODE_ENV': '"production"',
    __PUBLIC_FIXTURES__: JSON.stringify(db),
    __VUE_OPTIONS_API__: true,
    __VUE_PROD_DEVTOOLS__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
  },
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: Infinity,
    minify: 'esbuild',
    lib: { entry: resolve('src/broadcast/offline.ts'), name: 'YFLBroadcast', formats: ['iife'] },
  },
})) as Rollup.RollupOutput | Rollup.RollupOutput[]
const bundle = (Array.isArray(result) ? result[0]! : result).output
const js = bundle.find((item) => item.type === 'chunk')
const css = bundle.find((item) => item.type === 'asset' && item.fileName.endsWith('.css'))
if (!js || !css || css.type !== 'asset') throw new Error('未能生成大屏脚本或样式')
const licenses = await Promise.all(
  ['CREDITS.txt', 'Archivo-LICENSE.txt', 'BarlowCondensed-LICENSE.txt'].map((name) =>
    readFile('src/broadcast/assets/' + name, 'utf8'),
  ),
)
const out = resolve(process.argv[2] ?? 'dist/YFL-TV.html')
await mkdir(dirname(out), { recursive: true })
await writeFile(
  out,
  `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#070b14"><title>YFL 赛事大屏 · 云谷腰旗橄榄球联赛</title><!-- Broadcast graphics attribution and font licenses:\n${licenses.join('\n').replaceAll('--', '—')}\n--><style>html,body{margin:0;background:#070b14}${css.source}</style></head><body><div id="app"></div><script>${js.code.replace(/<\/script/gi, '<\\/script')}</script></body></html>`,
)
console.log(out)
