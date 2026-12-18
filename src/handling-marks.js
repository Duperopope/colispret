import {handlingLabels} from './labels.js';

const NS='http://www.w3.org/2000/svg';
const glyphs=Object.freeze({
  // Glass and stem, two arrows resting on a baseline, umbrella and rain,
  // and a package with a second layer crossed out.
  fragile:[
    'M6 3.5h12v5.25a6 6 0 0 1-12 0V3.5Z',
    'M12 14.75v5.5m-4.25 0h8.5',
  ],
  upright:[
    'M7 17.5V4.5m-3 3 3-3 3 3',
    'M17 17.5V4.5m-3 3 3-3 3 3',
    'M3.5 20.25h17',
  ],
  dry:[
    'M3 11.5a9 7 0 0 1 18 0H3Z',
    'M12 11.5v7a2 2 0 0 0 4 0M12 3.25V4.5',
    'm4.5 3.5 .75-1.25M19.5 3.5l.75-1.25',
  ],
  unstackable:[
    'M5 13h14v7H5zM5 4h14v6H5z',
    'M3.5 3.5l17 17',
  ],
});
const captions=Object.freeze({
  fragile:'Fragile',upright:'Ce côté en haut',dry:'Garder au sec',unstackable:'Ne pas empiler'
});

/** Optional handling indications; never infer or print an unselected mark. */
export function handlingMarks(selected){
  if(!selected.length)return null;
  const list=document.createElement('ul');
  list.className='cp-handling-marks';
  list.setAttribute('aria-label','Mentions de manutention');
  for(const key of Object.keys(handlingLabels)){
    if(!selected.includes(key))continue;
    const mark=document.createElement('li');
    mark.className='cp-handling-mark';
    mark.dataset.handling=key;
    const svg=document.createElementNS(NS,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','#111');
    svg.setAttribute('stroke-width','1.75');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    for(const shape of glyphs[key]){
      const path=document.createElementNS(NS,'path');
      path.setAttribute('d',shape);
      svg.append(path);
    }
    const caption=document.createElement('span');
    caption.textContent=captions[key];
    mark.append(svg,caption);
    list.append(mark);
  }
  return list;
}
