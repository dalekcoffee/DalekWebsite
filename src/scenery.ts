// Two independent, edge-aligned drawing planes leave the middle free for reading.
const ink='#121019', wood='#44272a', copper='#a35538', light='#ffcb77', red='#bb3c36'
const repeat=(count:number,fn:(i:number)=>string)=>Array.from({length:count},(_,i)=>fn(i)).join('')
const box=(x:number,y:number,w:number,h:number,c=ink,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${r}"/>`
const disk=(x:number,y:number,r:number,c:string)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const shape=(d:string,c=ink,stroke='none',w=2)=>`<path d="${d}" fill="${c}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const at=(x:number,y:number,art:string,size=1,angle=0)=>`<g transform="translate(${x} ${y}) scale(${size}) rotate(${angle})">${art}</g>`
const star=shape('M0-10 Q1 0 7 0 Q0 1 0 10 Q-1 0-7 0 Q0-1 0-10',light)
const heart=shape('M0 8 Q-16-4-7-7 Q-3-9 0-4 Q4-10 8-6 Q14-3 0 8',red)
const cup=shape('M19-28 Q46-32 34-17 Q30-12 20-12','none',light,5)+shape('M-26-34 H24 Q24-4 7-4 H-9 Q-26-6-26-34',light)+box(-32,-3,63,4,copper,2)+at(0,-20,heart,.78)
const cat=shape('M-19-54 Q-34-61-23-77 L-24-95 L-8-85 Q0-87 8-85 L24-95 L23-77 Q34-61 19-54 Q39-11 22 0 H-24 Q-38-18-19-54',ink,wood,2)+
 shape('M18-6 Q59-1 52-31 Q48-43 42-37','none',ink,10)+shape('M-15-71 Q-12-65-8-71 M8-71 Q12-65 15-71','none',light,2.5)+
 shape('M-16-52 Q0-45 16-52','none',red,5)+disk(0,-45,4,light)
const lamp=box(-2,-500,4,489)+disk(0,3,49,'#ffad4012')+disk(0,3,32,'#ffad4026')+disk(0,6,13,light)+box(-9,-40,18,17,copper,3)+shape('M-8-31 H8 L35 0 H-35Z',wood,ink,3)+box(-36,-2,72,5,light,2)
const pot=repeat(7,i=>at(0,-28,shape('M0 0 Q-18-23 0-45 Q14-18 0 0',i%2?'#45504c':'#71653f'),.75+(i%3)*.18,i*25-75))+shape('M-18-30 H18 L13 0 H-13Z',copper)+box(-21,-34,42,7,'#dc9361',2)
const bean=shape('M0-20 C24-20 22 20 0 20 C-23 20-24-20 0-20Z',wood,copper)+shape('M2-19 C-14-6 13 5-2 19','none',copper,3)
function skyline(seed:number){
 return repeat(2,k=>repeat(8,i=>{
  const h=100+((i+4+seed)*73+k*49)%198
  const paint=k?ink:'#302737'
  return at(i*58-k*23,660-h+k*115,
    box(0,0,61,h+300,paint)+box(9,-13,36,14,paint)+box(20,-45,3,40,paint)+disk(21,-46,2,red)+
    repeat(34,j=>(j*17+i*29+seed)%11<4?box(7+j%4*13,12+Math.floor(j/4)*15,7,5,j%3?copper:light):''))
 }))
}
function hills(seed:number){
 return repeat(3,k=>at(0,450+k*95,shape('M-5 0 '+repeat(8,i=>'L'+(i*72)+' '+(((i+seed)*37+k*123)%132-70)+' ')+'V520 H-5Z',['#5a4850','#36303f','#201d2b'][k])))
}
function pines(seed:number){
 return repeat(12,i=>at(i*34,860+i%3*25,shape('M0-255 L-35-147 L-17-156 L-51-83 L-29-94 L-63-25 H-6 V80 H6 V-25 H63 L29-94 L51-83 L17-156 L35-147Z',i%3?ink:'#1d1d29'),.55+((i+seed)*7%11)/10))
}
const rail=box(0,725,460,10,copper)+box(0,735,460,13)+repeat(10,i=>box(i*48,748,7,155))
const counter=box(0,784,465,116,wood)+box(0,784,465,6,'#eb9d59')+box(0,804,465,11)+repeat(12,i=>box(i*48,815,3,95,ink))
const windowFrame=box(0,0,16,800)+box(0,305,440,10)+box(145,0,11,800)+box(0,0,450,24)
const chain=shape('M-5 46 Q140 187 351 74','none',ink,4)+repeat(8,i=>{
 const t=(i+.35)/8
 return at(285*t+66*t*t-5,46+282*t-254*t*t,box(-1,0,3,17)+disk(0,22,15,'#ffbc5520')+disk(0,22,6,light))
})
const record=disk(0,0,66,ink)+repeat(7,i=>disk(0,0,61-i*5,'none').replace('/>',' stroke="#433538"/>'))+disk(0,0,23,red)+disk(0,0,5,light)
const kettle=shape('M-24-53 Q-30-81 11-72 Q37-63 25-39','none',ink,6)+shape('M-21-54 H24 L31-9 L19 0 H-21 L-34-13 L-63-39 L-57-44 L-28-30Z',copper,ink,4)+box(-23,-60,47,8)+box(-4,-67,8,10)
function edge(scene:string,right:boolean){
 const seed=right?3:1
 const moon=right?at(76,201,disk(0,0,55,'#ffcf8210')+disk(0,0,42,'#ffcf8222')+disk(0,0,34,'#ffdc9d')):''
 const stars=repeat(19,i=>at((i*113+seed*29)%315,21+(i*61+seed*57)%365,star,i%4?.26:.67))
 const town=skyline(seed)
 const view=moon+stars
 const bar=counter+at(61,784,right?cup:pot,1.16)+at(154,784,right?pot:cup)
 switch(scene){
 case 'dalek':return view+town+windowFrame+(right?chain:at(71,167,lamp,1.23))+counter+at(68,784,right?cat:cup,1.34)+at(167,784,right?cup:pot,1.2)
 case 'terrace':return view+hills(seed)+rail+chain+at(55,900,pot,2.7)+at(150,900,pot,1.8)
 case 'window':return view+hills(seed)+pines(seed)+windowFrame+bar
 case 'sign':return town+box(0,0,22,900)+repeat(13,i=>box(i*35,-15,36,145,i%2?red:'#e7b985',17))+box(0,213,126,7)+box(51,213,3,56)+box(92,213,3,56)+box(19,264,108,96,ink,12)+box(24,269,98,86,wood,10)+at(70,337,cup,1.23)+at(60,900,pot,3)
 case 'pour':return view+windowFrame+at(89,right?162:230,lamp)+counter+at(70,784,right?kettle:cup,1.5)+at(180,784,right?cup:kettle)
 case 'roast':return box(0,0,380,900,'#23191d')+repeat(5,j=>at(0,128+j*176,box(0,0,385,11,copper)+box(0,11,385,12)+repeat(5,i=>at(44+i*76,0,(i+j+seed)%4===0?pot:(i+j)%3===0?cup:box(-26,-78,52,78,wood,8)+box(-28,-82,56,11,copper,3)+box(-26,-60,52,43,'#d9a96b')+at(0,-39,bean,.79,26)))))
 case 'beans':return repeat(36,i=>at(36+i%4*89,54+Math.floor(i/4)*104+(i%2)*23,i%5===0?cup:bean,.76+(i%4)*.1,i%5===0?0:(i*57)%180))
 case 'jazz':return box(0,0,390,900,'#321d23')+repeat(4,i=>at(73+(i%2)*29,119+i*188,record,i%2?1.25:.92))+counter+at(64,784,right?cup:cat)
 case 'city':return view+town+rail
 case 'neon':return view+town+box(0,0,33,900)+box(15,137,90,274,ink,9)+box(21,142,78,264,right?'#37aec5':'#fa4e55',7)+box(25,146,70,256,ink,5)+at(59,216,cup)+at(60,274,heart,2)+at(60,346,star,2.2)
 case 'avenue':return view+town+box(64,169,11,740)+repeat(3,i=>box(26,190+i*45,101,6)+shape('M0 '+(155+i*45)+' Q95 '+(231+i*45)+' 414 '+(189+i*45),'none',ink,3))+rail
 case 'summit':return view+shape('M0 496 L73 302 L162 479 L220 420 L400 690 V900 H0Z','#393243')+shape('M34 405 L73 302 L120 395 L84 370 L73 398 L59 372Z','#d8c6b2')+at(0,100,hills(seed))+pines(seed)
 case 'valley':return view+hills(seed)+at(0,118,pines(seed))
 case 'forest':return view+hills(seed)+at(0,-330,pines(seed),1.48)+pines(seed)
 case 'waves':return view+box(0,490,480,410,'#1c2b40')+repeat(46,i=>box(i*53%267,498+i*9,12+i%7*8,3,i%6?'#354257':'#c18c61',2))+rail+at(52,725,right?cat:cup)
 default:return ''
 }
}
export function drawScene(scene:string){
 const target=document.getElementById('scenery')!
 // Only predefined vector primitives are inserted here. Scene names never enter markup.
 target.innerHTML=[false,true].map(right=>`<svg viewBox="0 0 240 900" preserveAspectRatio="xMinYMid meet">${edge(scene,right)}</svg>`).join('')
}
