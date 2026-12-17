const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),crypto=require('crypto')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,acceptDownloads:false})
try{
const p=await b.newPage({viewport:{width:320,height:780}})
const pw=crypto.randomBytes(16).toString('hex')
p.setDefaultTimeout(15000)
let errors=[]
p.on('pageerror',e=>errors.push(e.message))
await p.route('**/rpc',async r=>{
const {id,method}=r.request().postDataJSON()
const value={getGenesisHash:'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',getAccountInfo:{context:{slot:1},value:null},getMinimumBalanceForRentExemption:432600,getBalance:{context:{slot:1},value:0},getTokenAccountsByOwner:{context:{slot:1},value:[]},getSignaturesForAddress:[]}
assert(method in value,method)
await r.fulfill({json:{id,jsonrpc:'2.0',result:value[method]}})
})
await p.addInitScript(()=>{const make=URL.createObjectURL;URL.createObjectURL=function(blob){window.exported=blob.text();return make.call(URL,blob)}});await p.goto('http://127.0.0.1:4335')
async function open(){await p.fill('#password',pw);await p.click('#open');await p.waitForSelector('#dashboard:not([hidden]) #refresh:enabled');return p.getAttribute('#address','title')}
async function lock(){await Promise.all([p.waitForEvent('load'),p.click('#lock')]);await p.waitForSelector('#saved')}
const a=await open(),file={name:'test.json',mimeType:'application/json',buffer:Buffer.from(await p.evaluate(()=>window.exported))};assert.equal(JSON.parse(file.buffer).version,1);console.log('Backup blob verified')

let loads=0
p.on('load',()=>loads++)
for(const width of [375,1280]){
await p.setViewportSize({width,height:800})
for(const tab of ['overview','fees','security','payment']){
 await p.click('[data-tab='+tab+']')
 await p.click('#refresh')
 await p.waitForSelector('#refresh:enabled')
 assert.equal(await p.isVisible('#'+tab),true)
 assert.equal(await p.getAttribute('#address','title'),a)
}}
assert.equal(loads,0)
console.log('Refresh passed 8 times')

const check=async()=>{
 await p.reload()
 await p.waitForSelector('#resumeUnlock:enabled')
 assert.equal(await p.getAttribute('#address','title'),a)
 for(const id of ['#password','#send','#fund','#backup','[data-go=payment]'])assert.equal(await p.isVisible(id),false,id)
 const data=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('qv.publicView')))
 assert.deepEqual(Object.keys(data).sort(),['address','key','last'])
 assert.equal(data.address,a)
 return data.last
}
const last=await check()
assert.equal(await check(),last)
await p.click('#resumeUnlock')
assert.equal(await open(),a)
await check()
await lock()
await p.reload()
assert(await p.isVisible('#password'))
assert.equal(await open(),a)
await p.evaluate(()=>{const k='qv.publicView',d=JSON.parse(sessionStorage.getItem(k));d.last-=301000;sessionStorage.setItem(k,JSON.stringify(d))})
await p.reload()
assert(await p.isVisible('#password'))
assert.deepEqual(errors,[])
console.log('PASS repeated reload, no signing actions, unlock, manual lock, idle expiry')
}finally{await b.close()}
})()
