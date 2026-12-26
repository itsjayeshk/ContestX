// Shared between the Android client and the Next.js schedule worker.
const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'",'#x27':"'",nbsp:' '}
const label = text => text.replace(/<[^>]+>/g,'').replace(/&([^; ]+);/g,(all,k)=>entities[k]??all).trim()
const iso = n => new Date(n*1000).toISOString()
export function extra(platform,body,now=Date.now(),days=30){
  const rows=new Map()
  let skipped=0
  function add(id,name,from,to,root){
    const start=Date.parse(from), end=Date.parse(to)
    if(start>now+366*86400000)return
    if(!/^[\w-]+$/.test(id||'')||typeof name!=='string'||!name.trim()||!(end>start)){skipped++;return}
    if(end<now-days*86400000||start>now+366*86400000)return
    rows.set(id,{id,name:name.trim(),platform,startTime:from,endTime:to,url:root+id})
  }
  if(platform==='DMOJ'){
    if(body.data?.has_more||!Array.isArray(body.data?.objects))throw Error('Incomplete DMOJ list')
    for(const c of body.data.objects)add(c.key,c.name,c.start_time,c.end_time,'https://dmoj.ca/contest/')
  }else if(platform==='HACKERRANK'){
    if(!Array.isArray(body.models))throw Error('Invalid HackerRank list')
    for(const c of body.models)if(c.visible===true)
      add(c.slug,c.name,c.get_starttimeiso,c.get_endtimeiso,'https://www.hackerrank.com/contests/')
  }else{
    const at=platform==='ATCODER'
    const tables=at?['contest-table-upcoming','contest-table-active','contest-table-recent']:['table-contests-upcoming','table-contests-ongoing','table-contests-past']
    let found=false
    for(const key of tables){
      const section=body.split('id="'+key+'"')[1]?.split('</table>')[0]
      if(!section)continue
      if(key.endsWith('upcoming')||key.endsWith('ongoing')||key.endsWith('active'))found=true
      for(const row of section.split('</tr>')){
        if(row.includes('href="/past-contests"')||!row.includes('<td'))continue
        const link=row.match(/href="\/contests\/([\w-]+)"[^>]*>(.*?)<\/a>/s)
        if(!link){skipped++;continue}
        if(at){
          const t=row.match(/<time[^>]*>([\d-]+) ([\d:]+)([+-]\d\d)(\d\d)<\/time>/)
          const len=row.match(/<td[^>]*>\s*(\d+):(\d\d)\s*<\/td>/)
          if(!t||!len){skipped++;continue}
          const start=t[1]+'T'+t[2]+t[3]+':'+t[4]
          add(link[1],label(link[2]),start,iso(Date.parse(start)/1000+3600*Number(len[1])+60*Number(len[2])),'https://atcoder.jp/contests/')
        }else{
          // Kattis omits today's date and lists only the end time for some past rounds.
          const times=[]
          for(const [,column,day,clock,zone] of row.matchAll(/data-col="(start|end)">\s*(?:(\d{4}-\d\d-\d\d) )?(\d\d:\d\d:\d\d) (CEST|CET|UTC)/g)){
            const hours={CEST:2,CET:1,UTC:0}[zone]
            const date=day||new Date(now+hours*3600000).toISOString().slice(0,10)
            times[column==='start'?0:1]=date+'T'+clock+({CEST:'+02:00',CET:'+01:00',UTC:'Z'})[zone]
          }
          const len=row.match(/data-col="length">\s*(\d+):(\d+):(\d+)/)
          if(len){
            const seconds=3600*Number(len[1])+60*Number(len[2])+Number(len[3])
            if(!times[1]&&times[0])times[1]=iso(Date.parse(times[0])/1000+seconds)
            if(!times[0]&&times[1])times[0]=iso(Date.parse(times[1])/1000-seconds)
          }

          if(times[1]&&Date.parse(times[1])-Date.parse(times[0])>31*86400000)continue
          add(link[1],label(link[2]),times[0],times[1],'https://open.kattis.com/contests/')
        }
      }
    }
    if(!found||skipped)throw Error('Schedule markup changed for '+platform)
  }
  return {rows:[...rows.values()],skipped}
}
