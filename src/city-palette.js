// Fixed sRGB picks for consistent labels across browsers and OS color pickers.
const originals=[
 ['#ffb3aa','Rose saumon','وردي سلموني'],['#ff6f61','Corail','مرجاني'],['#ef323d','Rouge vif','حمر فاقع'],['#b81728','Rouge profond','حمر غامق'],['#801c3a','Bordeaux','بورضو'],['#5d3436','Brun rouge','بني محمر'],
 ['#ffd4ad','Pêche','خوخي'],['#ffa760','Abricot','مشمشي'],['#ff8317','Orange vif','برتقالي فاقع'],['#d9531e','Orange brûlé','برتقالي غامق'],['#a74633','Terracotta','طوبي'],['#8a542b','Cuivre','نحاسي'],
 ['#fff0a3','Jaune pastel','صفر فاتح'],['#ffe11c','Jaune citron','صفر حامض'],['#ffca1c','Jaune doré','صفر ذهبي'],['#ca9416','Ocre','مغري'],['#9b7313','Moutarde','صفر ديال الموطارد'],['#e1c49b','Sable','لون الرمل'],
 ['#cbf090','Vert citron','خضر حامض'],['#87d990','Vert tendre','خضر فاتح'],['#55ad3e','Vert pomme','خضر تفاحي'],['#578132','Vert olive','خضر زيتوني'],['#108453','Émeraude','خضر زمردي'],['#286c59','Vert forêt','خضر الغابة'],
 ['#a9f0e2','Menthe','أخضر نعناعي'],['#1bc4c8','Turquoise','فيروزي'],['#00868f','Bleu canard','زرق مخضر'],['#84c9ff','Bleu ciel','زرق سماوي'],['#326cec','Bleu royal','زرق ملكي'],['#112f6a','Bleu nuit','زرق الليل'],
 ['#ffc0e4','Rose clair','وردي فاتح'],['#e6419f','Fuchsia','فوشيا'],['#a72f86','Magenta','ماجينطا'],['#c6a9f4','Lavande','لافاند'],['#7849d3','Violet vif','بنفسجي فاقع'],['#4e286d','Prune','بنفسجي غامق'],
 ['#ffffff','Blanc','بيض'],['#efe9db','Ivoire','عاجي'],['#bcc7ce','Gris clair','رمادي فاتح'],['#687787','Ardoise','رمادي مزرق'],['#41474c','Anthracite','رمادي غامق'],['#141719','Noir','كحل']
];
export const paletteFamilies=[
 ['rouges','Rouges','درجات الحمر','ffded6 ff988c f45469 f06156 dc1629 c3382c af554d 9b2947 8d1021 751e25 6c1837 501d2d'],
 ['oranges','Oranges et bruns','درجات البرتقالي والبني','ffe5ce f9c188 ffad27 f27831 f47754 e67348 cc6210 b85f1e a05a58 a06640 794a39 54332a'],
 ['jaunes','Jaunes et beiges','درجات الصفر والبيج','fff6d5 fff682 f3e98b f7ec37 f4db4d f0c23c dbab34 bda64d b19a25 9d8028 d8b58b c69f72'],
 ['verts','Verts','درجات الخضر','e8f7cf daf3a4 c2e146 a5cc52 95b95c 68bf5e 45a34a 309860 377644 44633e 235838 143b25'],
 ['bleus','Bleus et turquoises','درجات الزرق والفيروزي','def3ff ade4fc 53c7ef 209fd9 1f80bf 507fca 335da6 424d95 1e328e 117482 16828b 086358'],
 ['violets','Roses et violets','درجات الوردي والبنفسجي','ffe8f7 f9bae1 f689ce ed70aa d359bd b857af ad7bce ae98ef 8b66d6 6745a0 493b83 391f62'],
 ['neutres','Gris et neutres','درجات الرمادي والألوان المحايدة','f7faf8 edf0ee e5e2e0 dad3cf cec8c1 b3b7c1 9e9ea2 858d90 767778 5f6769 333e45 23292d']
];
const byFamily=paletteFamilies.map(([id,fr,ary,extras],row)=>[
 ...originals.slice(row*6,row*6+6).map(([hex,a,b])=>[hex,a,b,id]),
 ...extras.split(' ').map((hex,index)=>['#'+hex,fr+' '+(index+1),ary+' '+(index+1),id])
]);
// When showing all colors, offer every family from the first screen.
export const cityPalette=byFamily[0].flatMap((_,index)=>byFamily.map(family=>family[index]));
// Keep exact matches in their family; otherwise compare the current sRGB color
// with all accessible samples using red-mean weighted RGB distance.
export function nearestColorFamily(value){
 const hex=customCityColor(String(value??''));
 if(!hex)return paletteFamilies[0][0];
 const exact=cityPalette.find(([color])=>color===hex);
 if(exact)return exact[3];
 const rgb=color=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 const [r,g,b]=rgb(hex);
 let nearest=paletteFamilies[0][0], best=Infinity;
 for(const [color,,,family] of cityPalette){
  const [sr,sg,sb]=rgb(color), redMean=(r+sr)/512;
  const distance=(2+redMean)*(r-sr)**2+4*(g-sg)**2+(3-redMean)*(b-sb)**2;
  if(distance<best){nearest=family;best=distance;}
 }
 return nearest;
}
export function customCityColor(value){
 const hex=value.trim().toLowerCase();
 return /^#?[0-9a-f]{6}$/.test(hex)?'#'+hex.replace(/^#/,''):null;
}
