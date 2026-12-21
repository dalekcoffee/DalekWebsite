import './tradeTools.css'

const storageKey = 'dalek.trade.v1'
const sides = ['take', 'bring']

export function tradeTools({listWrap, bar, cards, need, picks, BRING_MAX, rarityRank, RARITIES, el, pickRows, refresh}) {
  const inventory = {take: cards, bring: need}
  const base = location.origin + location.pathname
  const encode = () => sides.map(side => Object.entries(picks[side]).map(([id,n]) => id+':'+n).join(',')).join('~')
  const shareUrl = () => base+'#pick='+encode()
  const shared = location.hash.startsWith('#pick=')
  const header = el('div','pick-tools')
  listWrap.prepend(header)
  const message = el('div','pick-message')
  message.role = 'status'
  header.append(message)
  const status = el('div','pick-message')
  status.role = 'status'
  const output = el('div','pick-output')
  bar.append(status,output)
  function button(parent,label,action) {
    const b = el('button',null,label)
    b.type = 'button'
    b.onclick = action
    parent.append(b)
    return b
  }

  let previous = ''
  function restore(raw) {
    if (!raw) return
    const errors = []
    const parts = raw.split('~')
    if (parts.length > 2 || raw.length > 400000) throw Error()
    sides.forEach((side,i) => {
      if (!parts[i]) return
      const byCode = new Map(inventory[side].map(c=>[c.code,c]))
      for (const item of parts[i].split(',')) {
        const match = /^([A-Z0-9-]{3,31}):([1-9]\d{0,2})$/.exec(item)
        if (!match) throw Error()
        const [,code,n] = match
        const card = byCode.get(code)
        const amount = card ? Math.min(+n,side==='take'?card.count:BRING_MAX) : 0
        if (amount) picks[side][code] = amount
        if (amount < +n) errors.push(code+' ('+amount+' of '+n+')')
      }
    })
    if (errors.length) message.textContent = 'Inventory changed. Check these quantities — '+errors.join(', ')
  }
  try {
    restore(shared ? decodeURIComponent(location.hash.slice(6)) : localStorage.getItem(storageKey))
  } catch {
    sides.forEach(side=>Object.keys(picks[side]).forEach(k=>delete picks[side][k]))
    message.textContent = 'Couldn’t load these picks. Check the link or browser storage permissions.'
  }
  previous = encode()
  if (shared) {
    const banner = el('div','pick-banner','Shared picks · Your personal list is separate. ')
    const back = el('a',null,'Return to my picks')
    back.href = base
    back.onclick = e=>{e.preventDefault();history.replaceState(null,"",base);location.reload()}
    banner.append(back)
    header.prepend(banner)
  }
  window.addEventListener('hashchange',()=>{if(shared || location.hash.startsWith('#pick=')) location.reload()})

  async function copy(text,ok) {
    output.replaceChildren()
    try { await navigator.clipboard.writeText(text); status.textContent = ok }
    catch {
      status.textContent = 'Select and copy manually.'
      const field = el('textarea')
      field.readOnly = true
      field.value = text
      field.setAttribute('aria-label','Copy manually')
      output.append(field)
      field.select()
    }
  }
  const actions = el('div','pick-actions')
  bar.insertBefore(actions,status)
  const controls = []
  if (navigator.share) controls.push(button(actions,'Share',async()=>{
    try { await navigator.share({title:'Palworld trade picks',url:shareUrl()}) }
    catch(e) { if(e.name!=='AbortError') copy(shareUrl(),'Link copied instead.') }
  }))
  controls.push(button(actions,'Copy link',()=>copy(shareUrl(),'Pick list link copied.')))
  controls.push(button(actions,'QR code',async()=>{
    if(output.querySelector('img')) {output.replaceChildren();status.textContent="";return}
    const url = shareUrl()
    try {
      const {default:qr} = await import('qrcode-generator')
      const code = qr(0,'M')
      code.addData(url)
      code.make()
      if(url!==shareUrl()) return
      const img = el('img')
      img.alt = 'Scan to open this pick list'
      img.src = code.createDataURL(5,20)
      output.replaceChildren(img)
      status.textContent = 'Scan to open these picks. Tap QR code again to hide.'
    } catch {status.textContent = 'QR unavailable for this list. Use Copy link.'}
  }))

  const review = el('details','pick-review')
  const summary = el('summary',null,'Review picks')
  const rows = el('div')
  review.append(summary,rows)
  review.open = shared
  header.append(review)
  const deck = el('details','pick-deck')
  deck.append(el('summary',null,'Check a deck list'))
  const input = el('textarea')
  input.placeholder = '4 BP01-001\n2 BP01-030SR'
  input.maxLength = 16000
  input.setAttribute('aria-label','Deck list')
  const mode = el('select')
  mode.setAttribute('aria-label','Matching mode')
  mode.add(new Option('Deck builder · lowest rarity first','deck'))
  mode.add(new Option('Collector · exact codes only','exact'))
  deck.append(el('p',null,'Paste one card per line with quantity and code. Deck builder groups rarity variants of the same set number. Check substitutions before adding.'),input,mode)
  const results = el('div','pick-results')
  results.setAttribute('aria-live','polite')
  button(deck,'Compare with inventory',compare)
  deck.append(results)
  header.append(deck)
  input.oninput = mode.onchange = ()=>results.replaceChildren()
  function family(code) {
    const m = /^((?:BP|TD)\d+-\d+)([A-Z]+)$/.exec(code)
    return m && RARITIES.includes(m[2]) ? m[1] : code
  }
  function compare() {
    results.replaceChildren()
    const exact = mode.value==='exact'
    const key = exact ? code=>code : family
    const wanted = new Map(), skipped = []
    for(const line of input.value.split(/\r?\n/)) {
      if(!line.trim()) continue
      const match = /^\s*(?:(\d{1,3})\s*[x×]?\s+)?E?((?:BP|TD)\d+-\d+[A-Z]*)(?:\s+[x×]?(\d{1,3}))?\s*$/i.exec(line)
      if(!match || (match[1] && match[3]) || +(match[1]||match[3]||1)<1) {skipped.push(line);continue}
      const code = key(match[2].toUpperCase())
      wanted.set(code,(wanted.get(code)||0)+Number(match[1]||match[3]||1))
    }
    if(skipped.length) results.append(el('p',null,'Couldn’t read — '+skipped.join(', ')))
    if(!wanted.size) {results.append(el('p',null,'Try a line like 4 BP01-001.'));return}
    let total=0,found=0
    const missing=[], additions=new Map()
    for(const [code,qty] of wanted) {
      total+=qty
      let left=qty
      const rank = c=>rarityRank(c.rarity)<0 ? 99 : rarityRank(c.rarity)
      const options=cards.filter(c=>key(c.code)===code).sort((a,b)=>rank(a)-rank(b))
      const matches=[]
      for(const existing of [true,false]) for(const c of options) {
        const picked=picks.take[c.code]||0
        const n=Math.min(left,existing?picked:c.count-picked)
        if(!n) continue
        if(!existing) additions.set(c.code,n)
        left-=n
        matches.push(n+' × '+c.code+' ('+(c.rarity||'—')+(existing?', picked':'')+')')
      }
      found+=qty-left
      if(left) missing.push(left+' '+code)
      results.append(el('div',null,code+' · '+(qty-left)+'/'+qty+(matches.length?' — '+matches.join(', '):' unavailable')))
    }
    results.prepend(el('strong',null,found+' of '+total+' available, including existing picks'))
    if(additions.size) button(results,'Add available cards',()=>{
      for(const [code,n] of additions) picks.take[code]=(picks.take[code]||0)+n
      refresh()
      compare()
      review.open=true
    })
    if(missing.length) button(results,'Copy missing cards',async()=>{
      const text=missing.join('\n')
      try {await navigator.clipboard.writeText(text);results.append(el('p',null,'Missing cards copied.'))}
      catch {const box=el('textarea');box.value=text;results.append(box);box.select()}
    })
  }
  return {update(any) {
    const data=encode()
    if(data!==previous) {
      previous=data
      status.textContent=''
      output.replaceChildren()
      results.replaceChildren()
      if(shared) history.replaceState(null,'',shareUrl())
      else try {if(any) localStorage.setItem(storageKey,data);else localStorage.removeItem(storageKey)}
      catch {message.textContent='Picks could not be saved on this device.'}
    }
    controls.forEach(b=>b.disabled=!any)
    review.hidden=!any
    rows.replaceChildren()
    for(const side of sides) for(const r of pickRows(side)) {
      rows.append(el('div',null,(side==='take'?'Take':'Bring')+' · '+r.qty+' × '+r.code+' · '+r.name))
    }
  }}
}
