export type Gender = '女' | '男'
export type Position = string
export interface Team { id: string; name: string; short: string; group: 'A' | 'B' }
export interface Player { id: string; teamId: string; name: string; number: number; gender: Gender; positions: Position[] }
export interface RulesConfirmations { extraScope?: string; finalKickPoints?: number; safetyPoints?: number; overtimePolicy?: string; conversionStats?: boolean }
export interface PeriodRule { gender: Gender; seconds: number }
export interface Rules { players: number; quarterSeconds: number; overtimeSeconds: number; touchdown: number; extra: number; safety: number; confirmed: boolean; confirmations?: RulesConfirmations; periods?: PeriodRule[] }
export const clockReasons = ['home-timeout', 'away-timeout', 'injury', 'penalty', 'referee', 'correction', 'other', 'expired', 'period', 'finished'] as const
export type ClockReason = typeof clockReasons[number]
export type ClockAction = 'start' | 'stop' | 'resume' | 'adjust' | 'reason' | 'expire'
export type ConversionKind = 'pass' | 'run' | 'interception-return' | 'safety' | 'kick' | 'other'
export type PenaltyDecision = 'accepted' | 'declined' | 'offsetting'
export type PenaltyEffect = 'retain' | 'replay' | 'possession'
export interface Roster { teamId: string; participants: string[]; field: string[] }
export type Status = '未开始' | '进行中' | '暂停' | '阶段结束' | '待确认' | '已确认' | '延期'
export type EventType = 'pass' | 'run' | 'flag' | 'interception' | 'score' | 'substitution' | 'possession' | 'clock' | 'period' | 'finish' | 'confirm' | 'forfeit' | 'correction' | 'penalty' | 'conversion' | 'position'
/** Event IDs provide insertion-order anchors; wall clocks need not be monotonic. */
export interface OccurrenceContext { possession: string; field: string[]; afterEventId?: string }
export interface Play {
  id: string; matchId: string; type: EventType; period: number; remaining: number; teamId: string;
  playerId?: string; targetId?: string; defenderId?: string; returnFlaggerId?: string; yards?: number; positions?: string[];
  result?: 'complete' | 'incomplete' | 'intercepted'; touchdown?: boolean; defensiveTouchdown?: boolean;
  occurrenceContext?: OccurrenceContext;
  totalOnly?: boolean; points?: number; scoreKind?: 'extra' | 'safety' | 'other'; turnover?: boolean; endDrive?: boolean;
  roster?: Roster[]; running?: boolean; nextPeriod?: number; status?: Status; note?: string;
  /** LAN events affect only the recording team's statistics. Legacy local events omit this. */
  recordingMode?: 'team' | 'complete'; ending?: 'flag' | 'out' | 'touchdown' | 'other'; backfillReason?: string; roundId?: string; scoreId?: string;
  clockAction?: ClockAction; clockReason?: ClockReason; clockDetail?: string; reasonPending?: boolean; previousRemaining?: number;
  penaltyName?: string; penaltyDecision?: PenaltyDecision; penaltyEffect?: PenaltyEffect; penaltyDetail?: string;
  conversionKind?: ConversionKind; conversionSuccess?: boolean; countStats?: boolean;
  sessionId?: string; role?: 'referee' | 'home' | 'away'; actorTeamId?: string;
  createdAt: string; updatedAt: string; operator: string; voided?: boolean;
}
export interface Audit { id: string; eventId: string; before: Play | null; after: Play; at: string; operator: string; reason: string; sessionId?: string; role?: 'referee' | 'home' | 'away'; teamId?: string }
export interface Match { id: string; stage: '小组赛' | '半决赛' | '决赛' | '模拟赛'; group?: 'A' | 'B'; home: string; away: string; date: string; label: string; rules: Rules; initialRoster: Roster[]; events: Play[]; audit: Audit[]; demo?: boolean }
export interface Database { schema: 1; version: number; teams: Team[]; players: Player[]; matches: Match[]; operator: string }
export interface PlayerStats { attempts: number; completions: number; passYards: number; passTD: number; intercepted: number; rushes: number; rushYards: number; rushTD: number; receptions: number; receiveYards: number; receiveTD: number; flags: number; interceptions: number; defenseTD: number }
export interface TeamStats { score: number; passYards: number; rushYards: number; touchdowns: number; extra: number; turnovers: number; drives: number }
export interface Snapshot { status: Status; period: number; remaining: number; runningSince: string | null; possession: string; drive: number; roster: Roster[]; players: Record<string, PlayerStats>; teams: Record<string, TeamStats>; quarters: Record<string, number[]>; positions: Record<string, string[]>; startedAt: string | null; endedAt: string | null }
export const eventNames: Record<EventType, string> = { pass: '传球', run: '跑球', flag: '拉旗', interception: '拦截', score: '特殊得分', substitution: '换人', possession: '球权 / Drive', clock: '计时调整', period: '换节', finish: '结束比赛', confirm: '确认赛果', forfeit: '弃赛', correction: '比分修正', penalty: '判罚', conversion: '附加档', position: '本场位置' }
