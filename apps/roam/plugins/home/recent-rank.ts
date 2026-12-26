/** Both source lists are the server's authorized, unarchived Selection projections. */
type RecentRow={readonly row:string;readonly touchedAt:number;readonly marks:Readonly<Record<string,unknown>>};
function valid(at:unknown):number {return typeof at==="number"&&Number.isFinite(at)&&at>0?at:0;}
export function recentAt(row:RecentRow,mark:string):number {return Math.max(valid(row.touchedAt),valid(row.marks[mark]));}
export function rankRecent<T extends RecentRow>(active:readonly T[],opened:readonly T[],mark:string,limit:number):T[]{
  const unique=new Map<string,T>();
  for(const row of [...active,...opened]){
    const before=unique.get(row.row);
    if(before===undefined||recentAt(row,mark)>recentAt(before,mark))unique.set(row.row,row);
  }
  return [...unique.values()].sort((a,b)=>recentAt(b,mark)-recentAt(a,mark)||(a.row<b.row?-1:a.row>b.row?1:0)).slice(0,limit);
}
