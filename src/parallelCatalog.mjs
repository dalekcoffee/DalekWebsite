const wanted = new Set(['OSR','SP','SSP','TSP','SSS'])

// Palify's card API lists variants under each base card. Prices are per printing.
export function catalog(cards, html) {
  const prices = new Map()
  // Read the price guide's embedded JSON without executing any page scripts.
  const data = html.split('self.__next_f.push(').slice(1).map(chunk => {
    try { return JSON.parse(chunk.split(')</script>')[0])[1] }
    catch { return '' }
  }).join('')
  const rows = data.match(/"rows":(\[\{"code":.*?"tcgUrl":(?:null|"[^"]*")\}\])/s)
  if (!rows) throw Error('Missing Palify price rows')
  for (const row of JSON.parse(rows[1])) {
    if (row.tcg?.marketCents > 0) prices.set(row.code,row.tcg.marketCents)
  }
  const result = new Map()
  for (const card of cards) for (const {code,rarity} of card.printings) {
    if (!wanted.has(rarity)) continue
    result.set(code,{code,rarity,name:card.name,set:code.split('-')[0],colour:card.color,market:prices.get(code) ?? null})
  }
  return {date:new Date().toISOString().slice(0,10), cards:[...result.values()]}
}

export async function loadCatalog(snapshot) {
  try {
    const get = async path => {
      const res = await fetch('https://palify.org/'+path,{signal:AbortSignal.timeout(12000)})
      if (!res.ok) throw Error('Palify '+res.status)
      return res
    }
    const [api,guide] = await Promise.all([get('api/cards'),get('prices/cards')])
    const fresh = catalog((await api.json()).cards,await guide.text())
    if (fresh.cards.length < snapshot.cards.length || !fresh.cards.some(c=>c.market)) throw Error('Incomplete catalog')
    return fresh
  } catch (error) {
    console.warn('Using saved parallel catalog:',error.message)
    return snapshot
  }
}
