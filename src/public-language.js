export const LANGUAGE_KEY='colispret:public-language';
const valid=value=>value==='fr'||value==='ary';

export function chooseLanguage({saved,languages=[],zone=''}={}){
 if(valid(saved))return {language:saved,suggested:false};
 const first=String(languages[0]||'').toLowerCase();
 if(/^ary(?:-|$)|^ar-ma(?:-|$)/.test(first))return {language:'ary',suggested:true};
 if(/^fr(?:-|$)/.test(first)&&!/^fr-ma(?:-|$)/.test(first))return {language:'fr',suggested:false};
 if(zone==='Africa/Casablanca'||zone==='Africa/El_Aaiun'||/^fr-ma(?:-|$)/.test(first))
  return {language:'ary',suggested:true};
 return {language:'fr',suggested:false};
}
export function readLanguage(){
 let saved;
 try{saved=localStorage.getItem(LANGUAGE_KEY);}catch{}
 return chooseLanguage({saved,languages:navigator.languages?.length?navigator.languages:[navigator.language],
  zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
}
export function saveLanguage(language){
 if(valid(language))try{localStorage.setItem(LANGUAGE_KEY,language);}catch{}
}
const fr={
 filmRegion:'Présentation vidéo de Tata Golden', filmPlay:'Lire la vidéo de présentation',
 siteLanguage:'Langue du site',watchFilm:'Voir la présentation en vidéo',
 transportLead:'Transport de colis dans les deux sens.',
 skipContent:'Aller au contenu', closeTracking:'Fermer le suivi', homeLead:'Vos colis dans les deux sens, du dépôt à la remise.',
 filmEyebrow:'LE SERVICE EN VIDÉO', filmIntro:'Du bon de dépôt au point de retrait, découvrez le trajet de votre colis en 40 secondes.',
 saturday:'Départ tous les samedis', practical:'Infos pratiques', filmLanguage:'Langue de la vidéo',
 skip:'Aller au suivi', home:'TATA GOLDEN, accueil', login:'Connexion', team:'Espace équipe', back:'Accueil suivi',
 route:'France ↔ Maroc', france:'France', morocco:'Maroc', both:'Dans les deux sens', kicker:'TRANSPORT DE COLIS',
 lead:'Du dépôt à la remise, suivez votre colis avec le numéro de votre bon.',
 track:'Suivre mon colis', last:'Consultez la dernière étape enregistrée.', number:'Numéro de suivi', tip:'Il figure sur votre bon de dépôt.',
 search:'Rechercher mon colis', waiting:'Recherche en cours…', invalid:'Saisissez le numéro indiqué sur votre bon de dépôt.',
 missing:'Aucun colis trouvé. Vérifiez le numéro indiqué sur votre bon de dépôt.',
 rate:'Trop de tentatives. Réessayez dans quelques minutes.',
 offline:'Le suivi est momentanément indisponible. Réessayez dans quelques minutes.',
 updated:'Mis à jour le', history:'Voir les étapes enregistrées', progress:'En cours',
 installRegion:'Installer ColisPrêt', installTitle:'ColisPrêt sur votre appareil',
 installLead:'Installez la version web pour retrouver le suivi depuis votre écran d’accueil.',
 install:'Installer l’application', installed:'Application déjà installée', accepted:'Demande d’installation acceptée.',
 installAppleSteps:'Partager → Écran d’accueil',
 installSamsungSteps:'Samsung Internet : menu → Ajouter la page à → Écran d’accueil',
 installAndroidSteps:'Menu du navigateur → Installer l’application',
 installMacSteps:'Safari : Fichier → Ajouter au Dock',
 journey:'LE PARCOURS', journeyTitle:'Du dépôt à la remise', deposit:'Le dépôt', transit:'Le transport', handover:'La remise',
 depositText:'Déposez votre colis et gardez le numéro sur votre bon.', transitText:'Nous acheminons votre colis vers sa destination.',
 handoverText:'Le destinataire récupère le colis au point de retrait.', footer:'Transport de colis',
 discover:'DÉCOUVRIR COLISPRÊT', filmTitle:'Comment ça marche ?',
 filmLead:'En 40 secondes, découvrez comment TATA GOLDEN suit votre colis entre la France et le Maroc.',
 transcript:'Transcription et crédits', filmAlt:'Présentation de TATA GOLDEN, vidéo sonore sous-titrée',
 filmError:'La vidéo n’a pas pu être lue.', filmOpen:'Ouvrir le fichier vidéo', filmOr:'ou', filmRead:'lire la transcription',
 authNewHelp:'Utilisez l’adresse indiquée par votre responsable et un mot de passe de 12 caractères minimum. Confirmez votre adresse avant de vous connecter.',
 authHelp:'Déjà inscrit ? Utilisez l’adresse invitée, sans attendre de code.',
 email:'Courriel',password:'Mot de passe',createAccount:'Créer mon compte',signIn:'Se connecter',
 backSignIn:'Retour à la connexion',firstSignIn:'Première connexion',
 scenePause:'Mettre en pause l’animation', scenePlay:'Lire l’animation',
 stages:{draft:'Enregistrement',ready:'En préparation',received:'Colis déposé',labelled:'Colis étiqueté',stored:'En attente d’enlèvement',
  collected:'Pris en charge',sent:'En cours de transport',transit:'En cours de transport',depot:'Arrivé au point de retrait',delivered:'Remis au destinataire',returned:'Retourné'}
};
const ary={
 filmRegion:'الفيديو التعريفي ديال طاطا گولدن', filmPlay:'شغّل الفيديو التعريفي',
 siteLanguage:'لغة الموقع',watchFilm:'شوف العرض فالفيديو',
 transportLead:'نقل الكوليات فالجوج ديال الاتجاهات.',
 skipContent:'مشي للمحتوى', closeTracking:'سدّ التتبّع', homeLead:'الكوليات ديالكم فالجوج ديال الاتجاهات، من الإيداع حتى التسليم.',
 filmEyebrow:'الخدمة فالفيديو', filmIntro:'فـ 40 ثانية، شوف الرحلة ديال الكولي ديالك من وصل الإيداع حتى لنقطة السحب.',
 saturday:'الانطلاق كل نهار السبت',practical:'معلومات مفيدة',filmLanguage:'لغة الفيديو',
 skip:'مشي لتتبّع الكولي',home:'TATA GOLDEN، الصفحة الرئيسية',login:'الدخول',team:'فضاء الفريق',back:'رجع للتتبّع',
 route:'فرنسا ↔ المغرب',france:'فرنسا',morocco:'المغرب',both:'فالجوج ديال الاتجاهات',kicker:'نقل الكوليات',
 lead:'منين تحطّ الكولي حتى يتسلّم، تبّعو بالنمرة اللي فالوصل ديالك.',
 track:'تبّع الكولي ديالي',last:'شوف آخر مرحلة تسجّلات.',number:'نمرة التتبّع',tip:'كاتلقاها فالوصل اللي خديتي ملي حطّيتي الكولي.',
 search:'قلّب على الكولي ديالي',waiting:'كنقلّبو دابا…',invalid:'كتب نمرة التتبّع اللي فالوصل ديالك.',
 missing:'ما لقيناش الكولي. تأكّد من النمرة اللي فالوصل ديالك.',
 rate:'حاولتي بزاف ديال المرّات. عاود جرّب من بعد شوية.',
 offline:'التتبّع ما خدامش دابا. عاود جرّب من بعد شوية.',
 updated:'آخر تحديث نهار',history:'شوف المراحل اللي تسجّلو',progress:'مازال فالمسار',
 installRegion:'ثبّت كولي بري',installTitle:'كولي بري فالجهاز ديالك',
 installLead:'ثبّت النسخة ديال الويب باش تتبّع الكولي من الشاشة الرئيسية.',
 install:'ثبّت التطبيق',installed:'التطبيق راه مثبّت',accepted:'تقبل الطلب ديال التثبيت.',
 installAppleSteps:'المشاركة ← زيد للشاشة الرئيسية',
 installSamsungSteps:'Samsung Internet: القائمة ← زيد الصفحة لـ ← الشاشة الرئيسية',
 installAndroidSteps:'قائمة المتصفّح ← ثبّت التطبيق',
 installMacSteps:'Safari: ملف ← زيد لـ Dock',
 journey:'المسار',journeyTitle:'من الإيداع حتى التسليم',deposit:'الإيداع',transit:'النقل',handover:'التسليم',
 depositText:'حطّ الكولي ديالك وخلّي عندك النمرة اللي فالوصل.',transitText:'كنهزّو الكولي ديالك حتى لنقطة السحب.',
 handoverText:'مول الكولي كياخدو من نقطة السحب.',footer:'نقل الكوليات',
 discover:'تعرّف على كولي بري',filmTitle:'كيفاش كيدوز الكولي؟',
 filmLead:'فـ 40 ثانية، شوف كيفاش طاطا گولدن كاتتبّع الكولي بين فرنسا والمغرب. الصوت بالفرنسية.',
 transcript:'النص بالدارجة ومصادر الفيديو',filmAlt:'فيديو تعريفي بطاطا گولدن، بالصوت والترجمة المكتوبة بالفرنسية',
 filmError:'ما قدرناش نشغّلو الفيديو.',filmOpen:'حلّ ملف الفيديو',filmOr:'ولا',filmRead:'قرا النص',
 authNewHelp:'استعمل الإيميل اللي عطاه ليك المسؤول وكلمة سرّ فيها 12 رمز على الأقل. أكّد الإيميل قبل ما تدخل.',
 authHelp:'عندك حساب ديجا؟ دخل بالإيميل اللي توصّلت فيه بالدعوة، بلا ما تتسنّى الكود.',
 email:'الإيميل',password:'كلمة السرّ',createAccount:'صايب الحساب ديالي',signIn:'دخل',
 backSignIn:'رجع للدخول',firstSignIn:'أوّل دخول',
 scenePause:'حبّس الحركة' ,scenePlay:'شغّل الحركة',
 stages:{draft:'كيتسجّل',ready:'كيتوجّد',received:'الكولي تحطّ',labelled:'تحطّات ليه اللاصيقة',stored:'كيتسنّى النقل',
  collected:'خداه النقّال',sent:'الكولي فالطريق',transit:'الكولي فالطريق',depot:'وصل لنقطة السحب',delivered:'تسلّم لمولاه',returned:'ترجّع'}
};
export const wordsFor=language=>language==='ary'?ary:fr;
export const dateLocale=language=>language==='ary'?'ar-MA':'fr-FR';
