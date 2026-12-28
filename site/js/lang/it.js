/* Every word the reader sees, in Italian. en.js has the same keys: a test compares the two. */
(function (global) {
  'use strict';
  const bySex = (sex, female, male, either) => (sex === 'F' ? female : sex === 'M' ? male : either);
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

  const date = (iso) => {
    const [y, m, d] = iso.split('-');
    if (d) return `${Number(d)}${Number(d) === 1 ? '°' : ''} ${MONTHS[m - 1]} ${y}`;
    return m ? `${MONTHS[m - 1]} ${y}` : y;
  };

  /* Kinship. Neutral wording unless a record or the family says which: a given name is not enough. */
  const ORDINALS = ['', 'primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo'];
  const FOREBEARS = { 2: 'nonn', 3: 'bisnonn', 4: 'trisnonn', 5: 'quadrisnonn' };
  const forebear = (g, sex) => {
    const stem = FOREBEARS[g];
    if (stem) return bySex(sex, `${stem}a`, `${stem}o`, `${stem}o o ${stem}a`);
    return `${bySex(sex, 'antenata', 'antenato', 'antenato o antenata')} di ${g} generazioni fa`;
  };
  // "tua madre", "un bisnonno": the ancestor through whom somebody is related.
  const through = ({ g, sex }) => (g === 1 ? bySex(sex, 'tua madre', 'tuo padre', 'un genitore')
    : bySex(sex, 'una ', 'un ', 'un ') + forebear(g, sex));

  const kin = {
    direct(g, sex, maternal) {
      if (g === 0) return 'Tu';
      if (g === 1) return bySex(sex, 'Madre', 'Padre', 'Genitore');
      const word = capital(forebear(g, sex));
      return g === 2 ? word + (maternal ? ' matern' : ' patern') + (sex === 'F' ? 'a' : 'o') : word;
    },
    married: (role, names) => `${role === 'mother' ? 'Madre' : 'Padre'} di ${names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names[0]}`,
    unrelated: "Nell'archivio",
    /* `up` generations from you to the shared ancestor, `down` from there to them; via(g) is your ancestor on that way. */
    relative({ up, down, sex, via }) {
      const word = (female, male, either) => bySex(sex, female, male, either);
      const sibling = word('Sorella', 'Fratello', 'Fratello o sorella');
      const child = word('Figlia', 'Figlio', 'Figlio o figlia');
      if (up === 0) return { 1: child, 2: 'Nipote', 3: 'Pronipote' }[down] || 'Discendente';
      if (up === 1) return { 1: sibling, 2: 'Nipote', 3: 'Pronipote' }[down] || 'Discendente di un fratello o di una sorella';
      if (down === 1) {
        if (up === 2) return word('Zia', 'Zio', 'Zio o zia');
        if (up === 3) return word('Prozia', 'Prozio', 'Prozio o prozia');
        return `${sibling} di ${through(via(up - 1))}`;
      }
      const n = Math.min(up, down) - 1;
      const degree = n === 1 ? '' : ` di ${ORDINALS[n] || `${n}°`} grado`;
      if (down > up) return `${down - up === 1 ? child : 'Discendente'} di un cugino o di una cugina${degree}`;
      const cousin = word('Cugina', 'Cugino', 'Cugino o cugina') + degree;
      return up === down ? cousin : `${cousin} di ${through(via(up - down))}`;
    },
  };

  const lang = {
    code: 'it',
    kin,
    date,
    grades: { Proven: 'Provato', Probable: 'Probabile', Possible: 'Possibile', Unresolved: 'Irrisolto', Disproven: 'Smentito' },
    events: { born: 'nascita', burial: 'sepoltura', context: 'contesto', died: 'morte', funeral: 'funerale', married: 'matrimonio', work: 'lavoro', missing: 'disperso' },
    you: 'Tu',

    living: 'Vivente',
    about: 'ca. ',
    bornShort: (year) => `n. ${year}`,
    diedShort: (year) => `m. ${year}`,
    livingBorn(sex, iso) {
      const day = Number(iso.slice(8));
      const when = !day ? `nel ${date(iso)}` : day === 8 || day === 11 ? `l’${date(iso)}` : `il ${date(iso)}`;
      return `Vivente, ${sex === 'F' ? 'nata' : 'nato'} ${when}`;
    },
    nickname: (sex, name) => `${sex === 'F' ? 'detta' : 'detto'} ${name}`,
    aka: (sex, names) => `${sex === 'F' ? 'nota' : 'noto'} anche come ${names.join(', ')}`,
    /* "La madre di tuo padre" for an ahnentafel number. */
    slotName(n) {
      if (n === 1) return 'Tu';
      const steps = [];
      for (let x = n; x > 1; x >>= 1) steps.push(x & 1 ? 'madre' : 'padre');
      const your = { madre: 'tua madre', padre: 'tuo padre' }[steps.pop()];
      if (!steps.length) return capital(your);
      const first = (word) => (word === 'madre' ? 'la madre' : 'il padre');
      if (steps.length === 1) return `${capital(first(steps[0]))} di ${your}`;
      return `Dal lato di ${your}: ${first(steps[0])}${steps.slice(1).map((w) => (w === 'madre' ? ' della madre' : ' del padre')).join('')}`;
    },

    // Sources and documents
    source: 'Fonte',
    openOriginal: "Apri l'originale:",
    openOriginalOn: (host) => `Apri l'originale su ${host}`,
    seenOn: (when) => `visto il ${when}`,
    // The chain
    settledBy: (what) => `Lo deciderebbe: ${what}`,
    restsOn: (why) => `Su che cosa si basa: ${why}`,
    weakest: 'Anello più debole:',
    fromTo: (from, to) => `da ${from} ${/^a/i.test(to) ? 'ad' : 'a'} ${to}`,
    noWeakLink: 'Nessun anello debole: ogni passaggio è provato, o lo conosce di persona un familiare vivente',

    nav: { tree: 'Albero', artifacts: 'Documenti', timeline: 'Cronologia', places: 'Luoghi', summary: 'Racconto', questions: 'Domande', label: 'Viste' },
    zoom: { out: 'Rimpicciolisci', in: 'Ingrandisci', fit: 'Adatta', fitLabel: 'Adatta allo schermo', full: 'Schermo intero' },
    search: { open: 'Cerca', label: "Cerca nell'archivio", hint: 'Una persona, un luogo o un documento', none: "Nell'archivio non c'è ancora niente che corrisponda.",
      place: 'Luogo', artifact: 'Documento', event: 'Evento', lead: 'Pista' },
    details: 'Dettagli',
    documentImage: 'Immagine del documento',
    close: 'Chiudi',

    drawer: {
      caution: 'Cautela:', suggestedParents: 'Genitori proposti, non ancora provati', suggestedSiblings: 'Fratelli e sorelle, non ancora provati',
      siblingsButton: (n) => (n === 1 ? 'Un fratello o una sorella' : `${n} fratelli e sorelle`),
      parents: 'Genitori', spouse: 'Coniuge', spouses: 'Coniugi', children: 'Figli', siblings: 'Fratelli e sorelle',
      noFamily: 'Nessun legame di famiglia registrato finora.',
      onlyName: (name, born, living) => `Di ${name} l'archivio riporta solo il nome${born ? ' e la data di nascita' : ''}${living ? ', perché è una persona vivente' : ''}.`,
      noStory: (name) => `Su ${name} non è ancora stato scritto niente.`,
      documents: 'Documenti', lifeEvents: 'Fatti della vita', leads: 'Piste, non ancora provate', nextRecord: 'Prossimo documento da cercare',
      noNotes: 'Nessuna nota per ora.', noSources: 'Nessuna fonte per ora.',
      tabs: { story: 'Storia', family: 'Famiglia', sources: 'Fonti', notes: 'Note' },
      showInTree: "Mostra nell'albero", unknown: 'Non ancora noto', parentOf: 'Genitore di',
      belowFirst: 'Prima va completata la generazione sotto.', slotLeads: 'Piste', lead: 'Pista', unproven: 'Non ancora provato',
      noDates: 'Nessun fatto datato per ora',
      totals: (people, events, images) => `${count(people, 'persona', 'persone')}, ${count(events, 'fatto', 'fatti')}, ${count(images, 'immagine', 'immagini')}`,
      searchPlace: 'Cerca in questo luogo',
    },
    tree: {
      fanLabel: 'Albero a ventaglio', relativesLabel: 'Albero con fratelli, sorelle e cugini', shapes: "Forma dell'albero",
      fan: 'Ventaglio', siblings: 'Fratelli e cugini', line: 'Colonna', generations: 'Generazioni', generationsShown: 'Generazioni mostrate',
      all: (n) => `Tutte ${n}`, showLeads: 'Mostra le piste', legend: 'Legenda', lead: 'Pista, non provata', unknown: 'Ignoto', unknownSmall: 'ignoto',
      direct: 'Da chi discendi', sibling: 'Fratello o sorella', cousin: 'Cugino o cugina', siblingDots: 'Fratelli e sorelle',
      siblingWords: (n) => (n === 1 ? 'un fratello o una sorella' : `${n} fratelli e sorelle`),
      unknownAt: (slot) => `Ignoto: ${slot}`, leadNamed: (name) => `Pista: ${name}`,
      longest: (n) => `La linea più lunga: ${n} generazioni`, generation: (n) => `Generazione ${n}`, with: 'con',
      columns: ['Tu, fratelli e cugini', 'Genitori e zii', 'Nonni e prozii', 'Bisnonni', 'Trisnonni', 'Quadrisnonni'], ago: (g) => `${g} generazioni fa`,
    },
    artifacts: {
      none: 'Nessuna immagine per ora. Pagine di registro, lapidi e lettere compaiono qui dopo che le abbiamo viste.',
      columns: ['Titolo', 'Data', 'Collocazione'], layout: 'Disposizione', gallery: 'Galleria', index: 'Indice',
      previous: 'Precedente', next: 'Successivo', entry: 'Mostra la voce', image: 'immagine', unsure: 'Lettura incerta',
      brief: 'In breve', facts: 'Dati principali', transcription: 'Trascrizione', legend: 'Come si legge', translation: 'Traduzione',
      people: 'Persone', related: 'Documenti collegati',
    },
    timeline: { context: 'Sfondo storico', undated: 'Senza data', none: 'Nessun fatto datato per ora. La cronologia comincia con il primo documento trovato.',
      which: 'Quali fatti', main: 'Principali', all: 'Tutti i fatti' },
    places: { map: 'Mappa dei luoghi di famiglia', from: "Dall'anno", to: "All'anno", credit: 'Confini di oggi. Contorni di Natural Earth.',
      several: (n) => `${n} luoghi`, pin: (name, n) => `${name}: ${count(n, 'fatto', 'fatti')}` },
    summary: { unproven: 'Non ancora provato', sources: 'Fonti', chapters: 'Capitoli', download: 'Scarica', print: 'Stampa o salva in PDF', file: 'storia-di-famiglia.html' },
    questions: {
      title: 'Domande aperte', intro: "Dove l'albero si ferma, ramo per ramo, e il documento che farebbe andare avanti. Prima le generazioni più vicine.",
      whoWas: (name, mother, child) => `Chi era ${name}, ${mother ? 'la madre' : 'il padre'} di ${child}?`,
      parents: (name) => `Chi erano i genitori di ${name}?`, parent: (mother, name) => `Chi era ${mother ? 'la madre' : 'il padre'} di ${name}?`,
      lookFor: 'Che cosa cercare', named: (n) => (n > 1 ? 'Nomi proposti, non ancora provati' : 'Nome proposto, non ancora provato'),
      open: 'Apri la scheda', openLead: 'Apri la pista',
      later: (n) => `Più indietro, da affrontare dopo: ${n === 1 ? 'una domanda' : `${n} domande`}`,
      others: (n) => `Altre ipotesi da verificare: ${n}`, other: 'Altro',
      none: 'Nessuna domanda aperta. Dopo la prima ricerca, qui compare che cosa cercare.',
    },
  };

  if (typeof module !== 'undefined') module.exports = lang;
  else (global.LANG = global.LANG || {}).it = lang;
})(typeof window !== 'undefined' ? window : globalThis);
