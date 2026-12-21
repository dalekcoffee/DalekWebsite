const greeting = document.querySelector<HTMLElement>('#greeting')!
const hour = Number(new Intl.DateTimeFormat('en-US', {
  timeZone:'America/Chicago',hour:'numeric',hourCycle:'h23'
}).format(new Date()))
greeting.textContent = hour<5 ? 'Still up? Me too.' : hour<12 ? 'Morning! First cup of the day?' : hour<18 ? 'Afternoon coffee break?' : 'Evening! Pull up a chair.'
const menu = ['A cinnamon latte, extra foam.', 'One double espresso. Good luck.', 'Cold brew, with a paw print on the cup.', 'A tiny cortado. Meow.']
let order = Math.floor(Math.random()*menu.length)
document.querySelector<HTMLButtonElement>('#brew')!.onclick = () => {
  greeting.textContent = menu[order++ % menu.length]
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    greeting.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],350)
}

// Filtered noise creates a gentle rain loop without an external audio service.
const rain = document.querySelector<HTMLButtonElement>('#rain')!
let audio:AudioContext|undefined
rain.onclick = () => {
  if(audio){audio.close();audio=undefined}
  else {
    audio=new AudioContext()
    const buffer=audio.createBuffer(2,audio.sampleRate*7,audio.sampleRate)
    for(let c=0;c<2;c++){
      const channel=buffer.getChannelData(c)
      let last=0
      for(let i=0;i<channel.length;i++){
        last=.96*last+.04*(Math.random()*2-1)
        channel[i]=last*.28+(Math.random()-.5)*.009
      }
    }
    const source=audio.createBufferSource()
    source.buffer=buffer
    source.loop=true
    const volume=audio.createGain()
    volume.gain.setValueAtTime(0,audio.currentTime)
    volume.gain.linearRampToValueAtTime(0.25,audio.currentTime+1.2)
    source.connect(volume).connect(audio.destination)
    source.start()
  }
  rain.setAttribute('aria-pressed',String(!!audio))
  rain.textContent=audio?'☂　Stop rain':'☂　Rain sounds'
}
