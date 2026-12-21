import {drawScene} from './scenery'
const root=document.documentElement
const fields=Array.from(document.querySelectorAll<HTMLSelectElement>('.atmosphere select'))
const [mode,period,weather,season,scene]=fields
const output=document.getElementById('conditions')!
const params=new URLSearchParams(location.search)
const debug=params.get("debug")==="1"
document.querySelector<HTMLElement>(".atmosphere")!.hidden=!debug
for(const el of fields){
  let value=params.get(el.id)
  if(debug) try {value ||= sessionStorage.getItem('cafe:'+el.id)} catch {}
  if(value && Array.from(el.options).some(o=>o.value===value)) el.value=value
  el.onchange=()=>{
    const url=new URL(location.href)
    for(const field of fields)url.searchParams.set(field.id,field.value)
    history.replaceState(null,'',url)
    render()
  }
}
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-step]')){
  button.onclick=()=>{
    scene.selectedIndex=(scene.selectedIndex+Number(button.dataset.step)+scene.length)%scene.length
    scene.dispatchEvent(new Event('change'))
  }
}
let conditions=''
let nextUpdate=0
async function forecast(){
  nextUpdate=Date.now()+900000
  try{
    const res=await fetch('https://api.open-meteo.com/v1/forecast?latitude=32.90&longitude=-97.04&current=weather_code,is_day',{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)})
    if(!res.ok)throw Error()
    const code=(await res.json()).current.weather_code
    if(typeof code!=='number')throw Error()
    conditions=code>=95?'Storm':code>=85||code>=71&&code<=77?'Snow':code>=51?'Rain':code>=45?'Fog':code>=2?'Cloudy':'Clear'
  }catch{conditions='Unavailable';nextUpdate=Date.now()+300000}
  render()
}
function render(){
  if(debug) for(const el of fields)try{sessionStorage.setItem('cafe:'+el.id,el.value)}catch{}
  document.querySelectorAll<HTMLElement>('[data-mode]').forEach(el=>el.hidden=el.dataset.mode!==mode.value)
  const now=new Date()
  const zone='America/Chicago'
  const hour=Number(now.toLocaleString('en-US',{timeZone:zone,hour:'numeric',hourCycle:'h23'}))
  const month=Number(now.toLocaleString('en-US',{timeZone:zone,month:'numeric'}))
  if(root.dataset.scene!==scene.value){
    root.dataset.scene=scene.value
    drawScene(scene.value)
  }
  let sky='',effect='',text=''
  if(mode.value==='weather'){
    sky=period.value==='auto'?(hour<5?'Night':hour<10?'Morning':hour<17?'Day':hour<20?'Sunset':'Night'):period.value
    if(weather.value==='auto'&&Date.now()>=nextUpdate)void forecast()
    const condition=weather.value==='auto'?conditions:weather.value
    text=[weather.value==='auto'?'DFW':'Preview',sky,condition||'Checking weather…'].join(' · ')
    if(condition==='Unavailable')text='DFW · '+sky+' · Weather unavailable'
    else effect=condition==='Clear'?'':condition
  }else if(mode.value==='season'){
    sky=season.value==='auto'?['Winter','Spring','Summer','Autumn'][Math.floor(month%12/3)]:season.value
    effect=sky==='Winter'?'Snow':sky
    text=(season.value==='auto'?'Current season':'Preview')+' · '+sky
  }
  if(sky)root.dataset.sky=sky
  else delete root.dataset.sky
  if(effect)root.dataset.effect=effect
  else delete root.dataset.effect
  output.textContent=text
}
render()
setInterval(render,60000)
