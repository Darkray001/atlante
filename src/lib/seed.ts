import type { World, EntityType, Entity, Story, Chapter, WorldSettings } from './types';
import { uid, slugify } from './types';

const BUILTIN: Array<Omit<EntityType, 'id' | 'worldId' | 'sortOrder'>> = [
  { name: 'Personaggi', icon: 'Users', color: '#7C6AAE', fields: ['Ruolo', 'Specie / Origine', 'Fazione', 'Stato', 'Età / Periodo', 'Luogo attuale'], builtin: true },
  { name: 'Luoghi', icon: 'MapPin', color: '#4E7A5A', fields: ['Tipo di luogo', 'Regione', 'Clima', 'Popolazione', 'Fazione dominante'], builtin: true },
  { name: 'Fazioni', icon: 'Flag', color: '#B06A3B', fields: ['Natura', 'Leader', 'Sede', 'Ideologia', 'Alleati', 'Rivali'], builtin: true },
  { name: 'Eventi', icon: 'CalendarClock', color: '#A64949', fields: ['Data / Era', 'Luogo', 'Partecipanti', 'Esito'], builtin: true },
  { name: 'Oggetti', icon: 'Gem', color: '#3E7C8A', fields: ['Categoria', 'Creatore', 'Proprietario attuale', 'Proprietà'], builtin: true },
  { name: 'Concetti e Sistemi', icon: 'Sparkles', color: '#8A7A3E', fields: ['Ambito', 'Regole chiave', 'Limiti'], builtin: true },
  { name: 'Note libere', icon: 'NotebookPen', color: '#6B6B6B', fields: [], builtin: true },
];

export function builtinTypes(worldId: string): EntityType[] {
  return BUILTIN.map((b, i) => ({ ...b, id: uid(), worldId, sortOrder: i }));
}

function row(key: string, value: string, entityId: string | null = null) {
  return { id: uid(), key, value, entityId };
}

