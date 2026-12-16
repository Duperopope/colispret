import React from 'react';
import {createRoot} from 'react-dom/client';
import {CitySettings} from '../../src/CitySettings';
import '../../src/style.css';
const root=createRoot(document.querySelector('#root'));
const colors={fes:'#abcd12'};
const destinations=['Fès','Marrakech','Rabat','Kénitra'];
window.patches=[];
const render=()=>root.render(<CitySettings colors={{...colors}} destinations={destinations}
 onSave={async patch=>{
  window.patches.push(patch);
  if(patch.color===null)delete colors[patch.city];else colors[patch.city]=patch.color;
  render();
 }}/>);
render();
