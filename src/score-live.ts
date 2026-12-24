export type LiveScore={score:number;platform:string;source:string;checkedAt:string};
export type ScoreCheckpoint={version:1;scores:Record<string,LiveScore>;attempts:Record<string,string>};
export const validScore=(score:unknown):score is number=>typeof score==='number'&&Number.isInteger(score)&&score>0&&score<=100;
export function scoreEntries(data:unknown):Map<string,number>{
 if(!data||typeof data!=='object')return new Map();
 const input=data as Partial<ScoreCheckpoint>;
 if(input.version!==1||!input.scores||typeof input.scores!=='object'||Array.isArray(input.scores))return new Map();
 return new Map(Object.entries(input.scores).filter(([id,v])=>/^(?:\d{1,20}|(?:nintendo|playstation|steam):[A-Za-z0-9_:-]{1,120})$/.test(id)&&v&&validScore(v.score)&&typeof v.checkedAt==='string'&&Number.isFinite(Date.parse(v.checkedAt))&&typeof v.platform==='string'&&typeof v.source==='string').map(([id,v])=>[id,v.score]));
}
