import type { Gender, Rules } from './types'

/** 新比赛默认：男、女、男、女，每节 12 分钟。没有该配置的旧比赛仍按女、男、女、男和 quarterSeconds。 */
export const currentPeriods = (): NonNullable<Rules['periods']> => [
  { gender: '男', seconds: 720 },
  { gender: '女', seconds: 720 },
  { gender: '男', seconds: 720 },
  { gender: '女', seconds: 720 },
]

export function periodGender(rules: Rules, period: number): Gender | undefined {
  if (period > 4) return undefined
  if (rules.periods?.length === 4) return rules.periods[period - 1]?.gender
  return period % 2 ? '女' : '男'
}

export function periodSeconds(rules: Rules, period: number): number {
  if (period > 4) return rules.overtimeSeconds
  if (rules.periods?.length === 4 && rules.periods[period - 1]) return rules.periods[period - 1]!.seconds
  return rules.quarterSeconds
}

export function periodLabel(rules: Rules, period: number): string {
  if (period > 4) return `加时 ${period - 4}`
  const gender = periodGender(rules, period)
  return `第 ${period} 节${gender === '女' ? ' · 女生' : gender === '男' ? ' · 男生' : ''}`
}

export function scheduleText(rules: Rules): string {
  if (rules.periods?.length === 4) {
    const genders = rules.periods.map(period => period.gender === '女' ? '女' : '男').join(' / ')
    const seconds = rules.periods[0]?.seconds ?? rules.quarterSeconds
    return `四节 ${genders} · 每节 ${Math.round(seconds / 60)} 分钟`
  }
  return `四节女 / 男 / 女 / 男 · 每节 ${Math.round(rules.quarterSeconds / 60)} 分钟`
}
