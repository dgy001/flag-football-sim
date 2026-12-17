import type { Player, Play } from './types'
export type Action = 'pass'|'receive'|'run'|'touchdown'|'flag'|'interception'|'score'|'substitution'
export function recommendedActions(player:Player, possession:string):Action[]{
 if(possession&&possession!==player.teamId)return ['flag','interception','score']
 if(player.positions.includes('QB'))return ['pass','run','touchdown']
 if(player.positions.includes('RB'))return ['run','receive','touchdown']
 if(player.positions.includes('WR'))return ['receive','run','touchdown']
 return ['run','pass','score']
}
export function actionPayload(action:Action,player:Player,values:Partial<Play>,method:'run'|'receive'='run'):Partial<Play>{
 const base:Partial<Play>={type:action==='receive'?'pass':action==='touchdown'?(method==='receive'?'pass':'run'):action,teamId:player.teamId,playerId:player.id}
 if(action==='receive'||(action==='touchdown'&&method==='receive')){base.playerId=values.playerId;base.targetId=player.id}
 return {...base,...values,...(action==='touchdown'?{touchdown:true}:{})}
}
