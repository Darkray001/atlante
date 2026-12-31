/**
 * Dizionario italiano categorizzato per il rilevamento entità di Atlante®.
 * Categorie separate per trasparenza e manutenzione: il set unificato
 * (STOPWORD_SET) unisce le categorie con la lista storica del motore.
 */

export const ARTICOLI = new Set(['il','lo','la','i','gli','le','un','uno','una','del','dello','della','dei','degli','delle','nel','nello','nella','nei','nelle','sul','sullo','sulla','sui','sulle','al','allo','alla','ai','agli','alle','dal','dallo','dalla','dai','dagli','dalle']);
export const PREPOSIZIONI = new Set(['di','da','in','con','su','per','tra','fra','a','e','ed','verso','presso','contro','oltre','durante','secondo','lungo','accanto','davanti','dietro','vicino','lontano','sopra','sotto','dentro','fuori','prima','dopo','senza','mediante','tranne','eccetto','salvo']);
export const PRONOMI = new Set(['io','tu','lui','lei','noi','voi','loro','egli','ella','essi','esse','mio','mia','tuo','tua','suo','sua','nostro','nostra','vostro','vostra','questo','questa','quelli','quelle','quello','quella','questi','queste','chi','che','cui','quale','quali','quanto','quanti','tutti','tutte','tutto','nessuno','qualcuno','qualcosa','niente','nulla','ognuno','ciascuno','chiunque']);
export const AUSILIARI = new Set(['essere','avere','è','sono','sei','siamo','siete','ho','hai','ha','hanno','aveva','avevo','fu','furono','sarà','saranno','era','erano','stato','stata','stati','state','vado','va','vanno','andare','venire','fare','dire','stare']);
export const AVVERBI_COMUNI = new Set(['già','gia','ora','adesso','oggi','ieri','domani','stamani','stasera','stanotte','presto','tardi','subito','sempre','mai','spesso','talvolta','ancora','anche','molto','tanto','poco','quasi','appena','davvero','proprio','certo','forse','qui','lì','li','là','laggiù','altrove','insieme','davvero']);
export const MARCATORI_DISCORSO = new Set(['tuttavia','eppure','mentre','quando','allora','subito','nessuno','qualcuno','ognuno','finalmente','improvvisamente','intanto','poi','dopo','prima','invece','infine','quindi','così','cosi','dunque','ecco','ma','però','pero','sebbene','poiché','siccome','finché','benché','frattanto','intanto','dopotutto','inoltre','tuttavia','eppure']);
export const GIORNI_E_MOMENTI = new Set(['lunedì','martedì','mercoledì','giovedì','venerdì','sabato','domenica','lunedi','martedi','mercoledi','giovedi','venerdi','mattino','mattina','sera','notte','pomeriggio','giorno','mezzogiorno','mezzanotte','alba','tramonto']);
export const MESI = new Set(['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre']);
export const STAGIONI = new Set(['primavera','estate','autunno','inverno']);
export const DIREZIONI = new Set(['nord','sud','est','ovest','nordest','nord-est','nordovest','nord-ovest','sudest','sud-est','sudovest','sud-ovest','meridione','settentrione','oriente','occidente']);
export const ABBREVIAZIONI = new Set(['sig','dott','cap','ecc','ing','prof','avv','nob','es','p','fig','art','n','vs','ca']);
export const NOMI_COMUNI = new Set(['cosa','volta','volte','parte','modo','mano','occhi','casa','uomo','donna','gente','terra','cielo','vento','fuoco','acqua','luce','ombra','ombre','sole','luna','stella','stelle','giorno','notte','tempo','mondo','vita','morte','amore','paura','speranza','silenzio','parola','parole','voce','occhi','cuore','anima','corpo','sangue','notte','giorno']);

const LEGACY_RAW = `il lo la i gli le un uno una del della dei degli delle nel nella nei nelle sul sulla sui sulle al alla alle dal dalla dai dagli dalle che e ed è sono sei siamo siete ho hai ha hanno aveva aveva avevo aver essere sarà saranno era erano fu furono è stato stata stati
io tu lui lei noi voi loro questo questa questi queste quello quella chi cosa come quando dove perché perche ma però pero anche ancora già gia ora adesso poi dopo prima mentre qui lì li là su giù nel dentro fuori sopra sotto senza verso presso contro tra fra con da di a in su per
ecco dunque allora invece infine quindi così cosi poi dopo prima durante lungo lungo
lunedì martedì mercoledì giovedì venerdì sabato domenica gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre lunedi martedi mercoledi giovedi venerdi
mattino mattina sera notte pomeriggio giorno sera mezzogiorno mezzanotte alba tramonto
uno due tre quattro cinque sei sette otto nove dieci mille primo prima secondo terza volta volte volte
casa uomo donna gente gente cosa cosa volta volte parte parte modo volta mano occhi occhi
signore signora signor signora padrona padrone
dio dei dei cielo terra mare vento fuoco acqua luce ombra ombre luce luce sole luna sole luna stella stelle
re regina principe principessa duca duchessa conte contessa barone baronessa cavaliere dama maestro maestra capitano generale colonnello soldato
buono buona cattivo cattiva grande piccolo piccola vecchi vecchio vecchia giovane nuovo nuova antica antico
molto tanto poco poco quasi appena sempre mai spesso talvolta oggi ieri domani stamani stasera stanotte
lui lei essi esse egli ella noi voi loro mio mia tuo tua suo sua nostro vostri questo questa quello quella questi queste quelli quelle
tutti tutte tutto tutti nessuno qualcuno qualcosa niente nulla ognuno ciascuno chiunque qualunque
se non nel nella quando come dove perché perche quanto quanti quale quali che cosa chi cui
sì no forse certo davvero proprio quasi quasi appena appena sempre sempre mai mai oggi oggi ieri ieri domani domani
vecchio nuova nuova grande grande piccolo piccola bella bello bella brutto brutta
`;

const legacyWords = LEGACY_RAW.split(/\s+/).filter(Boolean).map((w) => w.toLowerCase().replace(/[.,;:!?"]/g, ''));

export const STOPWORD_SET: Set<string> = new Set<string>([
  ...ARTICOLI, ...PREPOSIZIONI, ...PRONOMI, ...AUSILIARI, ...AVVERBI_COMUNI,
  ...MARCATORI_DISCORSO, ...GIORNI_E_MOMENTI, ...MESI, ...STAGIONI, ...DIREZIONI,
  ...NOMI_COMUNI, ...legacyWords,
]);

export function isStopword(word: string): boolean {
  return STOPWORD_SET.has(word.toLowerCase().replace(/[.,;:!?"]/g, ''));
}
export function isAbbreviation(word: string): boolean {
  return ABBREVIAZIONI.has(word.toLowerCase().replace(/[.,;:!?"]/g, ''));
}
