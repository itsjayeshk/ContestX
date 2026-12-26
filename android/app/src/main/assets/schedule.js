import {extra} from './extra.js'
export const names={LEETCODE:'LeetCode',CODEFORCES:'Codeforces',CODECHEF:'CodeChef',ATCODER:'AtCoder',DMOJ:'DMOJ',HACKERRANK:'HackerRank',KATTIS:'Kattis'}
export const sources=Object.keys(names)

export function normalize(row){
  const {platform,name,url,cancelled,isSample}=row
  const start=Date.parse(row.startTime), end=Date.parse(row.endTime)
  if(!sources.includes(platform)||!name||!(end>start)||cancelled||isSample)return null
  const domain={ATCODER:'atcoder.jp',DMOJ:'dmoj.ca',KATTIS:'open.kattis.com'}[platform]||platform.toLowerCase()+'.com'
  if(typeof url!=='string'||!(url.startsWith('https://'+domain+'/')||url.startsWith('https://www.'+domain+'/')))return null
  return {platform,name,start,end,url,key:url.replace(/\/$/,'')}
}
export function parse(p,json){
  if(['ATCODER','DMOJ','HACKERRANK','KATTIS'].includes(p))return extra(p,json).rows.map(normalize).filter(Boolean)
  let rows
  if(p==='CODEFORCES') rows=json.result.map(c=>({name:c.name,url:'https://codeforces.com/contest/'+c.id,startTime:new Date(c.startTimeSeconds*1000).toISOString(),endTime:new Date((c.startTimeSeconds+c.durationSeconds)*1000).toISOString()}))
  if(p==='CODECHEF'){
    if(!Array.isArray(json.future_contests))throw Error('Missing schedule')
    rows=[...(json.present_contests||[]),...json.future_contests].filter(c=>c.contest_code).map(c=>({name:c.contest_name,url:'https://www.codechef.com/'+c.contest_code,startTime:c.contest_start_date_iso,endTime:c.contest_end_date_iso||new Date(Date.parse(c.contest_start_date_iso)+60000*Number(c.contest_duration)).toISOString()}))
  }
  if(p==='LEETCODE')rows=json.data.upcomingContests.map(c=>({name:c.title,url:'https://leetcode.com/contest/'+c.titleSlug+'/',startTime:new Date(c.startTime*1000).toISOString(),endTime:new Date((c.startTime+c.duration)*1000).toISOString()}))
  return rows.map(c=>normalize({...c,platform:p})).filter(Boolean)
}
async function direct(p){
  const id={CODEFORCES:1,CODECHEF:2,LEETCODE:3,ATCODER:4,DMOJ:5,HACKERRANK:6,KATTIS:7}[p]
  const res=await fetch("feed"+id,{cache:"no-store"})
  if(!res.ok)throw Error("Provider unavailable")
  return parse(p,id===4||id===7?await res.text():await res.json())
}
export async function refresh(cache){
  const result={}
  let data
  try{data=await fetch("feed0",{cache:"no-store"}).then(r=>r.json())}catch{}
  await Promise.all(sources.map(async p=>{
    const old=cache[p]?.rows||[]
    let rows,via=names[p]
    try{
      if(!data?.freshness?.some(f=>f.platform===p&&!f.stale&&f.lastStatus!=='FAILED'))throw Error()
      rows=data.contests.filter(c=>c.platform===p).map(normalize).filter(Boolean)
      via="ContestX"
    }catch{
      try{rows=[...old.filter(c=>c.end<Date.now()),...await direct(p)]}
      catch{result[p]={...cache[p],rows:old,failed:true};return}
    }
    result[p]={rows:[...new Map(rows.filter(c=>c.end>Date.now()-30*86400000).map(c=>[c.key,c])).values()],time:Date.now(),via}
  }))
  return result

}
export function countdown(ms){
  let t=Math.max(0,Math.ceil(ms/1000))
  const days=Math.floor(t/86400)
  return (days?days+'d ':'')+[Math.floor(t/3600)%24,Math.floor(t/60)%60,t%60].map(v=>String(v).padStart(2,'0')).join(':')
}
export function duration(c){
  const m=Math.round((c.end-c.start)/60000)
  return [m>=60?Math.floor(m/60)+'h':'',m%60?m%60+'m':''].filter(Boolean).join(' ')
}
export function agenda(cache){return Object.values(cache).flatMap(x=>x.rows).sort((a,b)=>a.start-b.start)}
