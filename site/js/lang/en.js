/* Every word the reader sees, in English. it.js has the same keys: a test compares the two. */
(function (global) {
  'use strict';
  const bySex = (sex, female, male, either) => (sex === 'F' ? female : sex === 'M' ? male : either);
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const NUMBERS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times'];

  const date = (iso) => {
    const [y, m, d] = iso.split('-');
    if (d) return `${Number(d)} ${MONTHS[m - 1]} ${y}`;
    return m ? `${MONTHS[m - 1]} ${y}` : y;
  };
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);
  /* "great-aunt", "great-great-aunt", then "3× great-aunt". */
  const great = (n, word) => (n > 2 ? `${n}× great-${word}` : 'great-'.repeat(n) + word);

  /* Kinship. Neutral wording unless a record or the family says which: a given name is not enough. */
  const kin = {
    direct(g, sex, maternal) {
      if (g === 0) return 'You';
      const parent = bySex(sex, 'mother', 'father', 'parent');
      if (g === 1) return capital(parent);
      if (g === 2) return `${maternal ? 'Maternal' : 'Paternal'} grand${parent}`;
      return capital(great(g - 2, `grand${parent}`));
    },
    married: (role, names) => `${role === 'mother' ? 'Mother' : 'Father'} of ${list(names)}`,
    unrelated: 'In the archive',
    /* `up` generations from you to the shared ancestor, `down` from there to them. */
    relative({ up, down, sex }) {
      const word = (female, male, either) => bySex(sex, female, male, either);
      const child = word('daughter', 'son', 'child');
      if (up === 0) return capital(down === 1 ? child : down === 2 ? `grand${child}` : great(down - 2, `grand${child}`));
      if (up === 1 && down === 1) return word('Sister', 'Brother', 'Brother or sister');
      if (up === 1) return capital(great(down - 2, word('niece', 'nephew', 'niece or nephew')));
      if (down === 1) return capital(great(up - 2, word('aunt', 'uncle', 'aunt or uncle')));
      const degree = Math.min(up, down) - 1, removed = Math.abs(up - down);
      return `${capital(NUMBERS[degree] || `${degree}th`)} cousin${removed ? ` ${TIMES[removed] || `${removed} times`} removed` : ''}`;
    },
  };

  const lang = {
    code: 'en',
    kin,
    date,
    grades: { Proven: 'Proven', Probable: 'Probable', Possible: 'Possible', Unresolved: 'Unresolved', Disproven: 'Disproven' },
    events: { born: 'birth', burial: 'burial', context: 'background', died: 'death', funeral: 'funeral', married: 'marriage', work: 'work', missing: 'missing' },
    you: 'You',

    living: 'Living',
    about: 'c. ',
    bornShort: (year) => `b. ${year}`,
    diedShort: (year) => `d. ${year}`,
    livingBorn: (sex, iso) => `Living, born ${iso.length > 7 ? 'on' : 'in'} ${date(iso)}`,
    nickname: (sex, name) => `called ${name}`,
    aka: (sex, names) => `also known as ${names.join(', ')}`,
    /* "Your father's mother" for an ahnentafel number. */
    slotName(n) {
      if (n === 1) return 'You';
      const steps = [];
      for (let x = n; x > 1; x >>= 1) steps.unshift(x & 1 ? 'mother' : 'father');
      return `Your ${steps.join('’s ')}`;
    },

    // Sources and documents
    source: 'Source',
    openOriginal: 'Open the original:',
    openOriginalOn: (host) => `Open the original on ${host}`,
    seenOn: (when) => `seen on ${when}`,
    // The chain
    settledBy: (what) => `What would settle it: ${what}`,
    restsOn: (why) => `What it rests on: ${why}`,
    weakest: 'Weakest link:',
    fromTo: (from, to) => `from ${from} to ${to}`,
    noWeakLink: 'No weak link: every step is proven, or known first-hand by a living relative',

    nav: { tree: 'Tree', artifacts: 'Documents', timeline: 'Timeline', places: 'Places', summary: 'Story', questions: 'Questions', label: 'Views' },
    zoom: { out: 'Zoom out', in: 'Zoom in', fit: 'Fit', fitLabel: 'Fit to the screen', full: 'Full screen' },
    search: { open: 'Search', label: 'Search the archive', hint: 'A person, a place or a document', none: 'Nothing in the archive matches yet.',
      place: 'Place', artifact: 'Document', event: 'Event', lead: 'Lead' },
    details: 'Details',
    documentImage: 'Picture of the document',
    close: 'Close',

    drawer: {
      caution: 'Caution:', suggestedParents: 'Suggested parents, not proven yet', suggestedSiblings: 'Brothers and sisters, not proven yet',
      siblingsButton: (n) => (n === 1 ? 'One brother or sister' : `${n} brothers and sisters`),
      parents: 'Parents', spouse: 'Partner', spouses: 'Partners', children: 'Children', siblings: 'Brothers and sisters',
      noFamily: 'No family links recorded yet.',
      onlyName: (name, born, living) => `The archive gives only the name${born ? ' and birth date' : ''} of ${name}${living ? ', who is living' : ''}.`,
      noStory: (name) => `Nothing has been written about ${name} yet.`,
      documents: 'Documents', lifeEvents: 'Life events', leads: 'Leads, not proven yet', nextRecord: 'Next record to look for',
      noNotes: 'No notes yet.', noSources: 'No sources yet.',
      tabs: { story: 'Story', family: 'Family', sources: 'Sources', notes: 'Notes' },
      showInTree: 'Show in the tree', unknown: 'Not known yet', parentOf: 'Parent of',
      belowFirst: 'The generation below comes first.', slotLeads: 'Leads', lead: 'Lead', unproven: 'Not proven yet',
      noDates: 'No dated events yet',
      totals: (people, events, images) => `${count(people, 'person', 'people')}, ${count(events, 'event', 'events')}, ${count(images, 'picture', 'pictures')}`,
      searchPlace: 'Search this place',
    },
    tree: {
      fanLabel: 'Fan tree', relativesLabel: 'Tree with brothers, sisters and cousins', shapes: 'Shape of the tree',
      fan: 'Fan', siblings: 'Siblings and cousins', line: 'Column', generations: 'Generations', generationsShown: 'Generations shown',
      all: (n) => `All ${n}`, showLeads: 'Show leads', legend: 'Key', lead: 'Lead, not proven', unknown: 'Unknown', unknownSmall: 'unknown',
      direct: 'Your ancestors', sibling: 'Brother or sister', cousin: 'Cousin', siblingDots: 'Brothers and sisters',
      siblingWords: (n) => (n === 1 ? 'one brother or sister' : `${n} brothers and sisters`),
      unknownAt: (slot) => `Unknown: ${slot}`, leadNamed: (name) => `Lead: ${name}`,
      longest: (n) => `The longest line: ${n} generations`, generation: (n) => `Generation ${n}`, with: 'with',
      columns: ['You, siblings and cousins', 'Parents, aunts and uncles', 'Grandparents', 'Great-grandparents', 'Great-great-grandparents'], ago: (g) => `${g} generations ago`,
    },
    artifacts: {
      none: 'No pictures yet. Register pages, gravestones and letters appear here once we have seen them.',
      columns: ['Title', 'Date', 'Reference'], layout: 'Layout', gallery: 'Gallery', index: 'Index',
      previous: 'Previous', next: 'Next', entry: 'Show the entry', image: 'image', unsure: 'Uncertain reading',
      brief: 'In short', facts: 'Main facts', transcription: 'Transcription', legend: 'How to read it', translation: 'Translation',
      people: 'People', related: 'Related documents',
    },
    timeline: { context: 'Background', undated: 'No date', none: 'No dated events yet. The timeline starts with the first record found.',
      which: 'Which events', main: 'Main events', all: 'All events' },
    places: { map: 'Map of the family’s places', from: 'From the year', to: 'To the year', credit: 'Today’s borders. Outlines from Natural Earth.',
      several: (n) => `${n} places`, pin: (name, n) => `${name}: ${count(n, 'event', 'events')}` },
    summary: { unproven: 'Not proven yet', sources: 'Sources', chapters: 'Chapters', download: 'Download', print: 'Print or save as PDF', file: 'family-story.html' },
    questions: {
      title: 'Open questions', intro: 'Where the tree stops, branch by branch, and the record that would take it further. The nearest generations come first.',
      whoWas: (name, mother, child) => `Who was ${name}, ${mother ? 'mother' : 'father'} of ${child}?`,
      parents: (name) => `Who were the parents of ${name}?`, parent: (mother, name) => `Who was the ${mother ? 'mother' : 'father'} of ${name}?`,
      lookFor: 'What to look for', named: (n) => (n > 1 ? 'Suggested names, not proven yet' : 'Suggested name, not proven yet'),
      open: 'Open the card', openLead: 'Open the lead',
      later: (n) => `Further back, for later: ${count(n, 'question', 'questions')}`,
      others: (n) => `Other ideas to check: ${n}`, other: 'Other',
      none: 'No open questions. After the first round of research, what to look for appears here.',
    },
  };

  if (typeof module !== 'undefined') module.exports = lang;
  else (global.LANG = global.LANG || {}).en = lang;
})(typeof window !== 'undefined' ? window : globalThis);
