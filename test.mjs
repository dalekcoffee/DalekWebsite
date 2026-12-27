import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME || '/usr/bin/chromium',args:['--no-sandbox']})
const base=process.env.TEST_BASE || 'http://localhost:3000/'
try{
for(const width of [1366,375]){
const p=await browser.newPage({viewport:{width,height:900}})
p.on('pageerror',err=>{throw err})
await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
// Test poster links with sample data and real pointer hit testing.
await p.goto(base+'?mock=1')
await p.getByText("Recently watched",{exact:true}).waitFor({timeout:5000})
assert.equal(await p.locator("#dks-watch-tabs").count(),0)
await p.locator("#dks-watch-strip .dks-seemore-box").waitFor({timeout:5000})
assert(await p.locator("#dks-watch-strip .dks-poster-title").filter({hasText:"Blade Runner 2049"}).count())
for(const zone of ['watch','fav']){
 await p.mouse.move(1,1)
 await p.locator("#dks-"+zone+"-detail").evaluate(el=>el.scrollIntoView({block:"center"}))
 const links=p.locator('#dks-'+zone+'-detail .dks-btn')
 await links.first().waitFor({timeout:5000})
 assert(await links.count()>=3)
 for(const link of await links.all()){
   assert.match(await link.getAttribute('href'),/^https:\/\//)
   assert.equal(await link.getAttribute('target'),'_blank')
   await link.click({trial:true,timeout:3000})
 }
}
const titles=p.locator('#dks-fav-strip .dks-poster-title')
assert.equal(await titles.count(),11)
const sort=p.locator('#dks-sort')
assert.equal(await sort.inputValue(),'high')
for(const [order,first] of [['low','Ex-Arm'],['az','Arcane'],['latest','Ex-Arm']]){
 await sort.selectOption(order)
 assert.equal(await titles.first().innerText(),first)
}
await p.click('#dks-hearts')
assert.equal(await titles.count(),5)
await p.click('#dks-reviews')
assert.equal(await titles.count(),4)
await p.click('#dks-fav-filters [data-f=anime]')
assert.equal(await titles.count(),3)
await titles.filter({hasText:'Vinland Saga'}).click({timeout:4000})
const spoiler=p.locator('#dks-fav-detail .dks-spoiler').first()
assert.doesNotMatch(await spoiler.getAttribute('class',{timeout:3000}),/revealed/)
await spoiler.click()
assert.match(await spoiler.getAttribute('class'),/revealed/)
await p.evaluate(()=>sessionStorage.clear())
for(const path of ['','?view=profile','stash/','about/','links/','projects/','trading/']){
await p.goto(base+path)
assert.equal(await p.locator('nav a[href="/trading/"]').count(),1)
assert.equal(await p.locator('#dc-trade').count(),path==='trading/'?1:0)
assert.equal(await p.locator("header a[href*=twitch]").count(),0)
assert(await p.locator(".atmosphere").isHidden())
console.log(width,path,await p.locator('h1:visible').innerText(),await p.evaluate(()=>document.body.scrollWidth))
assert.equal(await p.evaluate(()=>document.body.scrollWidth),width)
if(!path){
 assert.equal(await p.locator(".hero #hs-container").count(),1)
 assert.equal(await p.locator("h1:visible").innerText(),"Welcome to the Café")
 const accent=await p.locator(".primary").first().evaluate(el=>getComputedStyle(el).backgroundColor)
 const scenes=await p.locator('#scene option').evaluateAll(nodes=>nodes.map(n=>n.value))
 assert.equal(await p.inputValue('#scene'),'roast')
 assert.equal(await p.inputValue("#mode"),"season")
 assert.equal(await p.inputValue("#season"),"auto")
 const month=Number(new Date().toLocaleString("en-US",{timeZone:"America/Chicago",month:"numeric"}))
 assert.equal(await p.locator("html").getAttribute("data-effect"),["Snow","Spring","Summer","Autumn"][Math.floor(month%12/3)])
 assert.equal(await p.locator("#air").evaluate(el=>getComputedStyle(el).zIndex),"2")
 await p.route("**/MOTD.txt",r=>r.fulfill({body:"I'm plotting things" }))
 await p.goto(base+"?debug=1")
 await p.locator(".copy #hs-motd-text").filter({hasText:"Hi! I'm Dalek, I'm plotting things"}).waitFor({timeout:5000})
 assert(await p.evaluate(()=>document.querySelector("#hs-status").getBoundingClientRect().top>=document.querySelector("#hs-clock").getBoundingClientRect().bottom))
 assert(await p.locator(".atmosphere").isVisible())
 for(const scene of scenes){
   if(scene==='roast'){
     await p.locator('#scenery').evaluate(async el=>{
       if(getComputedStyle(el).filter!=="blur(4px)")throw Error("Expected original café blur")
       const img=new Image()
       img.src=getComputedStyle(el).backgroundImage.split('"')[1]
       await img.decode()
     })
     continue
   }
   await p.selectOption('#scene',scene)
   assert.equal(await p.locator('#scenery svg').count(),2)
   if(scene!=='glow')assert(await p.locator('#scenery svg path,#scenery svg rect').count()>0)
   assert.equal(await p.locator('#backdrop img,#backdrop image').count(),0)
 }
 await p.selectOption("#scene","city")
 await p.selectOption("#mode","weather")
 await p.selectOption("#period","Night")
 await p.selectOption("#weather","Clear")
 assert.equal(await p.locator('html').getAttribute('data-effect'),null)
 await p.click('[data-step="1"]')
 assert.equal(await p.inputValue('#scene'),'neon')
 await p.click('[data-step="-1"]')
 assert.equal(await p.inputValue('#scene'),'city')
 await p.selectOption("#period","Sunset")
 await p.selectOption("#weather","Rain")
 assert.equal(await p.locator("html").getAttribute("data-effect"),"Rain")
 await p.selectOption("#mode","season")
 await p.selectOption("#season","Summer")
 assert.equal(await p.locator(".primary").first().evaluate(el=>getComputedStyle(el).backgroundColor),accent)
 assert.equal(await p.locator("#backdrop").evaluate(el=>getComputedStyle(el).zIndex),"-1")
 assert.equal(await p.locator("#hs-container").evaluate(el=>getComputedStyle(el).borderBottomWidth),"0px")
 await p.selectOption("#season","Autumn")
 assert.equal(await p.locator("html").getAttribute("data-sky"),"Autumn")
 await p.selectOption("#mode","off")
 if(width===375){await p.locator(".feedPicker button").last().click();assert(await p.locator("#ofs-root").isVisible());await p.locator(".feedPicker button").first().click()}
 assert.equal(await p.locator("#simulate,#rain,.demoStage").count(),0)
 assert.equal(await p.locator("#ls-root iframe").count(),0)
 assert.equal(await p.locator('#ls-strip').getAttribute('aria-expanded'),'false')
 assert.equal(await p.locator('#brew,#greeting').count(),0)
 assert.equal(await p.locator('#hs-motd-text').count(),1)
 assert.equal(await p.locator('.ls-vtab.active').evaluate(el=>getComputedStyle(el).borderRadius),'0px')
 await p.locator('#ls-strip').press('Enter')
 assert.equal(await p.locator('#ls-strip').getAttribute('aria-expanded'),'true')
 assert(await p.locator(".ls-embeds").isVisible())
 assert.equal(await p.locator("#ls-chatframe iframe").count(),1)
 await p.locator("#ls-strip").press("Enter")
 assert.equal(await p.locator("#ls-strip").getAttribute("aria-expanded"),"false")
}
if(path==="about/")assert.equal(await p.locator(".facts > .primary").getAttribute("href"),"/stash/?category=Setup")
if(path==='links/'){
 const cards=await p.locator(".group1 a:first-child,.group2 a:first-child").evaluateAll(nodes=>nodes.map(node=>{const css=getComputedStyle(node);return [css.width,css.backgroundColor,css.border,css.borderRadius,css.padding]}))
 assert.equal(cards.length,2)
 assert.deepEqual(cards[0],cards[1])
 const fed=p.locator('[data-network=Fediverse]')
 await fed.hover()
 assert.equal(await fed.locator('.fedi-color').evaluate(e=>getComputedStyle(e).opacity),'1')
 assert.match(await p.locator('[data-network=OnlyFans]').getAttribute('href'),/youtu.be/)
 assert(await p.locator('.siteIcon').evaluateAll(icons=>icons.length===2&&icons.every(el=>el.naturalWidth>0)))
}
if(path==='stash/'){
 assert.equal(await p.locator('.shelf:visible').count(),9)
 await p.getByRole('button',{name:'Favorites'}).click()
 assert.equal(await p.locator('article:visible strong').count(),3)
 await p.getByRole('button',{name:'Setup'}).click()
 assert.equal(await p.locator('.shelf:visible').count(),5)
 await p.locator('.filters input').fill('Stream PC')
 assert.equal(await p.locator('article:visible').count(),6)
 await p.locator('.filters input').clear()
await p.getByText('Merch',{exact:true}).first().click()
assert.equal(await p.locator('article:visible').count(),1)
await p.locator('input').fill('no matches')
assert.equal(await p.locator('article:visible').count(),0)
}
}
}
// Live (non-mock) loading states, with the outside services stubbed.
{
const p=await browser.newPage()
p.on('pageerror',err=>{throw err})
await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
const json=(r,body,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(body)})
const track={track_metadata:{track_name:'Sample Song',artist_name:'Sample Artist'},listen_count:3}
let music='hold',playing=true,held=[]
const answer=r=>json(r,r.request().url().includes('range=now_playing')?{playing,track:playing?track:null}:{tracks:[track]})
await p.route('https://api.lanyard.rest/**',r=>json(r,{data:{discord_status:'online',activities:[]}}))
await p.route('https://n8n.bakalabs.dev/webhook/media-feed*',r=>json(r,{watching:false,entries:[]}))
await p.route('https://n8n.bakalabs.dev/webhook/f84033fe-*',r=>music==='hold'?held.push(r):music==='fail'?json(r,{},500):answer(r))
const label=p.locator('#dks-np-label'),rows=p.locator('#dks-list .dks-row-title')
const labelIs=text=>p.waitForFunction(t=>document.querySelector('#dks-np-label')?.textContent===t,text,{timeout:5000})
const watched=p.waitForResponse(r=>r.url().includes('media-feed?range=now'))
await p.goto(base)
await (await watched).finished()
assert.equal(await label.textContent(),'Checking…')
assert(await p.locator('#dks-np-head').isDisabled())
music='ok'
await Promise.all(held.splice(0).map(answer))
await labelIs('Now Playing')
await rows.filter({hasText:'Sample Song'}).waitFor({timeout:5000})
music='hold'
await p.reload()
await rows.filter({hasText:'Sample Song'}).waitFor({timeout:3000})
music='fail';held=[]
const failed=p.waitForResponse(r=>r.url().includes('range=this_year'))
await p.reload()
await (await failed).finished()
await labelIs('Nothing Playing')
assert.equal(await rows.first().textContent(),'Sample Song')
music='ok';playing=false
await p.reload()
await labelIs('Nothing Playing')
assert(await p.locator('#dks-np-head').isDisabled())
await p.close()
}
}finally{await browser.close()}
