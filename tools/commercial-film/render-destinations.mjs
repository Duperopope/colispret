import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {resolve,join} from 'node:path';

const work=resolve(process.argv[2]||'.');
const source=resolve(process.argv[3]||'.');
const data=JSON.parse(await fs.readFile(new URL('./destinations.json',import.meta.url),'utf8'));
if(data.length!==4||data.some(page=>page.length!==9)||new Set(data.flat().map(entry=>entry[0])).size!==36)throw Error('Liste des 36 destinations requise.');
const logo='data:image/svg+xml;base64,'+(await fs.readFile(join(source,'public/logo-mascotte.svg'))).toString('base64');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 for(const lang of ['fr','ary'])for(const [i,group] of data.entries()){
  const rtl=lang==='ary', names=group.map(n=>n[rtl?1:0]);
  const kicker=rtl?'خطوط التوصيل':'RÉSEAU DE DESTINATIONS';
  const heading=rtl?'المدن اللي كنوصلو ليها':'Destinations au Maroc';
  const alt=rtl?'كولي بري':'ColisPrêt';
  const number=rtl?['١','٢','٣','٤'][i]+' / ٤':(i+1)+' / 4';
  await page.setContent(`<!doctype html><meta charset="UTF-8"><html lang="${lang}" dir="${rtl?'rtl':'ltr'}"><style>
  *{box-sizing:border-box}html,body{margin:0;width:1280px;height:720px;overflow:hidden}
  body{font-family:${rtl?'"Noto Sans Arabic"':'Inter'},sans-serif;color:#fff4da;background:radial-gradient(ellipse at ${rtl?'10':'90'}% 5%,#2c5e50,#102e2a 56%,#0d2826)}
  .route{position:absolute;width:480px;height:265px;inset-inline-end:0;top:0;opacity:.34}
  header{position:absolute;inset-inline:62px;top:50px;display:flex;align-items:center;gap:14px;border-bottom:1px solid #fff3d530;padding-bottom:19px;color:#f6ead2}
  header img{width:37px;height:37px}header b{font:650 16px Inter;letter-spacing:.14em}header small{margin-inline-start:auto;font-size:15px;color:#d9c8a9}
  main{position:absolute;inset-inline:62px;top:129px}
  .kicker{color:#f3c67d;font-size:${rtl?27:18}px;font-weight:650;letter-spacing:${rtl?'0':'.18em'};margin:0}
  h1{margin:0 0 25px;color:#fff4da;font-size:${rtl?59:66}px;font-weight:700;line-height:1.26;letter-spacing:${rtl?'0':'-.055em'}}
  ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin:0}
  li{border:1px solid #e8cb934d;border-radius:20px;min-height:94px;display:flex;align-items:center;gap:15px;padding:13px 15px;background:#1a493e}
  li:nth-child(3n+2){background:#1b433e}li:nth-child(3n){background:#1e463c}
  li svg{width:24px;height:28px;flex:none;color:#f3c67d}
  li span{font-size:${rtl?'47':'42'}px;font-weight:650;line-height:1.24;letter-spacing:${rtl?'0':'-.049em'}}
  li span.long{font-size:${rtl?'43':'36'}px}
  footer{position:absolute;bottom:40px;inset-inline:64px;display:flex;gap:9px;align-items:center;color:#e3c697}
  footer span{width:40px;height:3px;background:#ffeac848}footer .on{background:#efba73;width:60px}
  footer b{font-size:18px;margin-inline-start:5px;color:#f1d7ac;letter-spacing:.12em}
  </style><svg class="route" viewBox="0 0 480 265" aria-hidden="true"><path d="M470 13C358 107 283 4 204 130S121 193 20 215" fill="none" stroke="#f8d08b" stroke-width="2" stroke-dasharray="6 12"/><circle cx="204" cy="130" r="13" fill="#efb36c"/><circle cx="204" cy="130" r="27" stroke="#efb36c" fill="none"/></svg>
  <header><img src="${logo}" alt=""><b dir="ltr">TATA GOLDEN</b><small>${alt}</small></header>
  <main><p class="kicker">${kicker}</p><h1>${heading}</h1>
   <ul>${names.map(name=>`<li><svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 26C9 21 3 16 3 11a9 9 0 1 1 18 0c0 5-6 10-9 15z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="11" r="3" fill="currentColor"/></svg><span class="${name.length>13?'long':''}">${name}</span></li>`).join('')}</ul></main>
  <footer aria-hidden="true">${data.map((_,j)=>`<span class="${j===i?'on':''}"></span>`).join('')}<b dir="ltr">${number}</b></footer></html>`);
  await page.evaluate(()=>document.fonts.ready);
  const layout=await page.locator('li').evaluateAll(nodes=>nodes.map(el=>{const box=el.getBoundingClientRect(),t=el.querySelector('span').getBoundingClientRect();return {text:el.textContent,w:box.width,h:box.height,wrapped:t.height>63,clipped:t.left<box.left+6||t.right>box.right-6||t.bottom>box.bottom-8||box.bottom>=660};}));
  if(layout.some(n=>n.clipped||n.wrapped))throw Error(JSON.stringify(layout));
  await page.screenshot({path:join(work,`destinations-${lang}-${i}.png`),animations:'disabled'});
 }
}finally{await browser.close();}
