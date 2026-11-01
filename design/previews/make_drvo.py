# Builds ekoloska-drvo.src.html: the Ekološka scroll story with the tree and the falling-leaf transitions.
# Titles and paragraphs are read from ../ekoloska-svijest-tekst.md (Vasilije's own text wins over anything written here).
import re, html

md = open('../ekoloska-svijest-tekst.md', encoding='utf-8').read().split('\n')
slides = []
i = 0
while i < len(md):
    m = re.match(r'^(\d+)\. (.+)$', md[i])
    if m:
        t = m.group(2)
        j = i + 1
        while j < len(md) and not md[j].strip():
            j += 1
        slides.append((t, md[j].strip()))
        i = j
    i += 1
assert len(slides) == 10, len(slides)
e = html.escape

old = open('ekoloska.src.html', encoding='utf-8').read()
css = old[old.index('<style>'):old.index('</style>')]
css = css.replace('.runway{height:9000px}', '.runway{height:13500px}')
css += '''
.eb{display:flex;align-items:center;gap:12px;font:600 12.5px var(--font-body);letter-spacing:.22em;text-transform:uppercase;color:#C9D6B5;margin-bottom:16px}
.eb::before{content:"";width:8px;height:8px;background:#C9D6B5}
.w{display:inline-block;overflow:hidden;vertical-align:top;padding-bottom:.14em;margin-bottom:-.14em}
.l{display:inline-block;transform:translateY(108%);transition:transform .9s cubic-bezier(.16,1,.3,1);transition-delay:var(--d,0ms)}
.slide.on .l{transform:none}
.slide:not(.on) .l{transition-duration:.2s;transition-delay:0s}
.big .w{padding-top:.12em;margin-top:-.12em}
.cue{position:absolute;right:40px;bottom:30px;display:flex;align-items:center;gap:12px;font:600 12.5px var(--font-body);letter-spacing:.22em;text-transform:uppercase;color:var(--cream)}
.cue::before{content:"";width:40px;height:2px;background:var(--moss)}
.mq{position:absolute;left:0;right:0;top:92px;overflow:hidden;white-space:nowrap}
.mt{display:inline-flex;align-items:center;gap:44px;font:300 92px/1 var(--font-head);font-variation-settings:"opsz" 144;letter-spacing:-.02em;color:var(--cream);animation:mq 24s linear infinite;will-change:transform}
.mt i{display:inline-block;width:22px;height:22px;background:var(--moss);flex:none}
@keyframes mq{from{transform:translateX(0)}to{transform:translateX(-50%)}}
#pre{position:fixed;inset:0;z-index:1000;background:var(--deep);color:var(--cream);display:flex;align-items:flex-end;justify-content:space-between;padding:40px;transition:transform .65s cubic-bezier(.22,1,.36,1)}
#pre .pl{font:600 40px/1 var(--font-head);letter-spacing:-.01em;transition:opacity .3s}
#pre .pc{font:300 120px/1 var(--font-head);font-variant-numeric:tabular-nums;transition:opacity .3s}
#pre .pc i{font-style:normal;color:var(--moss)}
#pre.fade .pl,#pre.fade .pc{opacity:0}
#pre.go{transform:translateY(-100%)}
.bare .slide,.bare .band,.bare .prog{visibility:hidden!important}
@media (prefers-reduced-motion:reduce){.l{transform:none!important;transition:none!important}#pre{display:none}}
.bgl{position:absolute;inset:0;z-index:1;background:var(--deep)}
.bg1{position:absolute;inset:0;opacity:0;visibility:hidden}
.bg1::after{content:"";position:absolute;inset:0;background:var(--deep);opacity:.22}
.bg1.dk::after{opacity:.5}
.bg1 .ph{position:absolute;inset:0;background-size:cover;background-position:center;will-change:transform}
#ash{position:absolute;inset:0;z-index:2;background:#777;mix-blend-mode:saturation;opacity:.85;pointer-events:none}
#tree{position:absolute;left:0;top:0;width:1440px;height:900px;z-index:3;pointer-events:none}
#leaves{position:absolute;left:0;top:0;width:1440px;height:900px;z-index:150;pointer-events:none}
.slide{z-index:10}
.big{left:40px;top:128px;font-size:230px}
.panel{left:40px;width:560px;padding:30px 78px 32px 40px;background:rgba(20,53,42,.9);clip-path:polygon(0 0,100% 0,calc(100% - 38px) 100%,0 100%)}
.panel.r{left:auto;right:40px;padding:30px 40px 32px 78px;clip-path:polygon(38px 0,100% 0,100% 100%,0 100%)}
.panel h2{font-size:38px;margin-bottom:12px}
.panel p{font-size:18px;line-height:1.5}
.panel .fact{font-size:14px}
.panel.wide{width:760px;left:40px;padding-right:90px}
.sheet{right:40px;clip-path:polygon(0 36px,36px 0,100% 0,100% 100%,0 100%)}
/* the heading rises letter by letter, the rest of the text comes and goes together with it */
.slide:not(.on) .panel>*:not(h2){opacity:0;transform:none}
.slide.on .panel>*:not(h2){opacity:1;transform:none;transition:opacity .45s cubic-bezier(.23,1,.32,1) .16s}
.slide.on .panel>*:nth-child(n){transition-delay:.16s}
.geo-slot{left:26px;top:52px}
.sheet path.skl{stroke-dasharray:1400;stroke-dashoffset:1400;transition:stroke-dashoffset 1.8s cubic-bezier(.6,0,.2,1)}
.on .sheet path.skl{stroke-dashoffset:0}
@media (prefers-reduced-motion:reduce){.sheet path.skl{stroke-dashoffset:0;transition:none}}
'''


