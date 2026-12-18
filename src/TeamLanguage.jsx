import {usePublicLanguage} from './PublicLanguage';
import {darija} from './team-darija.js';

const french=value=>value;
const moroccan=value=>typeof value==='string'&&Object.hasOwn(darija,value)?darija[value]:value;

export function useTeamText(){
 return usePublicLanguage()?.language==='ary'?moroccan:french;
}
