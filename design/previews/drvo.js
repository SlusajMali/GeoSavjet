// Ekološka svijest, v4: scroll story with a tree that heals and leaves that cover the screen between slides.
// Everything is driven by one number p (0 to 9): the slide position. ?at=2.5 pins p for screenshots.
(()=>{
const N=10,W=1440,HH=900;
const $=s=>document.querySelector(s);
const slides=[...document.querySelectorAll('.slide')];
const bgs=[...document.querySelectorAll('.bg1')];
const ash=$('#ash'),prog=$('#prog'),tc=$('#tree'),lc=$('#leaves');
const dpr=Math.min(2,window.devicePixelRatio||1);
[tc,lc].forEach(c=>{c.width=W*dpr;c.height=HH*dpr});
const tx=tc.getContext('2d'),lx=lc.getContext('2d');
const manual=new URLSearchParams(location.search).get('at');
if(new URLSearchParams(location.search).has('bare'))document.body.classList.add('bare');
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;

const rng=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const sm=x=>{x=cl(x);return x*x*(3-2*x)};
const lerp=(a,b,t)=>a+(b-a)*t;
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mix=(a,b,t)=>a.map((v,i)=>Math.round(lerp(v,b[i],t)));
const rgb=c=>`rgb(${c[0]},${c[1]},${c[2]})`;
const dark=(h,f)=>rgb(hex(h).map(v=>Math.round(v*f)));

// ---- story curves ----
const HEALTH=[0,.1,.2,.3,.38,.5,.62,.75,.88,1];      // tree health at each slide
const TX=[.80,.20,.80,.50,.50,.50,.50,.80,.20,.82];  // tree x (share of width) at each slide, opposite the text panel
function health(p){const k=Math.min(N-2,Math.floor(p));return lerp(HEALTH[k],HEALTH[k+1],sm((p-k-.4)/.6))}
function treeX(p){if(RM)return W*TX[Math.round(p)];const k=Math.min(N-2,Math.floor(p));return W*lerp(TX[k],TX[k+1],sm((p-k-.25)/.75))}

// ---- Marcus Vane style text: headings rise letter by letter, preloader counts to 100 and wipes up ----
function split(el,step,base){const txt=el.textContent;el.setAttribute('aria-label',txt);el.textContent='';let i=0;
  txt.split(' ').forEach((w,wi,arr)=>{const ws=document.createElement('span');ws.className='w';ws.setAttribute('aria-hidden','true');
    [...w].forEach(ch=>{const l=document.createElement('span');l.className='l';l.style.setProperty('--d',(base+i*step)+'ms');l.textContent=ch;ws.appendChild(l);i++});
    el.appendChild(ws);if(wi<arr.length-1)el.appendChild(document.createTextNode(' '))})}
document.querySelectorAll('.panel h2').forEach(h=>split(h,22,140));
{const big=document.querySelector('.big');if(big){const n=big.firstChild,s=document.createElement('span');s.textContent=n.textContent;big.replaceChild(s,n);split(s,90,200)}}
let waiting=false;
{const pre=document.getElementById('pre');
 if(manual!==null||RM){pre&&pre.remove()}
 else{waiting=true;document.documentElement.style.overflow='hidden';scrollTo(0,0);
  const pn=document.getElementById('pn'),t0=performance.now();
  const tick=now=>{const f=Math.min(1,(now-t0)/2000);pn.textContent=Math.round(f*100);
   if(f<1)requestAnimationFrame(tick);else{pre.classList.add('fade');setTimeout(()=>{pre.classList.add('go');waiting=false;document.documentElement.style.overflow='';setTimeout(()=>pre.remove(),800)},500)}};
  requestAnimationFrame(tick)}}

// ---- the tree: generated once, drawn as a function of health ----
const MAXD=7,R=rng(7),nodes=[];
function mk(par,depth,ang,len,w,birth){
  const n={par,depth,ang,len,w,birth,kids:[],ph:R()*6.28,broken:false,leafStart:.25+R()*.5,dry:R()<.12,leaves:[],fruit:false,v:Math.floor(R()*4),bend:(R()-.5)*(depth?22:6)};
  nodes.push(n);if(par)par.kids.push(n);return n}
// a leader that keeps going up and shorter side branches, so the crown is lopsided like a real tree
function grow(n){
  if(n.depth>=MAXD)return;
  const d=n.depth,side=R()<.5?-1:1;
  n.broken=(d===3||d===4)?R()<.25:(d===2?R()<.08:false);
  let specs;
  if(d===0)specs=[[-side*(22+R()*10),.78,.74],[side*(3+R()*8),.85,.78],[side*(24+R()*12),.7,.64]];
  else if(R()<.18)specs=[[-side*(30+R()*16),.54,.55],[side*(5+R()*10),.74,.7],[side*(30+R()*16),.56,.55]];
  else specs=[[side*(5+R()*12),.76,.7],[-side*(26+R()*22),.56,.55]];
  for(const [a,lf,wf] of specs){
    const dd=d+1;
    let birth=dd<=5?0:dd===6?.12+R()*.08:.38+R()*.08;
    if(n.broken)birth=Math.max(birth,.28+R()*.1);
    const c=mk(n,dd,a,n.len*lf*(.9+R()*.2),n.w*wf,birth);
    if(dd>=5){const cnt=dd===5?1:dd===6?2:3;for(let i=0;i<cnt;i++)c.leaves.push({t:.45+R()*.55,side:(R()<.5?-1:1)*(2+R()*7),ang:(R()<.5?-1:1)*(25+R()*55)*Math.PI/180,size:11+R()*7})}
    if(dd===MAXD&&R()<.15)c.fruit=true;
    grow(c);
  }
}
const root=mk(null,0,0,165,34,0);grow(root);

const BARK0=[106,98,88],BARK1=[78,54,42];
const AUT=['#a8872f','#b08a3c','#9a7a35','#a8782f'].map(hex),GRN=['#4f8a4a','#3f7a45','#6a9a4e','#2f6a3f'].map(hex),DEEP=['#2f6a3f','#27593a','#3a7545','#1f4d3a'].map(hex);
let G; // per-frame leaf groups
function rec(n,x,y,absAng,h,t,bark){
  const g=n.birth<=0?1:cl((h-n.birth)/.2);if(g<=0)return;
  const eg=g*g*(3-2*g);
  const rel=n.depth===0?0:n.ang*(1+(1-h)*.5)+Math.sign(n.ang||1)*(1-h)*3.5*n.depth;
  const sw=RM?0:Math.sin(t*.9+n.ph)*(.3+h*1.2)*(n.depth/MAXD);
  const aa=absAng+rel+sw,a=aa*Math.PI/180;
  const aaEnd=aa+n.bend*(.5+.5*(1-h)),a2=aaEnd*Math.PI/180;       // each branch bends once, dead ones more
  const L=n.len*(n.broken?.5:1)*eg;
  const xm=x+Math.cos(a)*L*.5,ym=y+Math.sin(a)*L*.5;
  const x1=xm+Math.cos(a2)*L*.5,y1=ym+Math.sin(a2)*L*.5;
  const w0=n.w*(.45+.55*eg),hw0=w0/2,hwm=w0*.85/2,hw1=w0*.7/2;
  tx.fillStyle=bark;
  seg(x,y,xm,ym,hw0,hwm,a);seg(xm,ym,x1,y1,hwm,hw1,a2);
  if(hw1>2){tx.beginPath();tx.arc(x1,y1,hw1,0,6.2832);tx.fill()}
  if(hwm>2){tx.beginPath();tx.arc(xm,ym,hwm,0,6.2832);tx.fill()}
  if(n.depth<=3&&hw0>3){const nx=-Math.sin(a),ny=Math.cos(a);tx.strokeStyle=G.barkDark;tx.lineWidth=1.3;tx.beginPath();tx.moveTo(x+nx*hw0*.35,y+ny*hw0*.35);tx.lineTo(x1+nx*hw1*.35,y1+ny*hw1*.35);tx.stroke()}
  const nx=-Math.sin(a2),ny=Math.cos(a2);
  if(n.depth>=5){
    const dryAmt=n.dry?1-sm((h-.12)/.3):0,lf=sm((h-n.leafStart)/.25);
    for(const l of n.leaves){
      const px=x+(x1-x)*l.t+nx*l.side,py=y+(y1-y)*l.t+ny*l.side,rot=a+l.ang;
      if(dryAmt>.02)G.dry.push(px,py,rot,l.size*.62*dryAmt);
      if(lf>.02)G.live[n.v].push(px,py,rot,l.size*lf);
    }
    if(n.fruit&&h>.85)G.fruit.push(x1,y1,5*sm((h-.85)/.15));
  }
  for(const k of n.kids)rec(k,x1,y1,aaEnd,h,t,bark);
}
function seg(x,y,x2,y2,h0,h1,a){const nx=-Math.sin(a),ny=Math.cos(a);
  tx.beginPath();tx.moveTo(x+nx*h0,y+ny*h0);tx.lineTo(x2+nx*h1,y2+ny*h1);tx.lineTo(x2-nx*h1,y2-ny*h1);tx.lineTo(x-nx*h0,y-ny*h0);tx.closePath();tx.fill()}
function drawTree(h,x0,t){
  tx.setTransform(dpr,0,0,dpr,0,0);tx.clearRect(0,0,W,HH);
  const bark=rgb(mix(BARK0,BARK1,sm(h/.6)));
  G={dry:[],live:[[],[],[],[]],fruit:[],barkDark:rgb(mix(BARK0,BARK1,sm(h/.6)).map(v=>Math.round(v*.72)))};
  rec(root,x0,905,-90,h,t,bark);
  const ell=(arr,col)=>{tx.fillStyle=col;tx.beginPath();for(let i=0;i<arr.length;i+=4){const rx=arr[i+3];tx.moveTo(arr[i]+Math.cos(arr[i+2])*rx,arr[i+1]+Math.sin(arr[i+2])*rx);tx.ellipse(arr[i],arr[i+1],rx,rx*.48,arr[i+2],0,6.2832)}tx.fill()};
  ell(G.dry,'#7b5a35');
  const a=sm((h-.3)/.4),b=sm((h-.75)/.25);
  for(let v=0;v<4;v++)ell(G.live[v],rgb(mix(mix(AUT[v],GRN[v],a),DEEP[v],b)));
  if(G.fruit.length){tx.fillStyle='#7A2230';tx.beginPath();for(let i=0;i<G.fruit.length;i+=3){tx.moveTo(G.fruit[i]+G.fruit[i+2],G.fruit[i+1]);tx.arc(G.fruit[i],G.fruit[i+1],G.fruit[i+2],0,6.2832)}tx.fill()}
}

// ---- the leaves that cover the screen between slides ----
const DEADC=['#7a5a3c','#8c6a42','#6a4e36','#9a7448','#5a4636','#a3834f'],ALIVEC=['#3f6f4a','#5a8a4e','#8FA67A','#2f5d41','#6b9a52','#4d7f45','#3a7545','#7A2230','#79a35a','#2f6a3f','#4f8a4a','#a8b878'];
function sprite(col){const c=document.createElement('canvas');c.width=256;c.height=116;const g=c.getContext('2d');
  g.fillStyle=col;g.beginPath();g.moveTo(8,58);g.bezierCurveTo(70,-4,190,-4,248,58);g.bezierCurveTo(190,120,70,120,8,58);g.fill();
  g.strokeStyle=dark(col,.7);g.lineWidth=3;g.beginPath();g.moveTo(0,58);g.lineTo(236,58);g.stroke();return c}
const SPR_D=DEADC.map(sprite),SPR_A=ALIVEC.map(sprite);
const leaves=[],RL=rng(31),COLS=36,ROWS=25;
for(let i=0;i<COLS;i++)for(let j=0;j<ROWS;j++)leaves.push({hx:-60+(i+RL())/COLS*(W+120),hy:-60+(j+RL())/ROWS*(HH+120),r1:RL(),r2:RL(),r3:RL(),cr:RL(),size:130+RL()*110,rot:RL()*6.28,spin:(RL()-.5)*5,ph:RL()*6.28});
const NL=leaves.length;
function drawLeaves(p,h){
  lx.setTransform(dpr,0,0,dpr,0,0);lx.clearRect(0,0,W,HH);
  if(RM)return;
  const k=Math.floor(p);if(k<0||k>N-2)return;
  const u=(p-k-.22)/.56;if(u<=0||u>=1)return;
  const wind=TX[k]<.5?1:TX[k]>.5?-1:(k%2?1:-1);
  const cx=W*TX[k],cy=470,pA=sm((h-.1)/.6);
  for(let i=0;i<NL;i++){
    const L=leaves[i],Hs=leaves[(i+k*307)%NL],hx=Hs.hx,hy=Hs.hy;
    const dist=Math.min(1,Math.hypot(hx-cx,hy-cy)/1300);
    const T=.20+.17*dist+.03*L.r1,S=Math.max(.005,T-(.14+.05*L.r2));
    if(u<S)continue;
    const up=wind>0?hx/W:(W-hx)/W,Lt=.56+.14*cl(up)+.06*L.r3;
    let x,y,sc=1,rot=L.rot;
    if(u<T){const f=(u-S)/(T-S),e=1-Math.pow(1-f,3),sx=cx+(L.r2-.5)*380,sy=cy+(L.r3-.5)*300;
      x=lerp(sx,hx,e)+Math.sin(f*9+L.ph)*26*(1-e);y=lerp(sy,hy,e)+Math.cos(f*7+L.ph)*18*(1-e);sc=.35+.65*e;rot=L.rot+L.spin*(1-e)*2}
    else if(u<Lt){x=hx+Math.sin(u*14+L.ph)*3;y=hy+Math.cos(u*11+L.ph)*3}
    else{const f=cl((u-Lt)/.24),e=f*f;x=hx+wind*(1100+700*L.r2)*e+Math.sin(f*10+L.ph)*40*f;y=hy+(1100+400*L.r3)*e;rot=L.rot+L.spin*f*3;if(f>=1)continue}
    const s=L.size*sc/256,c=Math.cos(rot)*s,d=Math.sin(rot)*s;
    lx.setTransform(dpr*c,dpr*d,-dpr*d,dpr*c,dpr*x,dpr*y);
    lx.drawImage(L.cr<pA?SPR_A[i%12]:SPR_D[i%6],-128,-58);
  }
}

// ---- slides, photos, progress ----
function paint(p){
  const h=health(p),w=RM?.3:.04;
  slides.forEach((s,i)=>{
    const si=i===0?1:sm((p-(i-.51-w/2))/w),so=i===N-1?0:sm((p-(i+.51-w/2))/w),o=si*(1-so);
    s.style.opacity=o;s.style.visibility=o>0.001?'visible':'hidden';
    s.classList.toggle('on',Math.abs(p-i)<.5&&!waiting);
    const d=cl(p-i,-1,1);
    s.querySelectorAll('.panel,.sheet,.big').forEach(el=>{el.style.transform=RM?'none':`translateY(${(d*30).toFixed(1)}px)`});
    const b=bgs[i];b.style.opacity=o;b.style.visibility=o>0.001?'visible':'hidden';
    b.firstElementChild.style.transform=RM?'none':`scale(${(1.05-d*.05).toFixed(4)})`;
  });
  ash.style.opacity=((1-sm(h/.8))*.85).toFixed(3);
  prog.style.height=((p/(N-1))*(innerHeight-38))+'px';
  return h;
}
function render(p,t){p=cl(p,0,N-1);const h=paint(p);drawTree(h,treeX(p),t);drawLeaves(p,h)}

// ---- Skadar line (36 months, web/public/data/water/series/skadarsko.json) ----
(()=>{const sk=document.getElementById('sk');if(!sk)return;
  const v=[214.6,227.9,223.1,223.7,223.9,222.8,221.9,218.9,214.3,214.2,213.6,216.7,218.7,219.9,222.9,223.7,223.2,223.1,222.4,218.0,214.5,213.7,213.0,213.2,215.9,219.0,222.1,225.6,224.5,223.4,221.8,217.1,213.7,212.9,212.5,212.8];
  const WW=440,HC=176,lo=210,hi=230,X=i=>i/(v.length-1)*WW,Y=a=>8+HC-(a-lo)/(hi-lo)*HC;
  let g='';[212,220,228].forEach(a=>g+=`<line x1="0" x2="${WW}" y1="${Y(a)}" y2="${Y(a)}" stroke="#14352A" stroke-opacity=".18"/><text x="${WW+8}" y="${Y(a)+4}" font-size="13" fill="#14352A">${a}</text>`);
  [['2024.',3],['2025.',15],['2026.',27]].forEach(([l,i])=>g+=`<text x="${X(i)}" y="${HC+32}" font-size="13" fill="#14352A">${l}</text>`);
  const d='M'+v.map((a,i)=>X(i).toFixed(1)+' '+Y(a).toFixed(1)).join('L');
  sk.innerHTML=g+`<path class="skl" d="${d}" fill="none" stroke="#2D6C86" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(35)}" cy="${Y(v[35])}" r="5" fill="#2D6C86"/><text x="${X(35)-78}" y="${Y(v[35])+32}" font-size="14" font-weight="600" fill="#14352A">212,8 km²</text>`;
})();

// ---- decade bars (design/ekoloska-temperature-decades.json, NC4 table 48) ----
(()=>{const dec=[['1961–70',.14],['1971–80',-.23],['1981–90',.09],['1991–00',.56],['2001–10',1.10],['2011–20',1.70],['2021–23',2.02]];
  const sc=62;let h='<div class="zero"></div>';
  dec.forEach(([l,v],k)=>{const x=k*72+6,hh=Math.abs(v)*sc;h+=`<div class="bar ${v<0?'neg':'pos'}" style="left:${x}px;height:${hh}px;background:${v<0?'#8FA67A':(v>1?'#7A2230':'#B5707A')};transition-delay:${k*90}ms"><span>${(v>0?'+':'')+String(v).replace('.',',')}</span></div><div style="position:absolute;left:${x-10}px;top:262px;width:72px;text-align:center;font-size:13px;color:#3d4a3f">${l}</div>`});
  document.getElementById('bars').innerHTML=h})();

// ---- drive ----
if(manual!==null){document.querySelector('.runway').style.height='900px';render(parseFloat(manual),2.0)}
else{
  let P=0;const f=()=>{P=cl(scrollY/Math.max(1,document.body.scrollHeight-innerHeight)*(N-1),0,N-1)};
  addEventListener('scroll',f,{passive:true});f();
  if(RM){const once=()=>{f();render(P,0)};addEventListener('scroll',once,{passive:true});once()}
  else{const loop=now=>{render(P,now/1000);requestAnimationFrame(loop)};requestAnimationFrame(loop)}
}
})();