def panel(k, extra='', cls=''):
    t, p = slides[k]
    return f'<div class="panel {cls}"><p class="eb">{k+1:02d} / 10</p><h2>{e(t)}</h2><p>{e(p)}</p>{extra}</div>'


S = []
S.append(f'<section class="slide" data-i="0"><div class="big">1991<small>Žabljak, 20. septembar, Deklaracija o ekološkoj državi</small></div>{panel(0)}<div class="cue">Skroluj dalje</div></section>')
S.append(f'<section class="slide" data-i="1">{panel(1, "<p class=fact><b>Oko 1,39 miliona ćelija</b>, svaka velika jedan hektar, unutar granica 23 opštine. Naši podaci.</p>", "r")}</section>')
S.append(f'<section class="slide" data-i="2">{panel(2)}</section>')
S.append(f'''<section class="slide" data-i="3">{panel(3, '<p class="fact">Rečenica o deponijama je naše zapažanje sa terena, bez brojke.</p>')}
 <div class="sheet"><h2>Šta se u Crnoj Gori koristi za poljoprivredu</h2><p class="cap">Udio u korišćenoj poljoprivrednoj površini, 2023. godine (263.522 hektara).</p>
  <div class="stack"><div style="width:94.6%;background:var(--moss)"></div><div style="width:2.7%;background:var(--burg)"></div><div style="width:2%;background:var(--forest)"></div><div style="width:.7%;background:#B58585"></div></div>
  <div class="leg"><div><i style="background:var(--moss)"></i>Livade i pašnjaci<b>94,6 %</b></div><div><i style="background:var(--burg)"></i>Oranice<b>2,7 %</b></div><div><i style="background:var(--forest)"></i>Trajni zasadi<b>2 %</b></div><div><i style="background:#B58585"></i>Bašte<b>0,7 %</b></div></div>
  <p class="src">MONSTAT, prema Četvrtom nacionalnom izvještaju o klimi (2024), str. 70. Satelit na cijeloj teritoriji nalazi oko 1,3 % njiva, a to je udio u ukupnoj površini zemlje.</p></div></section>''')
S.append(f'''<section class="slide" data-i="4">{panel(4)}
 <div class="sheet"><h2>Koliko je toplije nego u periodu 1961 do 1990</h2><p class="cap">Odstupanje prosječne godišnje temperature, u °C, po deceniji.</p><div class="bars" id="bars"></div>
  <p class="src">Hidrometeorološki i seizmološki zavod, prema izvještaju iz 2024, tabela 48. Posljednji stub su samo tri godine, 2021 do 2023.</p></div></section>''')
irr = '''<div class="sheet" style="height:560px;top:80px"><h2>Kuda ide voda</h2><div class="irr">
 <div class="col"><h4>Pljusak</h4><div class="cs a1"><div class="soil"></div><div class="grass"></div><div class="plant"></div><div class="leaf a"></div><div class="leaf b"></div><div class="root"></div><div class="wet"></div><div class="film"></div>
  <i class="drop" style="left:30%;top:8px;animation-delay:0s"></i><i class="drop" style="left:46%;top:2px;animation-delay:.25s"></i><i class="drop" style="left:62%;top:10px;animation-delay:.12s"></i><i class="drop" style="left:78%;top:4px;animation-delay:.35s"></i><i class="drop" style="left:14%;top:6px;animation-delay:.2s"></i></div>
  <p>Zemlja ne stigne da upije sve, pa dio vode otekne površinom.</p></div>
 <div class="col"><h4>Kap po kap</h4><div class="cs a2"><div class="pipe"></div><div class="soil"></div><div class="grass"></div><div class="plant"></div><div class="leaf a"></div><div class="leaf b"></div><div class="root"></div><div class="wet"></div><i class="drop" style="left:50%;margin-left:17px;top:14px"></i></div>
  <p>Voda polako ide uz korijen i ostaje tamo gdje biljci treba.</p></div></div>
 <p class="src">Ilustracija prema preporukama iz Četvrtog nacionalnog izvještaja, str. 281, 283 i 284.</p></div>'''
