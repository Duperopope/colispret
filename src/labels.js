export const handlingLabels=Object.freeze({
  fragile:'Fragile', upright:'Haut ↑', dry:'Garder au sec', unstackable:'Ne pas empiler'
});
const palette=['#0f766e','#1e40af','#b42318','#e9ae22','#6d28d9','#c45100','#9d174d','#336523'];
const validColor=value=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value);
export function cityKey(city){
  return city.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu,'').replace(/[\s-]+/g,' ');
}
export function cityColor(city,colors={}){
  const key=cityKey(city);
  if(Object.hasOwn(colors,key)&&validColor(colors[key]))return colors[key];
  // Stable fallback until a dispatcher chooses the city's permanent colour.
  let hash=0;
  for(const char of key)hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;
  return palette[hash%palette.length];
}
export function inkFor(color){
  const [r,g,b]=color.slice(1).match(/../g).map(hex=>{
    const v=parseInt(hex,16)/255;
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b>.179?'#000':'#fff';
}
export function validateHandling(values=[]){
  if(!Array.isArray(values)||values.length>Object.keys(handlingLabels).length||
    new Set(values).size!==values.length||![...values].every(v=>typeof v==='string'&&Object.hasOwn(handlingLabels,v)))
    throw new TypeError('Mentions de manutention invalides.');
  return [...values];
}
export function validateCityColors(colors={}){
  if(!colors||typeof colors!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(colors))||Object.keys(colors).length>10000)
    throw new TypeError('Liste de couleurs de tri invalide.');
  const result={};
  for(const [city,color] of Object.entries(colors)){
    const key=cityKey(city);
    if(!key||city.length>40||/[\u0000-\u001f\u007f]/.test(city)||['__proto__','constructor','prototype'].includes(key)||Object.hasOwn(result,key)||!validColor(color))
      throw new TypeError('Ville ou couleur de tri invalide.');
    result[key]=color.toLowerCase();
  }
  return result;
}
