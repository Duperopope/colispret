const star='18,5.5 21.7,17.1 12,9.9 24,9.9 14.3,17.1 18,5.5';
export function CountryFlag({country}){
 return <svg className="tg-country-flag" width="21" height="14" viewBox="0 0 36 24" aria-hidden="true" focusable="false">
  {country==='FR'?<>
   <path fill="#002654" d="M0 0h12v24H0z"/>
   <path fill="#fff" d="M12 0h12v24H12z"/>
   <path fill="#ed2939" d="M24 0h12v24H24z"/>
  </>:<>
   <path fill="#c1272d" d="M0 0h36v24H0z"/>
   <polyline points={star} fill="none" stroke="#006233" strokeWidth="1.45" strokeLinejoin="miter"/>
  </>}
 </svg>;
}
