// Fixed sRGB picks for consistent labels across browsers and OS color pickers.
export const cityPalette=[
 ['#ffb3aa','Rose saumon','وردي سلموني'],['#ff6f61','Corail','مرجاني'],['#ef323d','Rouge vif','حمر فاقع'],['#b81728','Rouge profond','حمر غامق'],['#801c3a','Bordeaux','بورضو'],['#5d3436','Brun rouge','بني محمر'],
 ['#ffd4ad','Pêche','خوخي'],['#ffa760','Abricot','مشمشي'],['#ff8317','Orange vif','برتقالي فاقع'],['#d9531e','Orange brûlé','برتقالي غامق'],['#a74633','Terracotta','طوبي'],['#8a542b','Cuivre','نحاسي'],
 ['#fff0a3','Jaune pastel','صفر فاتح'],['#ffe11c','Jaune citron','صفر حامض'],['#ffca1c','Jaune doré','صفر ذهبي'],['#ca9416','Ocre','مغري'],['#9b7313','Moutarde','صفر ديال الموطارد'],['#e1c49b','Sable','لون الرمل'],
 ['#cbf090','Vert citron','خضر حامض'],['#87d990','Vert tendre','خضر فاتح'],['#55ad3e','Vert pomme','خضر تفاحي'],['#578132','Vert olive','خضر زيتوني'],['#108453','Émeraude','خضر زمردي'],['#286c59','Vert forêt','خضر الغابة'],
 ['#a9f0e2','Menthe','أخضر نعناعي'],['#1bc4c8','Turquoise','فيروزي'],['#00868f','Bleu canard','زرق مخضر'],['#84c9ff','Bleu ciel','زرق سماوي'],['#326cec','Bleu royal','زرق ملكي'],['#112f6a','Bleu nuit','زرق الليل'],
 ['#ffc0e4','Rose clair','وردي فاتح'],['#e6419f','Fuchsia','فوشيا'],['#a72f86','Magenta','ماجينطا'],['#c6a9f4','Lavande','لافاند'],['#7849d3','Violet vif','بنفسجي فاقع'],['#4e286d','Prune','بنفسجي غامق'],
 ['#ffffff','Blanc','بيض'],['#efe9db','Ivoire','عاجي'],['#bcc7ce','Gris clair','رمادي فاتح'],['#687787','Ardoise','رمادي مزرق'],['#41474c','Anthracite','رمادي غامق'],['#141719','Noir','كحل']
];
export function customCityColor(value){
 const hex=value.trim().toLowerCase();
 return /^#?[0-9a-f]{6}$/.test(hex)?'#'+hex.replace(/^#/,''):null;
}