S.append(f'<section class="slide" data-i="5">{panel(5, "<p class=fact>Izvor za navodnjavanje: Četvrti izvještaj, str. 281, 283 i 284. Rečenica o smeću na obalama je naše zapažanje sa terena.</p>")}{irr}</section>')
S.append(f'''<section class="slide" data-i="6">{panel(6, '<p class="fact">Izvor: izvještaj iz 2024, str. 55, 58 i 98. Stvarni podaci.</p>')}
 <div class="sheet skadar"><h2>Skadarsko jezero u posljednje tri godine</h2><p class="cap">Naša linija: površina vode u našem referentnom okviru, mjesečni medijan, u km². To je naš okvir, a ne zvanična površina jezera.</p>
  <svg id="sk" width="488" height="230" viewBox="0 0 488 230" role="img" aria-label="Površina vode Skadarskog jezera, 36 mjeseci" style="display:block;margin-top:10px;overflow:visible"></svg>
  <p class="src">Sentinel-2, naš izračun iz modula Monitoring kvaliteta vode, od oktobra 2023. do septembra 2026.</p></div></section>''')
S.append(f'<section class="slide" data-i="7">{panel(7, "<p class=fact>Izvor: izvještaj iz 2024, str. 41 i 60. Rečenica o divljim deponijama je naše zapažanje, bez brojke.</p>")}</section>')
S.append(f'<section class="slide" data-i="8">{panel(8, "<p class=fact>Prve dvije preporuke su iz izvještaja (str. 281 i 283), a savjet o uzorku zemlje je naš.</p>", "r")}</section>')
srcs = ('<div class="srcs"><div>Ministarstvo ekologije, održivog razvoja i razvoja sjevera, Četvrti nacionalni izvještaj o klimi, 2024.</div>'
        '<div>Evropska agencija za životnu sredinu, Europe\'s environment 2025: Montenegro.</div>'
        '<div>Vlada Crne Gore, 20 godina ekološke države.</div>'
        '<div>ESA WorldCover 2021 (CC BY 4.0), Copernicus DEM, Sentinel-2, WorldClim.</div>'
        '<div>Granice: geoBoundaries, OpenStreetMap contributors (ODbL).</div>'
        '<div>Fotografije: Wikimedia Commons, spisak autora i licenci je u design/photo-credits-web.md.</div></div>')
mq = '<span>Čuvamo vodu</span><i></i><span>Sadimo pametno</span><i></i><span>Mislimo na decenije</span><i></i><span>Pitamo zemlju</span><i></i>'
S.append(f'<section class="slide" data-i="9"><div class="mq" aria-hidden="true"><div class="mt">{mq * 4}</div></div>{panel(9, srcs, "wide")}</section>')

bgs = ['eko_durmitor', 'eko_bobotov', 'eko_prokletije', 'eko_pond', 'eko_bobotov', 'eko_sedlo', 'eko_skadar', 'eko_biogradska', 'eko_durmitor', 'eko_prokletije']
pos = ['', '', '', '', 'background-position:30% 40%', '', '', '', 'background-position:70% 50%', '']
bg = ''.join(f'<div class="bg1{" dk" if k == 9 else ""}"><div class="ph" style="background-image:url(img/{b}.jpg);{p}"></div></div>'
             for k, (b, p) in enumerate(zip(bgs, pos)))
script = open('drvo.js', encoding='utf-8').read()

out = f'''<!doctype html>
<html lang="bs"><head><meta charset="utf-8"><title>Ekološka svijest, dizajn v4 (drvo i lišće)</title><meta name="viewport" content="width=1440">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300..800&family=Newsreader:opsz,wght@6..72,300..700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="common.css">
{css}</style></head><body>
<div id="pre" aria-hidden="true"><span class="pl">Ekološka svijest</span><span class="pc"><b id="pn" style="font-weight:300">0</b><i>%</i></span></div>
<div class="prog" id="prog"></div>
<h1 style="position:absolute;width:2px;height:2px;overflow:hidden;clip-path:inset(50%)">Ekološka svijest</h1>
<div class="runway"></div>
<div class="stage" id="stage">
<div class="bgl" id="bgl">{bg}</div><div id="ash"></div><canvas id="tree" width="1440" height="900"></canvas>
<nav class="band" aria-label="Glavna navigacija" style="z-index:200"><span class="mark">GeoSavjet</span><ul><li>Pametna poljoprivreda</li><li>Poslovna lokacija</li><li>Solarni potencijal</li><li>Monitoring kvaliteta vode</li><li class="on">Ekološka svijest</li></ul><span class="lang">Crna Gora</span></nav>
{''.join(S)}
<canvas id="leaves" width="1440" height="900"></canvas>
<div class="geo-slot" style="z-index:180"><!--GEO sec-ekoloska--></div>
</div>
<script>{script}</script>
<script type="importmap">{{"imports":{{"lenis":"https://cdn.jsdelivr.net/npm/lenis@1.3.19/dist/lenis.mjs"}}}}</script>
<script type="module">import Lenis from 'lenis';if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&new URLSearchParams(location.search).get('at')===null){{const l=new Lenis({{duration:1.15,smoothWheel:true}});const r=t=>{{l.raf(t);requestAnimationFrame(r)}};requestAnimationFrame(r)}}</script>
<script src="geo-sat.js"></script>
</body></html>'''
open('ekoloska-drvo.src.html', 'w', encoding='utf-8').write(out)
print('ok')
for k, (t, p) in enumerate(slides):
    print(k + 1, t, len(p))
