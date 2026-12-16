// Ne jamais découper automatiquement un nom composé ou une raison sociale.
export function clientName({firstName,lastName,name}) {
 if(firstName===undefined && lastName===undefined) return {name:(name??'').trim()};
 const given=(firstName??'').trim(),family=(lastName??'').trim();
 return {firstName:given,lastName:family,name:[given,family].filter(Boolean).join(' ')};
}
