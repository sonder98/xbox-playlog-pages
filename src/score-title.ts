const roman:Record<string,string>={ii:'2',iii:'3',iv:'4',vi:'6',vii:'7',viii:'8',ix:'9'};
export function exactScoreTitle(name:string):string {
 return name.replace(/[™®©]/g,'').normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
}
const aliases:Record<string,string>={
 'senuas saga hellblade 2':'hellblade 2 senuas saga',
 'call of duty black ops 6 launcher':'call of duty black ops 6',
 'sekiro shadows die twice goty edition':'sekiro shadows die twice',
 'sekiro shadows die twice game of the year edition':'sekiro shadows die twice'
};
export function scoreTitle(name:string):string {
 let key=exactScoreTitle(name);
 key=key.replace(/\b(?:for )?windows(?: 10| 11)?$/,'').trim();
 key=key.replace(/\b(?:digital standard edition|standard edition)$/,'').trim();
 key=key.split(' ').map(token=>Object.hasOwn(roman,token)?roman[token]:token).join(' ');
 return Object.hasOwn(aliases,key)?aliases[key]:key;
}
export function uniqueScoreMatch<T>(title:string,candidates:readonly T[],name:(item:T)=>string):T|null {
 const exact=exactScoreTitle(title),key=scoreTitle(title);
 if(!exact||!key)return null;
 const first=candidates.filter(item=>exactScoreTitle(name(item))===exact);
 if(first.length)return first.length===1?first[0]:null;
 const next=candidates.filter(item=>scoreTitle(name(item))===key);
 return next.length===1?next[0]:null;
}
