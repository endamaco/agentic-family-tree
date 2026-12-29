/* The pages written by the server: sign-in, waiting, panel. The first two must never say whose archive it is. */
import { PRICES } from './budget.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || `&#${c.charCodeAt(0)};`));

export function createPages({ root, words }) {
  const { pages: w, panel: t, locale, code } = words;
  const comma = new Intl.NumberFormat(locale).format(1.5).includes(',');
  const decimal = (s) => (comma ? s.replace('.', ',') : s);
  const dollars = (micro, digits = 2) => (comma ? `${decimal((micro / 1e6).toFixed(digits))} $` : `$${(micro / 1e6).toFixed(digits)}`);
  const plain = (micro) => decimal(String(micro / 1e6));
  const when = (ms) => (ms ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(ms) : t.never);

  const shell = (body, { script = '', wide = false } = {}) => `<!doctype html>
<html lang="${code}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive"><title>${w.title}</title>
<link rel="stylesheet" href="${root}pages.css"></head>
<body><main class="${wide ? 'wide' : 'card'}">${body}</main>${script}</body></html>`;
  const google = (label) => `<p><a class="button" href="${root}google">${label}</a></p>`;

  const lived = (p) => {
    const born = p.birth?.date?.slice(0, 4), died = p.death?.date?.slice(0, 4);
    return born || died ? ` (${born || '?'}${died ? `–${died}` : ''})` : '';
  };
  const form = (action, id, inside, extra = '') => `<form method="post" action="${root}admin/${action}"${extra}><input type="hidden" name="id" value="${esc(id)}">${inside}</form>`;
  const button = (action, id, label, extra) => form(action, id, `<button class="button">${label}</button>`, extra);

  function admin({ users, isAdmin, settings, today, last30, people, update, version, chatReady }) {
    const name = (u) => `<strong>${esc(u.name || u.email)}</strong><br><span class="muted">${esc(u.email)}</span>`;
    const full = (p) => `${p.given} ${p.surname || ''}`.trim();
    const options = [...people].sort((a, b) => full(a).localeCompare(full(b), code));
    const pending = users.filter((u) => u.status === 'pending');
    const approved = users.filter((u) => u.status === 'approved');
    const closed = users.filter((u) => ['rejected', 'revoked'].includes(u.status));

    const person = (u) => `<select name="person" aria-label="${t.card}"><option value="">${t.noCard}</option>${options.map((p) =>
      `<option value="${esc(p.id)}"${p.id === u.personId ? ' selected' : ''}>${esc(full(p))}${lived(p)}</option>`).join('')}</select>`;
    const row = (u) => `<li><div class="who">${name(u)}<br><span class="muted">${isAdmin(u) ? `${t.admin} · ` : ''}${t.today(dollars(today.perUser.get(u.id) || 0, 3))} · ${t.lastSeen(when(u.lastSeen))}</span></div>
    ${form('person', u.id, `<label><span>${t.card}</span>${person(u)}</label>
      ${isAdmin(u) ? `<input type="hidden" name="chat" value="1"><p class="muted">${t.adminText}</p>` : `
      <label class="check"><input type="checkbox" name="chat" value="1"${u.chat ? ' checked' : ''}> ${t.canChat}</label>
      <label><span>${t.dailyLimit}</span><input name="limit" inputmode="decimal" size="6" value="${u.limitMicro === null ? '' : plain(u.limitMicro)}" placeholder="${plain(settings.userLimit)}"></label>`}
      <button class="button">${t.save}</button>`, ' class="fields"')}
    ${isAdmin(u) ? '' : button('remove', u.id, t.remove, ` data-confirm="${esc(t.confirmRemove(u.name || u.email))}"`)}</li>`;

    return shell(`<p><a href="${root}">${t.back}</a></p><h1>${t.title}</h1>
<section><h2>${t.requests(pending.length)}</h2>${pending.length ? `<ul class="rows">${pending.map((u) => `<li><div class="who">${name(u)}<br><span class="muted">${when(u.createdAt)}</span></div>
  <div class="actions">${button('approve', u.id, t.approve)}
  ${form('approve', u.id, `<input type="hidden" name="chat" value="1"><button class="button">${t.approveChat}</button>`)}
  ${button('reject', u.id, t.reject)}</div></li>`).join('')}</ul>` : `<p class="muted">${t.noRequests}</p>`}</section>
<section><h2>${t.members(approved.length)}</h2><p class="muted">${t.membersText}</p>
  <ul class="rows">${approved.map(row).join('')}</ul>
  <form method="post" action="${root}admin/add" class="fields"><label><span>${t.addText}</span><input type="email" name="email" required placeholder="${t.addHint}"></label><button class="button">${t.add}</button></form>
  <p class="muted">${t.noEmails}</p></section>
${closed.length ? `<section><h2>${t.closed(closed.length)}</h2><ul class="rows">${closed.map((u) => `<li><div class="who">${name(u)}<br><span class="muted">${t[u.status]}</span></div><div class="actions">${button('approve', u.id, t.approve)}</div></li>`).join('')}</ul></section>` : ''}
<section><h2>${t.chat}</h2>${chatReady ? '' : `<p class="notice">${t.noKey}</p>`}
  <p>${t.spentToday(dollars(today.total), dollars(settings.totalLimit), dollars(today.admin))}<br><span class="muted">${t.spent30(dollars(last30.total), dollars(last30.admin))}</span></p>
  <form method="post" action="${root}admin/settings" class="fields">
  <label class="check"><input type="checkbox" name="on" value="1"${settings.chatOn ? ' checked' : ''}> ${t.chatOn}</label>
  <label><span>${t.model}</span><select name="model">${Object.entries(PRICES).map(([id, p]) => `<option value="${id}"${id === settings.model ? ' selected' : ''}>${p.name}</option>`).join('')}</select></label>
  <label><span>${t.userLimit}</span><input name="user" inputmode="decimal" size="6" required value="${plain(settings.userLimit)}"></label>
  <label><span>${t.totalLimit}</span><input name="total" inputmode="decimal" size="6" required value="${plain(settings.totalLimit)}"></label>
  <button class="button">${t.save}</button></form></section>
<section><h2>${t.system}</h2><p>${t.version(esc(version))}</p>${update.map((u) => `<p>${u.ok ? '' : `<strong>${t.failed}</strong> `}${t.lastUpdate} ${esc(u.app)}, ${when(Date.parse(u.at))} <span class="muted">${esc(String(u.version).slice(-12))}</span></p>`).join('')}</section>`,
    { wide: true, script: `<script src="${root}admin.js"></script>` });
  }

  return {
    login: () => shell(`<h1>${w.title}</h1><p>${w.private}</p>${google(w.signIn)}<p class="muted">${w.firstTime}</p>`),
    waiting: () => shell(`<h1>${w.sent}</h1><p>${w.sentText}</p>`),
    refused: () => shell(`<h1>${w.refused}</h1><p>${w.refusedText}</p>${google(w.otherAccount)}`),
    failed: () => shell(`<h1>${w.failed}</h1><p>${w.failedText}</p>${google(w.signIn)}`),
    message: (text) => shell(`<h1>${w.notSaved}</h1><p>${esc(text)}</p><p><a class="button" href="${root}admin">${w.backToPanel}</a></p>`),
    admin,
  };
}
