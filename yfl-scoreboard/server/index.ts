import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { HttpError, SharedService } from './service'
import type { Command } from '../src/domain/collaboration'
async function body(req: IncomingMessage) { let text = ''; for await(const chunk of req) { text += chunk; if(text.length > 10_000_000) throw new HttpError(413, '请求过大') } try { return JSON.parse(text || '{}') } catch { throw new HttpError(400, 'JSON 无效') } }
export function apiHandler(service: SharedService) {
 return async(req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? '/', 'http://localhost'); if(!url.pathname.startsWith('/api/')) return false
  const send = (status: number, data: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)) }
  try {
   // Browser mutation requests must originate from this same host.
   if(req.method === 'POST' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new HttpError(403, '仅接受同源请求')
   const token = req.headers.authorization?.replace(/^Bearer /, '') ?? ''
   if(url.pathname === '/api/health') send(200, { service: 'yfl-scoreboard', serverNow: Date.now() })
   else if(url.pathname === '/api/state' && req.method === 'GET') { await service.expireDue(); send(200, service.state(token)) }
   else if(url.pathname === '/api/events' && req.method === 'GET') {
    const eventToken = url.searchParams.get('token'); if(eventToken) service.session(eventToken)
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' }); res.write('data: ready\n\n')
    const notify = () => res.write('data: changed\n\n'); service.listeners.add(notify)
    const timer = setInterval(()=>res.write(': heartbeat\n\n'), 15000); req.on('close', ()=>{ clearInterval(timer); service.listeners.delete(notify) })
   } else if(req.method === 'POST') {
    const data = await body(req)
    if(url.pathname === '/api/sessions/connect') send(200, await service.connect(data.matchId, data.operator))
    else if(url.pathname === '/api/sessions/create') send(200, await service.create(data.matchId, data.operator, data.hostKey))
    else if(url.pathname === '/api/sessions/join') send(200, await service.join(data.code, data.operator))
    else if(url.pathname === '/api/sessions/leave') send(200, await service.leave(token))
    else if(url.pathname === '/api/commands') send(200, await service.command(token, data as Command))
    else send(404, { error: '接口不存在' })
   } else send(404, { error: '接口不存在' })
  } catch(error) { send(error instanceof HttpError ? error.status : 400, { error: error instanceof Error ? error.message : String(error) }) }
  return true
 }
}
export async function start() {
 const dataFile = resolve(process.env.YFL_DATA ?? 'server/data/state.json')
 const service = await new SharedService(dataFile, process.env.YFL_HOST_KEY).init()
 const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' })
 const api = apiHandler(service)
 const server = createServer((req,res)=>{ void api(req,res).then(handled=>{ if(!handled) vite.middlewares(req,res) }) })
 const clockTimer = setInterval(() => { void service.expireDue().catch(error => console.error('自动停表保存失败', error)) }, 250)
 clockTimer.unref(); server.on('close', () => clearInterval(clockTimer))
 const port = Number(process.env.PORT ?? 5173); server.listen(port, '0.0.0.0', ()=>{
  const address = server.address(); const actualPort = address && typeof address !== 'string' ? address.port : port
  console.log(`裁判主机管理密钥：${service.hostKey}\n数据文件：${dataFile}\n本机：http://localhost:${actualPort}`)
  try { for(const rows of Object.values(networkInterfaces())) for(const row of rows ?? []) if(row.family === 'IPv4' && !row.internal) console.log(`局域网：http://${row.address}:${actualPort}`) } catch { console.log('无法自动读取网卡，请使用本机的局域网 IP 访问') }
 })
 return { server, vite, service }
}
if(process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) void start()
