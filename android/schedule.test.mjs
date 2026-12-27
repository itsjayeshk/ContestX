import {test} from 'node:test'
import assert from 'node:assert/strict'
import {normalize,parse,countdown,duration,refresh,agenda} from './app/src/main/assets/schedule.js'
test('countdown handles days and expired contests',()=>{
 assert.equal(countdown(90061000),'1d 01:01:01')
 assert.equal(countdown(-20),'00:00:00')
})
test('countdown rounds up and rolls over at minute and day boundaries',()=>{
 for(const [ms,expected] of [
  [1,'00:00:01'],
  [1000,'00:00:01'],
  [1001,'00:00:02'],
  [59000,'00:00:59'],
  [59999,'00:01:00'],
  [60000,'00:01:00'],
  [60001,'00:01:01'],
  [86399000,'23:59:59'],
  [86399999,'1d 00:00:00'],
  [86400000,'1d 00:00:00'],
  [86400001,'1d 00:00:01'],
  [0,'00:00:00'],
  [-1001,'00:00:00'],
 ])assert.equal(countdown(ms),expected,`${ms}ms`)
})
test('duration formats minute, hour and full-day contest lengths',()=>{
 const start=Date.UTC(2026,0,1,12)
 for(const [minutes,expected] of [[30,'30m'],[60,'1h'],[90,'1h 30m'],[1440,'24h']]){
  assert.equal(duration({start,end:start+minutes*60000}),expected,`${minutes} minutes`)
 }
})
test('reject invalid links, cancelled and sample contests',()=>{
 const row={platform:'LEETCODE',name:'Weekly',url:'https://leetcode.com/contest/weekly/',startTime:'2026-12-01T01:00Z',endTime:'2026-12-01T02:00Z'}
 assert.ok(normalize(row))
 for(const change of [{url:'https://leetcode.com.example.com/'},{cancelled:true},{isSample:true},{endTime:row.startTime}])assert.equal(normalize({...row,...change}),null)
})
test('parse provider durations and timestamps',()=>{
 const lc=parse('LEETCODE',{data:{upcomingContests:[{title:'Weekly',titleSlug:'weekly',startTime:100,duration:5400}]}})[0]
 assert.equal(lc.end-lc.start,5400000)
 const cf=parse('CODEFORCES',{result:[{name:'Round',id:1,startTimeSeconds:200,durationSeconds:7200}]})[0]
 assert.equal(cf.start,200000)
 const cc=parse('CODECHEF',{future_contests:[{contest_code:'ABC',contest_name:'Starters',contest_start_date_iso:'2026-01-01T15:00:00+05:30',contest_duration:'90'}]})[0]
 assert.equal(cc.end-cc.start,5400000)
 assert.equal(new Date(cc.start).getUTCHours(),9)
})
test('keep last known contests on network failure',async()=>{
 const before=globalThis.fetch
 try{
 globalThis.fetch=async()=>{throw Error('Offline')}
 const cache=await refresh({LEETCODE:{rows:[{start:10}]}})
 assert.ok(cache.LEETCODE.failed)
 assert.deepEqual(agenda(cache),[{start:10}])
 }finally{globalThis.fetch=before}
})
