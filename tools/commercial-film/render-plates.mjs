import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
if(!process.argv[2])throw Error('Indiquez le dossier de travail des médias.');
const work=resolve(process.argv[2]);
await fs.mkdir(work,{recursive:true});
const all=JSON.parse(await fs.readFile(join(here,'storyboard.json'),'utf8'));
const mascotMode=process.argv.includes('--mascot');
const logoAsset=mascotMode?'../../public/logo-mascotte.svg':'../../public/logo.svg';
const logo='data:image/svg+xml;base64,'+(await fs.readFile(join(here,logoAsset))).toString('base64');
const closingMark=mascotMode?'':'<image href="'+logo+'" x="157" y="102" width="242" height="242"/>';
const box=`<g stroke="#452b26" stroke-width="2.3" stroke-linejoin="round"><path fill="#edb557" d="M75 143l135-73 150 66-136 79z"/><path fill="#c8794c" d="M75 143l149 72v155L75 294z"/><path fill="#8f493e" d="M224 215l136-79v152l-136 82z"/><path fill="#ffe1a0" d="M133 114l143 67-32 19-144-67z"/><path fill="#f3d9a1" d="M91 210l83 42v38l-83-42z"/><path stroke="#45352d" d="M100 222v22m6-19v22m9-18v22m10-17v22m5-20v22m10-17v22m10-17v22m8-18v22m8-18v22"/></g>`;
const route=`<g><circle cx="305" cy="197" r="151" fill="url(#gold)" opacity=".92"/><circle cx="305" cy="197" r="166" fill="none" stroke="#f8d08b" opacity=".37"/><circle cx="305" cy="197" r="188" fill="none" stroke="#f8d08b" opacity=".22"/><path d="M-70 400l110-55 88 16 70-18 83 21 93-47 172 64 40 122H-60" fill="#19514d"/><path d="M-50 434Q35 411 92 430T238 416Q348 369 466 418L555 502H-50" fill="#103332"/><g fill="#b27158" stroke="#fff1d0" stroke-width="2"><path d="M342 376v-73h34v-52h37v39h25v86z"/><path d="M78 409v-49h14v-25l15-18 17 18v25h13v49z"/></g><path d="M103 378Q237 167 417 271" fill="none" stroke="#fff3cd" stroke-width="3" stroke-dasharray="6 10"/><circle cx="103" cy="377" r="9" fill="#ffb365"/><circle cx="417" cy="271" r="9" fill="#ffb365"/><path d="M401 234l18 37-41-2M105 341l-2 37 31-23" fill="none" stroke="#fff3cd" stroke-width="3"/></g>`;
const receipt=`<g transform="translate(202 75) rotate(6 100 155)"><path d="M16 0h179q16 0 16 16v294l-15-9-13 9-17-10-12 10-17-10-12 10-16-10-16 10-15-10-18 10-12-10-15 10-17-10-16 10V16Q0 0 16 0z" fill="#f9edda" stroke="#c9aa87" stroke-width="2"/><rect x="25" y="34" width="38" height="38" rx="8" fill="#e1ae65"/><path d="M37 53l5 5 10-12" fill="none" stroke="#173c36" stroke-width="3" stroke-linecap="round"/><path stroke="#73968b" stroke-width="5" stroke-linecap="round" d="M76 46h96M76 59h54M26 114h149M26 127h109M26 141h127"/><rect x="26" y="179" width="149" height="44" rx="8" fill="#eac995"/><path stroke="#1b433e" stroke-width="3" d="M37 190v21m6-21v21m7-21v21m6-21v21m5-21v21m6-21v21m7-21v21m8-21v21m5-21v21m8-21v21m8-21v21m6-21v21m7-21v21m7-21v21m6-21v21m8-21v21m6-21v21m8-21v21m6-21v21"/></g>`;
const vehicle='data:image/png;base64,'+(await fs.readFile(join(work,'original-truck.png'))).toString('base64');
const truck=await fs.readFile(join(here,'road.svg'),'utf8');
const tracking=(await fs.readFile(join(here,'tracking.svg'),'utf8')).replace('__LOGO__',logo);
const phone=rtl=>tracking.replace('__TRACK__',rtl?'تبّع الكولي ديالي':'Suivre mon colis').replace('__SEARCH__',rtl?'قلّب على الكولي':'Rechercher');
const depot=(await fs.readFile(join(here,'depot.svg'),'utf8')).replace('__BOX__',box);
const handover=`<g><path d="M241 407V172a111 111 0 0 1 222 0v235" fill="#bd7755" stroke="#f2bc76" stroke-width="8"/><path d="M269 402V177a84 84 0 0 1 168 0v225z" fill="#2a5248" stroke="#edb67b" stroke-width="3"/><path d="M294 402V183a59 59 0 0 1 118 0v219" fill="none" stroke="#729b83" stroke-width="2" opacity=".8"/><g transform="translate(30 132) rotate(-8 143 97)"><rect x="0" y="0" width="259" height="158" rx="17" fill="#f5e4bd" stroke="#c6935f" stroke-width="2"/><rect x="22" y="29" width="68" height="93" rx="9" fill="#acc0a0"/><circle cx="56" cy="60" r="13" fill="#406a5d"/><path d="M34 107c0-34 46-34 46 0" fill="#406a5d"/><path d="M109 51h123m-123 15h97m-97 15h112m-112 15h72" stroke="#749485" stroke-width="4" stroke-linecap="round"/><circle cx="241" cy="146" r="32" fill="#f1b86d" stroke="#f9deaa" stroke-width="4"/><path d="M228 147l9 9 18-21" fill="none" stroke="#1c493e" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
const end=`<g><circle cx="278" cy="223" r="163" fill="url(#gold)" opacity=".34"/><circle cx="278" cy="223" r="180" fill="none" stroke="#f3ba71" opacity=".42"/><circle cx="278" cy="223" r="200" fill="none" stroke="#f3ba71" opacity=".2"/>${closingMark}<path d="M40 405Q136 358 281 380T522 353" stroke="#eab672" opacity=".7" stroke-width="2" fill="none"/><path d="M40 415Q136 368 281 390T522 363" stroke="#74a794" opacity=".55" stroke-width="2" fill="none"/></g>`;
const arts=[route,receipt+`<g transform="translate(-8 63) scale(.80)">${box}</g>`,truck,phone,depot,
 handover+`<g transform="translate(241 252) scale(.47)">${box}</g>`,end];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try {
const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
for(const [lang,pages] of Object.entries(all))for(const [i,s] of pages.entries()){
 const rtl=lang==='ary';
 await p.setContent(`<!doctype html><meta charset="utf-8"><html lang="${lang}" dir="${rtl?'rtl':'ltr'}"><style>
 *{box-sizing:border-box}body{margin:0;background:#112c2a;color:#fff4da;font-family:${rtl?'"Noto Sans Arabic"':'Inter'},sans-serif;overflow:hidden}
 .page{position:absolute;inset:0;background:radial-gradient(ellipse at ${rtl?'23%':'77%'} 52%,#225147,#102e2a 61%,#0d2826);overflow:hidden}
 .top{position:absolute;top:50px;inset-inline:62px;display:flex;align-items:center;gap:14px;border-bottom:1px solid #fff3d530;padding-bottom:19px;color:#f6ead2}
 .top img{width:37px;height:37px}.top b{font:650 16px Inter;letter-spacing:.14em}.top small{margin-inline-start:auto;font-size:14px;color:#d9c8a9}
 .text{position:absolute;inset-inline-start:88px;top:${rtl?'167':([0,5].includes(i)?'154':'176')}px;width:605px;z-index:2}
 .k{font-size:${rtl?'18':'15'}px;font-weight:650;letter-spacing:${rtl?'0':'.2em'};color:#eec68d;display:flex;gap:10px;align-items:center}
 .k:before{content:'';height:2px;width:24px;background:#d9a363}
 h1{font-size:${rtl?'76':([0,2,4,5].includes(i)?'78':'90')}px;line-height:${rtl?'1.16':'.98'};letter-spacing:${rtl?'0':'-.065em'};font-weight:640;margin:19px 0 19px}
 h1 i{font-style:${rtl?'normal':'italic'};color:#f3c67d;font-family:${rtl?'"Noto Sans Arabic"':'Fraunces, Georgia'},serif;letter-spacing:${rtl?'0':'-.044em'};font-weight:${rtl?'650':'500'}}
 .lead{font-size:${rtl?'25':'23'}px;line-height:1.55;color:#ece3cb;margin-block-start:18px}
 .art{position:absolute;inset-inline-end:24px;top:142px;width:550px;height:468px;overflow:visible}
 .glint{opacity:.65}.smallstar{fill:#fff0cf}
 .foot{position:absolute;bottom:40px;inset-inline:64px;display:flex;gap:7px;align-items:center;color:#e3c697}
 .foot span{width:36px;height:2px;background:#ffeac848}.foot .on{background:#efba73;width:55px}
 .foot b{font:500 13px Inter;margin-inline-start:5px;color:#f1d7ac;letter-spacing:.12em}
 .capt{position:absolute;z-index:3;inset-inline:169px;bottom:67px;padding:8px 19px;background:#0a201ef5;color:#fff4dc;text-align:center;border-radius:8px;font-size:25px;font-weight:600;line-height:1.43;text-wrap:pretty}
 [dir=rtl] .lead{max-width:560px}
 [dir=rtl] .capt{font-size:25px;line-height:1.53}
 .url{color:#f3c67d;font:600 16px Inter;letter-spacing:.04em}
 .cutout{position:absolute;inset:0 auto auto 0;width:440px;height:205px}
 </style><main class="page">
 <div class="top"><img src="${logo}" alt=""><b dir="ltr">TATA GOLDEN</b><small>${rtl?'كولي بري':'ColisPrêt'}</small></div>
 <div class="text"><div class="k">${s.k}</div><h1>${s.h[0]}<br><i>${s.h[1]}</i></h1><p class="lead">${s.lead}</p>${i===6?'<p class="url" dir="ltr">duperopope.github.io/colispret/</p>':''}</div>
 <svg class="art" viewBox="0 0 550 468" aria-hidden="true"><defs><linearGradient id="gold" x2="1" y2="1"><stop stop-color="#f8d393"/><stop offset="1" stop-color="#a66048"/></linearGradient></defs>
 <path class="smallstar" d="M40 95l3 11 11 3-11 3-3 11-3-11-11-3 11-3z"/><path class="smallstar glint" d="M460 100l2 8 8 2-8 2-2 8-2-8-8-2 8-2z"/>
 ${i===3?phone(rtl):arts[i]}</svg>
 <p class="capt"></p>
 <div class="foot" aria-hidden="true">${pages.map((_,j)=>`<span class="${j===i?'on':''}"></span>`).join('')}<b dir="ltr">0${i+1} / 07</b></div>
 </main></html>`);
 await p.evaluate(()=>document.fonts.ready);
 for(const [part,text] of s.captions.entries()){
  await p.locator('.capt').evaluate((el,value)=>el.textContent=value,text);
  await p.screenshot({path:join(work,`${lang}-${i}-${part}.png`),animations:'disabled'});
 }
}
 await p.setContent(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}</style><img style="display:block;width:440px;height:205px" src="${vehicle}" alt="">`);
 await p.locator('img').evaluate(img=>img.decode());
 await p.screenshot({path:join(work,'truck-layer.png'),omitBackground:true,clip:{x:0,y:0,width:440,height:205}});
 if(mascotMode){
 await p.setContent(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}</style><img style="display:block;width:242px;height:242px" src="${logo}" alt="">`);
 await p.locator('img').evaluate(img=>img.decode());
 await p.screenshot({path:join(work,'mascot-layer.png'),omitBackground:true,clip:{x:0,y:0,width:242,height:242}});
 }
}finally{await browser.close();}
