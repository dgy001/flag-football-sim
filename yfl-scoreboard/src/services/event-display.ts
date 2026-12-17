import { eventNames, type ClockReason, type Play } from '../domain/types'
import { store, teamName } from '../store'
function timeoutLabel(event:Play):string|undefined {
 if(event.clockReason!=='home-timeout'&&event.clockReason!=='away-timeout')return
 const match=store.db.matches.find(m=>m.id===event.matchId)
 return match?teamName(event.clockReason==='home-timeout'?match.home:match.away)+'暂停':undefined
}

export const clockReasonLabels: Record<ClockReason, string> = {
  'home-timeout': '球队暂停', 'away-timeout': '球队暂停', injury: '伤停', penalty: '判罚处理', referee: '裁判要求', correction: '计时纠正', other: '其他', expired: '本节时间到，待裁判确认', period: '换节', finished: '比赛结束',
}
const decisions = { accepted: '接受', declined: '拒绝', offsetting: '抵消' }
const effects = { retain: '保留本次结果', replay: '本次进攻无效 / 重打', possession: '手动调整球权' }
export const endingLabels = { flag: '拉旗结束', out: '出界', touchdown: '达阵', other: '其他结束方式' }
const conversions = { pass: '传球', run: '跑球', 'interception-return': '拦截回攻', safety: '安全分', kick: '踢球', other: '其他' }

export function displayClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

export function clockReasonText(event: Play): string {
  if (event.reasonPending) return '原因待补'
  if (event.clockReason) return [timeoutLabel(event)??clockReasonLabels[event.clockReason], event.clockDetail].filter(Boolean).join(' · ')
  if (event.type === 'clock' && (event.clockAction === 'stop' || event.clockAction === 'adjust' || !event.running && !event.clockAction)) return '旧记录未填写原因'
  return event.clockDetail ?? ''
}

export function eventTitle(event: Play): string {
  let title: string = eventNames[event.type]
  if (event.type === 'clock') {
    const actions = { start: '开始计时', resume: '恢复计时', stop: '停表', adjust: '调钟', reason: '补填停表原因', expire: '本节时间到' }
    title = event.clockAction ? actions[event.clockAction] : event.running ? '开始 / 恢复计时' : '停表'
    if (event.clockReason && event.clockAction === 'stop') title = timeoutLabel(event)??clockReasonLabels[event.clockReason]
  }
  if (event.type === 'penalty') title = `判罚：${event.penaltyEffect === 'replay' ? '重打' : event.penaltyName || '判罚记录'}`
  if (event.type === 'conversion') title = `附加档 · ${event.conversionKind ? conversions[event.conversionKind] : '未分类'} · ${event.conversionSuccess === true ? '成功' : event.conversionSuccess === false ? '失败' : '结果未填写'}`
  if (event.type === 'pass') title += ` · ${event.result === 'complete' ? '成功接球' : event.result === 'incomplete' ? '未完成' : event.result === 'intercepted' ? '被拦截' : '结果未填写'}`
  if (event.touchdown || event.defensiveTouchdown) title += event.defensiveTouchdown ? ' · 防守达阵' : ' · 达阵'
  return title + (event.voided ? '（已作废）' : '')
}

export function eventDetail(event: Play): string {
  return [
    event.type === 'clock' ? clockReasonText(event) : '',
    event.previousRemaining !== undefined ? `${displayClock(event.previousRemaining)} → ${displayClock(event.remaining)}` : '',
    event.type === 'penalty' ? [event.penaltyName, event.penaltyDecision ? decisions[event.penaltyDecision] : '', event.penaltyEffect ? effects[event.penaltyEffect] : '', event.penaltyDetail].filter(Boolean).join(' · ') : '',
    event.type === 'conversion' ? event.countStats === true ? '计入个人统计' : event.countStats === false ? '不计个人统计' : '' : '',
    event.ending ? endingLabels[event.ending] : '',
    event.returnFlaggerId ? '回攻拉旗已记录' : '',
    event.recordingMode === 'complete' && event.result === 'intercepted' && event.yards !== undefined ? `拦截回攻 ${event.yards} 码` : '',
    event.backfillReason ? `补记原因：${event.backfillReason}` : '',
    event.points !== undefined ? `${event.points} 分` : '', event.note,
  ].filter(Boolean).join(' · ')
}

export function eventAssociations(event: Play): string {
  return [`事件 ${event.id}`, event.roundId ? `进攻 ${event.roundId}` : '', event.scoreId ? `得分 ${event.scoreId}` : ''].filter(Boolean).join(' · ')
}

export function eventRecordedAt(event: Play): string {
  return `${event.operator || '未记录操作人'} · ${new Date(event.createdAt).toLocaleString('zh-CN')}`
}
