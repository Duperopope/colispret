import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {resolve,join} from 'node:path';
const work=resolve(process.argv[2]||'.');
const hours=JSON.parse(await fs.readFile(new URL('./agency-hours.json',import.meta.url),'utf8'));
const logo='data:image/svg+xml;base64,'+(await fs.readFile(new URL('../../public/logo-mascotte.svg',import.meta.url))).toString('base64');
const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 for (const lang of ['fr','ary']){
  const rtl=lang==='ary', spec=hours[lang];
  await page.setContent(`<!doctype html><meta charset="utf-8"><html lang="${lang}" dir="${rtl?'rtl':'ltr'}"><style>
   *{box-sizing:border-box}body{margin:0;min-height:720px;color:#fff4da;background:radial-gradient(ellipse at ${rtl?'18':'82'}% 26%,#285449,#102e2a 64%,#0d2826);font-family:${rtl?'"Noto Sans Arabic"':'Inter'},sans-serif}
   header{margin:50px 62px 0;display:flex;align-items:center;gap:14px;border-bottom:1px solid #fff3d530;padding-bottom:19px}
   header img{width:37px;height:37px}header b{font:650 16px Inter;letter-spacing:.14em}
   main{margin:70px 95px 0;max-width:1090px}
   p{margin:0;color:#f3c67d;font-size:26px;font-weight:650}
   h1{margin:7px 0 34px;font-size:${rtl?61:69}px;line-height:1.32;letter-spacing:${rtl?'0':'-.055em'};max-width:940px}
   section{display:flex;align-items:center;justify-content:space-between;gap:32px;min-height:110px;border-radius:22px;background:#1a493e;border:1px solid #e8cb934d;padding:10px 32px;width:100%;font-size:${rtl?49:46}px;line-height:1.25}
   section strong{color:#ffdc9c;white-space:nowrap;font-variant-numeric:tabular-nums}
   address{font-size:30px;font-style:normal;color:#e3ddc6;margin-top:27px;text-align:${rtl?'right':'left'}}
   svg{width:150px;height:150px;position:absolute;inset-inline-end:96px;top:118px;opacity:.20}
   footer{position:absolute;height:3px;bottom:57px;inset-inline:95px;background:linear-gradient(90deg,#efba73,#e3c6972e)}
  </style><header><img src="${logo}" alt=""><b dir="ltr">TATA GOLDEN</b></header>
   <svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="#f3c67d" stroke-width="2.5"><circle cx="60" cy="60" r="52"/><path d="M60 26v35l26 14" stroke-width="5" stroke-linecap="round"/></svg>
   <main><p>${escape(spec.kicker)}</p><h1>${escape(spec.title)}</h1>
   <section><span>${escape(spec.days)}</span><strong dir="ltr">${escape(spec.hours)}</strong></section>
   <address dir="ltr">${escape(hours.address)}</address></main><footer></footer></html>`);
  await page.evaluate(()=>document.fonts.ready);
  if(await page.locator('section, address,h1').evaluateAll(nodes=>nodes.some(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().bottom>650)))throw Error('Texte hors du cadre');
  await page.screenshot({path:join(work,`agency-hours-${lang}.png`)});
 }
}finally{await browser.close()}
