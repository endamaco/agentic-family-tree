/* What only the online site has: the account menu and the chat. The file to share stays without them. */
(async function () {
  'use strict';
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((c) => c !== null));
    return node;
  };
  let me;
  try {
    const r = await fetch('me');
    if (!r.ok) throw new Error();
    me = await r.json();
  } catch { return; }

  const w = me.words;
  const counted = (sentence, n) => sentence.replace('{n}', n);

  /* ---- the pills at the top right ---- */
  const bar = el('div', { className: 'online-bar' });
  const search = document.getElementById('search-open');
  search.before(bar);

  const menu = el('div', { className: 'account-menu', id: 'account-menu', hidden: true },
    el('p', { textContent: me.name || w.inside }),
    me.admin ? el('a', { href: 'admin', textContent: me.waiting ? `${w.panel} (${me.waiting})` : w.panel }) : null,
    el('form', { method: 'post', action: 'logout' }, el('button', { textContent: w.signOut })));
  const account = el('button', { type: 'button', className: 'pill account', textContent: (me.name || '•').trim()[0].toUpperCase() });
  account.setAttribute('aria-label', w.account);
  account.setAttribute('aria-controls', 'account-menu');
  if (me.waiting) {
    account.append(el('span', { className: 'account-count', textContent: me.waiting }));
    account.setAttribute('aria-label', counted(w.waitingLabel, me.waiting));
  }
  const news = [
    me.waiting && (me.waiting === 1 ? w.oneWaiting : counted(w.manyWaiting, me.waiting)),
    me.failedUpdates && w.failedUpdate,
  ].filter(Boolean);
  const notice = news.length ? el('div', { className: 'online-notice' }, el('p', { textContent: news.join(' ') }), el('a', { href: 'admin', textContent: w.see })) : null;
  if (notice) {
    const dismiss = el('button', { type: 'button', textContent: w.close });
    dismiss.addEventListener('click', () => { notice.hidden = true; account.focus(); });
    notice.append(dismiss);
    notice.setAttribute('role', 'status');
  }
  const toggleMenu = (open) => { if (open && notice) notice.hidden = true; menu.hidden = !open; account.setAttribute('aria-expanded', open); };
  toggleMenu(false);
  account.addEventListener('click', () => toggleMenu(menu.hidden));
  document.addEventListener('click', (e) => { if (!menu.contains(e.target) && !account.contains(e.target)) toggleMenu(false); });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { toggleMenu(false); account.focus(); } });
  bar.append(search, account, menu);
  if (notice) bar.append(notice);
  if (!me.chat) return;

  /* ---- the chat ---- */
  const history = []; // kept in this page only
  const log = el('div', { className: 'chat-log' });
  log.setAttribute('role', 'log');
  const hello = el('p', { className: 'chat-hello', textContent: w.hello });
  log.append(hello);
  const input = el('textarea', { rows: 2, maxLength: 2000, required: true, id: 'chat-input' });
  input.setAttribute('aria-label', w.question);
  const send = el('button', { textContent: w.send, className: 'chat-send' });
  const form = el('form', { className: 'chat-form' }, input, send);
  const close = el('button', { type: 'button', className: 'chat-close', textContent: w.close });
  const panel = el('aside', { className: 'chat', id: 'chat', hidden: true },
    el('header', {}, el('h2', { textContent: w.askTitle }), close), log, form,
    el('p', { className: 'chat-note', textContent: w.note }));
  panel.setAttribute('aria-label', w.askTitle);
  const opener = el('button', { type: 'button', className: 'pill ask', textContent: w.ask });
  opener.setAttribute('aria-controls', 'chat');
  const toggle = (open) => {
    panel.hidden = !open;
    opener.setAttribute('aria-expanded', open);
    (open ? input : opener).focus({ preventScroll: true });
  };
  opener.setAttribute('aria-expanded', false);
  opener.addEventListener('click', () => toggle(panel.hidden));
  close.addEventListener('click', () => toggle(false));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); toggle(false); } });
  bar.prepend(opener);
  document.getElementById('drawer').before(panel);

  /* Answers are built node by node, never as HTML. */
  const CARD = { person: 'person', lead: 'lead', document: 'artifact' };
  function inline(text) {
    const out = [];
    let from = 0;
    for (const m of text.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\(card:(person|lead|document)\/([\w.-]+)\)/g)) {
      out.push(text.slice(from, m.index));
      if (m[1]) out.push(el('strong', {}, ...inline(m[1])));
      else {
        const link = el('button', { type: 'button', className: 'chat-link', textContent: m[2].replaceAll('**', '') });
        link.dataset[CARD[m[3]]] = m[4];
        out.push(link);
      }
      from = m.index + m[0].length;
    }
    return [...out, text.slice(from)];
  }
  function render(text) {
    const out = [];
    let list = null;
    for (const line of text.split('\n')) {
      const item = line.match(/^\s*(-|\*|\d+[.)])\s+(.*)/);
      if (item) {
        const tag = /\d/.test(item[1]) ? 'ol' : 'ul';
        if (list?.localName !== tag) out.push(list = el(tag));
        list.append(el('li', {}, ...inline(item[2])));
      } else if (line.trim()) { list = null; out.push(el('p', {}, ...inline(line.replace(/^#+\s+/, '')))); }
    }
    return out;
  }

  /** Reads the answer line by line; `onStep` hears what is going on. */
  async function ask(question, onStep) {
    let past = history.slice(-12);
    const size = () => new Blob([JSON.stringify(past)]).size;
    while (past.length && size() > 50_000) past = past.slice(2);
    const r = await fetch('chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, history: past }) });
    if (r.status === 401) return { error: 'login' };
    if (r.status === 403) return { error: 'off', message: w.off };
    if (!r.ok) return { error: 'bad', message: w.bad };
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '', last = null;
    for (;;) {
      const { value, done } = await reader.read();
      rest += value || '';
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const l of lines) { last = JSON.parse(l); if (last.step) onStep(last.step); }
      if (done) return last && !last.step ? last : { error: 'cut' };
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const question = input.value.trim();
    if (!question || send.disabled) return;
    hello.remove();
    log.querySelector('.chat-problem')?.remove();
    const mine = el('p', { className: 'chat-question', textContent: question });
    const wait = el('p', { className: 'chat-wait', textContent: w.searching });
    log.append(mine, wait);
    input.value = '';
    send.disabled = true;
    log.scrollTop = log.scrollHeight;
    let result;
    try { result = await ask(question, (step) => { wait.textContent = `${step}…`; }); } catch { result = { error: 'cut' }; }
    wait.remove();
    send.disabled = false;
    if (result.text) {
      history.push({ role: 'user', text: question }, { role: 'assistant', text: result.text });
      log.append(el('div', { className: 'chat-answer' }, ...render(result.text)));
      mine.scrollIntoView({ block: 'start' });
    } else {
      mine.remove();
      if (!input.value) input.value = question; // nothing typed is lost
      const problem = el('p', { className: 'chat-problem' });
      if (result.error === 'login') problem.append(`${w.expired} `, el('a', { href: 'login', textContent: w.signInAgain }));
      else problem.append(result.message || w.lost);
      log.append(problem);
      log.scrollTop = log.scrollHeight;
    }
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
})();
