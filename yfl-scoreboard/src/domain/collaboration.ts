import type { Database, Play, Rules, Roster, Player, Team, OccurrenceContext } from './types'
export type Role = 'referee' | 'home' | 'away'
export interface Session { id: string; role: Role; teamId: string; matchId: string; operator: string }
export type PlayInput = Omit<Play, 'id' | 'matchId' | 'createdAt' | 'updatedAt' | 'operator'> & { id?: string }
/** Captured occurrence context; id and links are retained across transport retries. */
export interface CompletePlayInput {
 id?: string; type: 'pass' | 'run'; teamId: string; playerId: string; targetId?: string; defenderId?: string; returnFlaggerId?: string;
 result?: 'complete' | 'incomplete' | 'intercepted'; yards?: number; ending?: 'flag' | 'out' | 'touchdown' | 'other';
 note?: string; defensiveTouchdown?: boolean; period: number; remaining: number;
 context: OccurrenceContext; roundId?: string; scoreId?: string; backfillReason?: string;
}
export type Management = { kind: 'prepare'; matchId: string; rules: Rules; initialRoster: Roster[] } | { kind: 'players'; players: Player[] } | { kind: 'teams'; teams: Team[] } | { kind: 'resetDemo'; matchId: string }
export interface ClockIntent { action: import('./types').ClockAction; eventId?: string; reason?: import('./types').ClockReason; detail?: string; remaining?: number }
export interface ClockContext { id: string; at: string; operator: string; sessionId?: string; role?: Role; actorTeamId?: string }
export type TransactionChange = { kind: 'revise'; eventId: string; patch: Partial<Play> } | { kind: 'add'; play: PlayInput }
export type Command = { id: string } & (
 { kind: 'completePlay'; matchId: string; play: CompletePlayInput; expectedVersion: number } |
 ({ kind: 'clock'; matchId: string; expectedVersion?: number } & ClockIntent) |
 { kind: 'transaction'; matchId: string; expectedVersion: number; reason: string; changes: TransactionChange[] } |
 { kind: 'add'; matchId: string; play: PlayInput; expectedVersion?: number } |
 { kind: 'revise'; matchId: string; eventId: string; expectedVersion: number; patch: Partial<Play>; reason: string } |
 { kind: 'reopen'; matchId: string; expectedVersion: number; reason: string } |
 { kind: 'manage'; expectedVersion: number; changes: Management[] } |
 { kind: 'import'; expectedVersion: number; database: Database })
export interface SharedState { db: Database; serverGeneration?: string; serverNow: number; session?: Session }