export function seedAll(): { world: World; types: EntityType[]; entities: Entity[]; stories: Story[]; chapters: Chapter[]; settings: WorldSettings } {
  const now = Date.now();
  const world: World = { id: uid(), name: 'Il Regno di Bruma', slug: slugify('Il Regno di Bruma'), createdAt: now, updatedAt: now };
  const types = builtinTypes(world.id);
  const t = (name: string) => types.find((x) => x.name === name)!;

  const mk = (partial: Partial<Entity> & Pick<Entity, 'typeId' | 'title'>): Entity => ({
    id: uid(), worldId: world.id, aliases: [], tags: [], status: 'Canonico', parentId: null,
    infobox: [], body: '', ignoredNames: [], sortOrder: 0, cover: null, createdAt: now, updatedAt: now, ...partial,
  });

  const regno = mk({
    typeId: t('Luoghi').id, title: 'Regno del Nord', tags: ['geografia', 'regno'], sortOrder: 0,
    infobox: [row('Tipo di luogo', 'Regno montuoso'), row('Regione', 'Nordest del continente'), row('Clima', 'Freddo e nebbioso'), row('Popolazione', 'Circa 400.000 abitanti')],
    body: '<p>Il <strong>Regno del Nord</strong> è un regno di valli strette e porti di pescatori, governato fazioni in bilico tra la corte di Porto Grigio e le casate delle montagne. La nebbia che risale dal mare detta i ritmi della vita quotidiana, dei commerci e dei viaggi.</p><p>Chi arriva qui per la prima volta deve imparare a leggere la nebbia come una mappa: dove il vento la dirada si aprono i sentieri, dove si infittisce la Valle di Bruma scompare del tutto.</p>',
  });
  const valle = mk({
    typeId: t('Luoghi').id, title: 'Valle di Bruma', parentId: regno.id, tags: ['geografia', 'valle'], sortOrder: 1,
    infobox: [row('Tipo di luogo', 'Valle fluviale'), row('Regione', 'Regno del Nord', regno.id), row('Clima', 'Umido, nebbioso in autunno'), row('Popolazione', '12.000 abitanti')],
    body: '<p>La <strong>Valle di Bruma</strong> è la valle principale del Regno del Nord. Il fiume Bruma la attraversa da nord a sud, alimentando i mulini di Porto Grigio e i campi terrazzati dei villaggi sparsi lungo le sue sponde.</p><p>Nei mesi autunnali la nebbia copre la valle per giorni interi: gli abitanti dicono che in quei giorni la Torre delle Nebbie veglia su tutto, e che nessuno dovrebbe mettersi in viaggio verso Monte Cenerino senza una lanterna accesa.</p>',
  });
  const porto = mk({
    typeId: t('Luoghi').id, title: 'Porto Grigio', parentId: valle.id, tags: ['geografia', 'porto', 'città'], sortOrder: 2,
    infobox: [row('Tipo di luogo', 'Città portuale'), row('Regione', 'Valle di Bruma', valle.id), row('Clima', 'Ventoso, salino'), row('Popolazione', '8.500 abitanti'), row('Fazione dominante', 'Ordine della Cenere')],
    body: '<p><strong>Porto Grigio</strong> è il principale scalo marittimo della Valle di Bruma. Le sue banchine di pietra scura accolgono pescherecci, mercantili e le navi dell\'Ordine della Cenere, che pattugliano la costa contro i pirati delle Isole del Salice.</p><p>Il quartiere dei lanternaai è famoso in tutto il regno: ogni sera centinaia di lanterne vengono accese per guidare le barche nella nebbia, e la più grande — la Lanterna della Veglia — non si spegne mai.</p>',
  });
  const torre = mk({
    typeId: t('Luoghi').id, title: 'Torre delle Nebbie', parentId: valle.id, tags: ['geografia', 'torre', 'misteri'], sortOrder: 3,
    infobox: [row('Tipo di luogo', 'Torre di guardia'), row('Regione', 'Valle di Bruma', valle.id), row('Clima', 'Freddo, sempre avvolta nella nebbia')],
    body: '<p>La <strong>Torre delle Nebbie</strong> sorge su uno sperone roccioso all\'imboccatura della Valle di Bruma. Costruita secoli fa come torre di avvistamento, oggi è presidiata da pochi custodi dell\'Ordine della Cenere e da Varek, che vi trascorre le notti di guardia quando la nebbia si infittisce.</p><p>Si dice che dalla cima della torre, nelle notti senza vento, si sentano voci provenire dalla nebbia stessa. Nessuno le ha mai registrate in incantesimi credibili, ma il fenomeno ha dato vita a decine di leggende locali.</p>',
  });
  const varek = mk({
    typeId: t('Personaggi').id, title: 'Varek il Grigio', aliases: ['Varek', 'il Grigio', 'Capitano Varek'], tags: ['protagonista', 'esploratore'], sortOrder: 0,
    infobox: [row('Ruolo', 'Esploratore e custode della Torre delle Nebbie'), row('Specie / Origine', 'Umana — Valle di Bruma'), row('Fazione', 'Ordine della Cenere'), row('Stato', 'Vivo'), row('Età / Periodo', '34 anni, Era della Lanterna'), row('Luogo attuale', 'Porto Grigio', porto.id)],
    body: '<p><strong>Varek il Grigio</strong> — per tutti semplicemente Varek — è un esploratore al servizio dell\'Ordine della Cenere. Ha percorso a piedi ogni sentiero della Valle di Bruma e conosce la nebbia meglio di chiunque altro a Porto Grigio.</p><p>È lui a custodire la Torre delle Nebbie nelle settimane di bonaccia autunnale, e sempre lui a partire verso Monte Cenerino quando le lanterne si spengono una dopo l\'altra. «La nebbia non mente», ripete spesso. «Siamo noi che smettiamo di ascoltarla.»</p>',
  });
  const ordine = mk({
    typeId: t('Fazioni').id, title: 'Ordine della Cenere', aliases: ['l\'Ordine', 'Ordine'], tags: ['fazione', 'milizia'], sortOrder: 0,
    infobox: [row('Natura', 'Ordine di guardiani e veille'), row('Leader', 'Gran Custode Maera Voss'), row('Sede', 'Porto Grigio', porto.id), row('Ideologia', 'Vegliare finché la cenere non torni cenere')],
    body: '<p>L\'<strong>Ordine della Cenere</strong> è l\'ordine che da tre secoli presidia la costa del Regno del Nord. I suoi membri — i Custodi — mantengono le lanterne accese, pattugliano le scogliere e custodiscono la Torre delle Nebbie.</p><p>Non tutti a Porto Grigio vedono di buon occhio l\'Ordine: i mercanti lo accusano di tassare i commerci, i pescatori lo considerano un male necessario. Varek stesso è entrato nell\'Ordine da ragazzo, ma non ha mai smesso di chiedersi perché la sede principale fosse proprio a Porto Grigio.</p>',
  });
  const anello = mk({
    typeId: t('Oggetti').id, title: 'Anello della Veglia', aliases: ['l\'Anello'], tags: ['reliquia', 'magia'], sortOrder: 0,
    infobox: [row('Categoria', 'Reliquia / gioiello'), row('Creatore', 'Sconosciuto'), row('Proprietario attuale', 'Varek il Grigio', varek.id), row('Proprietà', 'Si riscalda quando la nebbia è troppo fitta')],
    body: '<p>L\'<strong>Anello della Veglia</strong> è un anello di ferro scuro con una sola pietra grigia, conservato per generazioni dai Custodi della Torre delle Nebbie. Quando la nebbia si infittisce oltre il naturale, la pietra si riscalda al punto da diventare scomoda da portare.</p><p>Varek lo porta al dito medio della mano sinistra. Non sa da dove venga, ma sa che è appartenuto al primo custode della torre — e che nessuno, in tre secoli, lo ha mai visto raffreddarsi del tutto.</p>',
  });
  const notte = mk({
    typeId: t('Eventi').id, title: 'La Notte delle Lanterne', aliases: ['Notte delle Lanterne'], tags: ['evento', 'leggendario'], sortOrder: 0, status: 'In corso',
    infobox: [row('Data / Era', 'Autunno, Era della Lanterna — circa 20 anni fa'), row('Luogo', 'Porto Grigio', porto.id), row('Partecipanti', 'Varek il Grigio', ), row('Esito', 'Tutte le lanterne della costa si spensero in una sola notte')],
    body: '<p>Durante la <strong>Notte delle Lanterne</strong>, vent\'anni fa, ogni lanterna della costa del Regno del Nord si spense nella stessa ora, benché i Custodi dell\'Ordine della Cenere le avessero appena accese. Perse la vita un intero equipaggio diretto a Porto Grigio.</p><p>Da allora l\'evento è commemorato ogni autunno: le famiglie del porto depongono lanterne spente lungo le scogliere, in memoria dei naufraghi. Varek aveva quattordici anni, quella notte, e fu l\'ultimo a vedere una luce muoversi nella nebbia verso la Torre delle Nebbie.</p>',
  });
  // fix participant infobox ref
  notte.infobox[2].entityId = varek.id;

  const magia = mk({
    typeId: t('Concetti e Sistemi').id, title: 'Magia delle Nebbie', aliases: ['magia della nebbia'], tags: ['magia', 'sistema'], sortOrder: 0,
    infobox: [row('Ambito', 'Magia'), row('Regole chiave', 'La nebbia fitta amplifica gli incantesimi; le lanterne accese li contengono'), row('Limiti', 'Nessun incantesimo funziona oltre la linea delle lanterne')],
    body: '<p>La <strong>Magia delle Nebbie</strong> è il sistema di incantesimi e pratiche legato alla nebbia costiera del Regno del Nord. Non è una teoria accademica: è un insieme di gesti, parole e luci che i Custodi trasmettono di generazione in generazione.</p><p>Le regole chiave sono tre. Primo: la nebbia fitta amplifica ogni incantesimo, anche involontario. Secondo: una lanterna accesa contiene e delimita il potere. Terzo: oltre la linea delle lanterne, nessun incantesimo è affidabile — è per questo che la Torre delle Nebbie non viene mai spenta.</p>',
  });
  const appunti = mk({
    typeId: t('Note libere').id, title: 'Appunti sparsi sulla Valle', tags: ['appunti', 'bozza'], sortOrder: 0, status: 'Bozza',
    infobox: [],
    body: '<p>Appunti sparsi, da ordinare:</p><ul><li>Il fiume Bruma cambia colore dopo la Notte delle Lanterne — verificare.</li><li>Chi custodiva la Torre delle Nebbie prima di Varek?</li><li>Le Isole del Salice: mandare Varek a esplorarle in primavera?</li><li>La Casata Morvèn controlla ancora i mulini di Porto Grigio?</li></ul>',
  });

  const entities = [regno, valle, porto, torre, varek, ordine, anello, notte, magia, appunti];

  const story: Story = { id: uid(), worldId: world.id, title: 'Cronache di Bruma', sortOrder: 0, createdAt: now, updatedAt: now };
  const cap1: Chapter = {
    id: uid(), worldId: world.id, storyId: story.id, partTitle: 'Parte prima — La Valle', title: 'Capitolo primo · Il Porto Grigio',
    body: '<p>La nebbia era scesa su Porto Grigio prima ancora che il sole fosse sorto, e Varek il Grigio fissò il molo deserto con le mani in tasca, stringendo senza saperlo l\'Anello della Veglia. «Non è una buona mattina per le partenze», disse l\'uomo accanto a lui.</p><p>«Non è mai una buona mattina, in questa valle», rispose Varek, e guardò verso la Torre delle Nebbie, che si perdeva bianca nella bruma. Da qualche parte lassù aspettava Maera Voss, Gran Custode dell\'Ordine della Cenere, con notizie che nessuno a Porto Grigio voleva sentire.</p><p>La strada per la torre saliva costeggiando il fiume, e ogni tanto una lanterna accesa segnava il sentiero. Seraphine di Valcora camminava al suo fianco senza fiato, maledicendo la nebbia e il Capitano Varek in eguali misure. «Se arriviamo a Monte Cenerino prima del tramonto sarà un miracolo», sussurrò Seraphine di Valcora, stringendosi nella mantella.</p><p>Varek sorrise. «I miracoli, qui, li contiamo in lanterne.» E proseguirono verso nord, mentre alle loro spalle Porto Grigio si spegneva un\'altra volta nella nebbia, e la Casata Morvèn chiudeva i cancelli dei mulini.</p>',
    synopsis: 'Varek parte da Porto Grigio verso la Torre delle Nebbie con Seraphine di Valcora. Prima menzione dell\'incidente di Monte Cenerino.',
    status: 'Prima stesura', povEntityId: varek.id, locationEntityId: porto.id, timeline: 'Autunno, Era della Lanterna — giorno 1',
    targetWords: 1500, ignoredNames: [], sortOrder: 0, createdAt: now, updatedAt: now,
  };
  const cap2: Chapter = {
    id: uid(), worldId: world.id, storyId: story.id, partTitle: 'Parte prima — La Valle', title: 'Capitolo secondo · La Torre delle Nebbie',
    body: '<p>Quando raggiunsero la Torre delle Nebbie, la nebbia si era diradata soltanto intorno alla pietra più alta, come se la torre stessa la tenesse a bada. Maera Voss li attendeva sulla soglia, con la mantella dell\'Ordine della Cenere stretta alle spalle.</p><p>«Le lanterne lungo la costa si sono spente di nuovo», disse Maera. «Tutte, tranne questa.» Varek guardò l\'Anello della Veglia: la pietra era calda, più calda del solito.</p><p>Seraphine di Valcora non disse nulla. Guardava la valle in basso, dove Porto Grigio non si vedeva più, e pensava alle parole che la Casata Morvèn aveva sussurrato al suo orecchio prima della partenza: la nebbia non è un tempo, è un segnale.</p>',
    synopsis: 'Maera Voss accoglie Varek e Seraphine alla torre. Le lanterne si sono spente di nuovo, come nella Notte delle Lanterne.',
    status: 'Scaletta', povEntityId: varek.id, locationEntityId: torre.id, timeline: 'Autunno, Era della Lanterna — giorno 1, sera',
    targetWords: 1200, ignoredNames: [], sortOrder: 1, createdAt: now, updatedAt: now,
  };

  const settings: WorldSettings = { worldId: world.id, ignoredNames: [], ollamaEnabled: false, ollamaEndpoint: 'http://localhost:11434', ollamaModel: 'qwen2.5:7b-instruct' };
  return { world, types, entities, stories: [story], chapters: [cap1, cap2], settings };
}

export function freshWorld(name: string): { world: World; types: EntityType[]; settings: WorldSettings } {
  const now = Date.now();
  const world: World = { id: uid(), name, slug: slugify(name), createdAt: now, updatedAt: now };
  const types = builtinTypes(world.id);
  const settings: WorldSettings = { worldId: world.id, ignoredNames: [], ollamaEnabled: false, ollamaEndpoint: 'http://localhost:11434', ollamaModel: 'qwen2.5:7b-instruct' };
  return { world, types, settings };
}
