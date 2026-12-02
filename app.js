/* TeoNet Superadmin – Verwaltung aller TeoNet-Konten und Apps */
'use strict';

// Versionsnummer 0.X.Y – neue Funktion: X + 1 (Y auf 0); Fehlerkorrektur oder Anpassung: Y + 1
const VERSION = '0.1.0';

const CFG = window.TEONET_CONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

// ------------------------------------------------------------------ Hilfen
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = () => $('#main');
function toast(text, ms = 2800) {
  const t = $('#toast'); t.textContent = text; t.classList.add('zeigen');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('zeigen'), ms);
}
function fehler(e) { console.error(e); toast('Fehler: ' + (e?.message || e), 5000); }
async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}
function zeigeModal(titel, inhalt, binden) {
  return new Promise((fertig) => {
    const hg = document.createElement('div');
    hg.className = 'modal-hg';
    hg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(titel)}">
      <div class="modal-kopf"><h2>${esc(titel)}</h2><button class="icon-btn" data-zu aria-label="Schließen">✕</button></div>
      <div class="modal-inhalt">${inhalt}</div></div>`;
    document.body.appendChild(hg);
    const zu = (wert) => { hg.remove(); fertig(wert); };
    $('[data-zu]', hg).onclick = () => zu();
    hg.addEventListener('click', (e) => { if (e.target === hg) zu(); });
    if (binden) binden($('.modal-inhalt', hg), zu);
  });
}
const datum = (ts) => (ts ? new Date(ts).toLocaleDateString('de-AT') : '');

// ------------------------------------------------------------------ Zustand
const S = { me: null, konten: [], mitglied: [], gruppen: [], suche: '', rollenGruppe: null };
const kontoName = (k) => (k ? (k.benutzername || k.email || '?') : '?');
const kontoVon = (id) => S.konten.find((k) => k.id === id);
const gruppeVon = (id) => S.gruppen.find((g) => g.id === id);
const mitglied = (kontoId, gruppeId) => S.mitglied.find((m) => m.konto_id === kontoId && m.gruppe_id === gruppeId);
const rollenName = (g, r) => ((g?.rollen || []).find((x) => x.id === r) || {}).name || r;

async function laden() {
  const [k, m, g] = await Promise.all([
    q(sb.from('konten').select('*')),
    q(sb.from('mitgliedschaften').select('*')),
    q(sb.from('gruppen').select('*').order('sortierung')),
  ]);
  S.konten = k.sort((a, b) => kontoName(a).localeCompare(kontoName(b), 'de'));
  S.mitglied = m; S.gruppen = g;
}

// Edge Function „teonet“ (Superadmin-Aktionen)
const sa = (aktion, daten = {}) => TeoNet.funktion({ aktion, ...daten });

// ------------------------------------------------------------------ Seiten
const SEITEN = [
  { id: 'start', titel: 'Übersicht', gruppe: 'Verwaltung', render: seiteStart },
  { id: 'konten', titel: 'Benutzer:innen', gruppe: 'Verwaltung', render: seiteKonten },
  { id: 'zugriffe', titel: 'Zugriffe', gruppe: 'Verwaltung', render: seiteZugriffe },
  { id: 'rollen', titel: 'Rollen je App', gruppe: 'Verwaltung', render: seiteRollen },
  { id: 'apps', titel: 'Apps', gruppe: 'Verwaltung', render: seiteApps },
  { id: 'konto', titel: 'TeoNet-Konto', gruppe: 'Konto', render: () => TeoNet.kontoSeite() },
];

function zeichneNav(aktiv) {
  const nav = $('#nav');
  let zu = [];
  try { zu = JSON.parse(localStorage.getItem('navZu') || '[]'); } catch (e) { zu = []; }
  let html = '', gruppe = '';
  SEITEN.forEach((s) => {
    if (s.gruppe !== gruppe) {
      if (gruppe) html += '</div>';
      gruppe = s.gruppe;
      const offen = !zu.includes(gruppe);
      html += `<button type="button" class="gruppe" data-gruppe="${esc(gruppe)}" aria-expanded="${offen}">
        <span>${esc(gruppe)}</span><span class="pfeil" aria-hidden="true">▾</span></button>
        <div class="gruppe-inhalt" ${offen ? '' : 'hidden'}>`;
    }
    html += `<a href="#${s.id}" class="${s.id === aktiv ? 'aktiv' : ''}">${esc(s.titel)}</a>`;
  });
  if (gruppe) html += '</div>';
  html += `<button id="abmelden" class="nav-hell">Abmelden</button>`;
  html += `<div class="version">Version ${VERSION} · <a href="changelog.html" target="_blank" rel="noopener">Änderungen</a></div>`;
  nav.innerHTML = html;
  $('#abmelden').onclick = () => TeoNet.abmelden();
  $$('button.gruppe', nav).forEach((b) => b.onclick = () => {
    const offen = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(offen));
    b.nextElementSibling.hidden = !offen;
    let liste = [];
    try { liste = JSON.parse(localStorage.getItem('navZu') || '[]'); } catch (e) { liste = []; }
    liste = liste.filter((x) => x !== b.dataset.gruppe); if (!offen) liste.push(b.dataset.gruppe);
    try { localStorage.setItem('navZu', JSON.stringify(liste)); } catch (e) { /* egal */ }
  });
  $$('a', nav).forEach((a) => a.addEventListener('click', () => nav.classList.remove('offen')));
}

async function route() {
  if (!S.me) return;
  const seite = SEITEN.find((s) => s.id === location.hash.slice(1)) || SEITEN[0];
  zeichneNav(seite.id);
  $('#wer').textContent = kontoName(S.me) + ' · Superadmin';
  try { await seite.render(); } catch (e) { main().innerHTML = `<p class="fehler">${esc(e.message || e)}</p>`; console.error(e); }
}

// ------------------------------------------------------------------ Übersicht
async function seiteStart() {
  await laden();
  const anfragen = S.mitglied.filter((m) => m.status === 'beantragt');
  const gesperrt = S.konten.filter((k) => !k.aktiv);
  main().innerHTML = `<h1>Hallo ${esc(kontoName(S.me))}!</h1>
    <div class="kacheln">
      <div class="kachel"><div class="zahl">${S.konten.length}</div><div class="klein">TeoNet-Konten</div></div>
      <div class="kachel"><div class="zahl">${gesperrt.length}</div><div class="klein">gesperrt</div></div>
      <div class="kachel"><div class="zahl">${anfragen.length}</div><div class="klein">offene Zugangsanfragen</div></div>
      <div class="kachel"><div class="zahl">${S.gruppen.length}</div><div class="klein">Apps</div></div>
    </div>
    <h2>Offene Zugangsanfragen</h2>
    ${anfragen.length ? anfragen.map((m) => `<div class="karte zeile"><div class="wachsen"><b>${esc(kontoName(kontoVon(m.konto_id)))}</b>
        möchte Zugang zu <b>${esc(gruppeVon(m.gruppe_id)?.name || m.gruppe_id)}</b>
        <div class="klein">seit ${datum(m.created_at)}${m.pflichtdaten?.anzeigename ? ` · Name in der App: ${esc(m.pflichtdaten.anzeigename)}` : ''}</div></div>
        <a class="btn" href="#rollen" data-g="${esc(m.gruppe_id)}">Bearbeiten</a></div>`).join('')
      : '<p class="leer">Keine offenen Anfragen.</p>'}
    <h2>Neueste Konten</h2>
    <div class="karte">${S.konten.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)
      .map((k) => `<div class="zeile"><span class="wachsen">${esc(kontoName(k))}</span><span class="klein">${datum(k.created_at)}</span></div>`).join('') || '<p class="leer">–</p>'}</div>`;
  $$('[data-g]').forEach((a) => a.onclick = () => { S.rollenGruppe = a.dataset.g; });
}

// ------------------------------------------------------------------ Benutzer:innen
async function seiteKonten() {
  await laden();
  const such = S.suche.toLowerCase();
  const liste = S.konten.filter((k) => !such || kontoName(k).toLowerCase().includes(such) || (k.email || '').toLowerCase().includes(such));
  main().innerHTML = `<h1>Benutzer:innen</h1>
    <div class="zeile" style="margin-bottom:.75rem;flex-wrap:wrap;gap:.5rem">
      <input id="such" placeholder="Suchen nach Name oder E-Mail" value="${esc(S.suche)}" style="flex:1;min-width:200px">
      <button id="neu">+ Neues Konto</button></div>
    <div id="neuForm"></div>
    <p class="klein">Gesperrte Konten können sich in keiner App mehr anmelden. „Passwort zurücksetzen“ setzt es auf <b>000000</b>; beim nächsten Anmelden muss ein neues gewählt werden.</p>
    <div class="tabelle-scroll"><table><thead><tr><th>Benutzername</th><th>E-Mail</th><th>Apps</th><th>Aktiv</th><th></th></tr></thead><tbody>
    ${liste.map((k) => `<tr data-id="${k.id}" class="${k.aktiv ? '' : 'inaktiv'}">
      <td><b>${esc(k.benutzername || '–')}</b>${k.id === S.me.id ? ' <span class="klein">(du)</span>' : ''}${k.passwort_aendern ? ' <span class="chip vielleicht" title="muss beim nächsten Anmelden ein neues Passwort wählen">PW 000000</span>' : ''}</td>
      <td class="klein">${esc(k.email || '–')}</td>
      <td>${S.mitglied.filter((m) => m.konto_id === k.id).map((m) => `<span class="chip ${m.status === 'beantragt' ? 'vielleicht' : ''}">${esc(gruppeVon(m.gruppe_id)?.name || m.gruppe_id)}${m.status === 'beantragt' ? ' ⏳' : ''}</span>`).join(' ') || '<span class="klein">keine</span>'}</td>
      <td><input type="checkbox" data-aktiv ${k.aktiv ? 'checked' : ''} aria-label="aktiv" ${k.id === S.me.id ? 'disabled' : ''}></td>
      <td style="white-space:nowrap"><button class="zweit klein-btn" data-bearb>Name/E-Mail</button> <button class="zweit klein-btn" data-reset>Passwort zurücksetzen</button></td></tr>`).join('')}
    </tbody></table></div>`;
  const such$ = $('#such');
  such$.oninput = () => { S.suche = such$.value; clearTimeout(such$.t); such$.t = setTimeout(async () => { await seiteKonten(); const f = $('#such'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 300); };
  $('#neu').onclick = () => {
    $('#neuForm').innerHTML = `<div class="karte"><form id="fNeu">
      <h3 style="margin-top:0">Neues TeoNet-Konto</h3>
      <div class="raster"><div><label for="nName">Benutzername</label><input id="nName" maxlength="30"></div>
        <div><label for="nMail">E-Mail-Adresse</label><input id="nMail" type="email"></div></div>
      <p class="klein">Mindestens eins von beiden. Das Konto bekommt das Passwort <b>000000</b> und muss beim ersten Anmelden ein eigenes wählen. Zugriff auf Apps vergibst du danach unter „Zugriffe“.</p>
      <p><button type="submit">Anlegen</button> <button type="button" class="zweit" id="nAbbr">Abbrechen</button></p></form></div>`;
    $('#nAbbr').onclick = () => { $('#neuForm').innerHTML = ''; };
    $('#fNeu').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await sa('sa_anlegen', { benutzername: $('#nName').value.trim(), email: $('#nMail').value.trim() });
        toast('Konto angelegt – Passwort 000000'); seiteKonten();
      } catch (err) { fehler(err); }
    };
  };
  $$('tr[data-id]').forEach((tr) => {
    const id = tr.dataset.id, k = kontoVon(id);
    $('[data-aktiv]', tr).onchange = async (e) => {
      const aktiv = e.target.checked;
      if (!aktiv && !confirm(`Konto „${kontoName(k)}“ sperren? Die Person kann sich in keiner TeoNet-App mehr anmelden.`)) { e.target.checked = true; return; }
      try { await sa('sa_aktiv', { konto_id: id, aktiv }); toast(aktiv ? 'Konto freigegeben' : 'Konto gesperrt'); seiteKonten(); }
      catch (err) { e.target.checked = !aktiv; fehler(err); }
    };
    $('[data-reset]', tr).onclick = async () => {
      if (!confirm(`Passwort von „${kontoName(k)}“ auf 000000 zurücksetzen?`)) return;
      try { await sa('sa_passwort', { konto_id: id }); toast(`Passwort von ${kontoName(k)} ist jetzt 000000`); seiteKonten(); }
      catch (err) { fehler(err); }
    };
    $('[data-bearb]', tr).onclick = () => zeigeModal(`Konto „${kontoName(k)}“ bearbeiten`, `<form id="fBearb">
        <label for="bName">Benutzername</label><input id="bName" maxlength="30" value="${esc(k.benutzername || '')}">
        <label for="bMail">E-Mail-Adresse</label><input id="bMail" type="email" value="${esc(k.email || '')}">
        <p class="klein">Mindestens eins von beiden muss bleiben. Die App prüft, ob Name oder E-Mail schon verwendet werden.</p>
        <p><button type="submit">Speichern</button></p></form>`, (el, zu) => {
      $('#fBearb', el).onsubmit = async (e) => {
        e.preventDefault();
        try { await sa('sa_aendern', { konto_id: id, benutzername: $('#bName', el).value.trim(), email: $('#bMail', el).value.trim() }); zu(); toast('Gespeichert'); seiteKonten(); }
        catch (err) { fehler(err); }
      };
    });
  });
}

// ------------------------------------------------------------------ Zugriffe (Matrix)
async function seiteZugriffe() {
  await laden();
  main().innerHTML = `<h1>Zugriffe</h1>
    <p class="klein">Häkchen = Zugang zur App. Neuer Zugang bekommt die Standardrolle der App (unter „Apps“ einstellbar); einzelne Rollen vergibst du unter „Rollen je App“.
      ⏳ = Zugang beantragt: Häkchen setzen gibt frei. Häkchen entfernen nimmt den Zugang weg (in der Karate-App bleibt das Profil fürs Archiv erhalten, ist aber inaktiv).</p>
    <div class="tabelle-scroll"><table><thead><tr><th>Benutzer:in</th>${S.gruppen.map((g) => `<th style="text-align:center">${esc(g.name)}</th>`).join('')}</tr></thead><tbody>
    ${S.konten.map((k) => `<tr class="${k.aktiv ? '' : 'inaktiv'}"><td>${esc(kontoName(k))}</td>
      ${S.gruppen.map((g) => { const m = mitglied(k.id, g.id); return `<td style="text-align:center">
        <input type="checkbox" data-k="${k.id}" data-g="${esc(g.id)}" ${m && m.status === 'aktiv' ? 'checked' : ''} aria-label="${esc(g.name)}">${m && m.status === 'beantragt' ? ' ⏳' : ''}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div>`;
  $$('input[data-k]').forEach((cb) => cb.onchange = async () => {
    const kid = cb.dataset.k, gid = cb.dataset.g, g = gruppeVon(gid), m = mitglied(kid, gid), name = kontoName(kontoVon(kid));
    const std = gid === 'superadmin' ? ['superadmin'] : g.standardrollen;
    try {
      if (cb.checked) {
        if (m) await q(sb.from('mitgliedschaften').update({ status: 'aktiv', rollen: m.rollen?.length ? m.rollen : std }).eq('konto_id', kid).eq('gruppe_id', gid));
        else await q(sb.from('mitgliedschaften').insert({ konto_id: kid, gruppe_id: gid, rollen: std, status: 'aktiv' }));
        toast(`${name} hat jetzt Zugang zu ${g.name}${std.length ? ' (' + std.map((r) => rollenName(g, r)).join(', ') + ')' : ' – noch ohne Rolle'}`, 4000);
      } else {
        if (!confirm(`${name} den Zugang zu „${g.name}“ wegnehmen?`)) { cb.checked = true; return; }
        await q(sb.from('mitgliedschaften').delete().eq('konto_id', kid).eq('gruppe_id', gid));
        toast(`Zugang zu ${g.name} entfernt`);
      }
      await seiteZugriffe();
    } catch (err) { cb.checked = !cb.checked; fehler(err); }
  });
}

// ------------------------------------------------------------------ Rollen je App
async function seiteRollen() {
  await laden();
  if (!S.rollenGruppe || !gruppeVon(S.rollenGruppe)) S.rollenGruppe = (S.gruppen.find((g) => g.id !== 'superadmin') || S.gruppen[0])?.id;
  const g = gruppeVon(S.rollenGruppe);
  const mits = S.mitglied.filter((m) => m.gruppe_id === g.id)
    .sort((a, b) => (b.status === 'beantragt') - (a.status === 'beantragt') || kontoName(kontoVon(a.konto_id)).localeCompare(kontoName(kontoVon(b.konto_id)), 'de'));
  main().innerHTML = `<h1>Rollen je App</h1>
    <label for="gWahl">App</label>
    <select id="gWahl">${S.gruppen.map((x) => `<option value="${esc(x.id)}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <p class="klein">Häkchen speichert sofort. Bei einer Anfrage gibt die erste Rolle den Zugang frei.${g.id === 'superadmin' ? ' Es muss immer mindestens ein Superadmin bleiben.' : ''}</p>
    ${mits.length ? `<div class="tabelle-scroll"><table><thead><tr><th>Benutzer:in</th>${(g.rollen || []).map((r) => `<th>${esc(r.name)}</th>`).join('')}<th></th></tr></thead><tbody>
      ${mits.map((m) => `<tr data-k="${m.konto_id}"><td>${esc(kontoName(kontoVon(m.konto_id)))}${m.status === 'beantragt' ? ' <span class="chip vielleicht">Anfrage</span>' : ''}
        ${m.pflichtdaten?.anzeigename ? `<div class="klein">in der App: ${esc(m.pflichtdaten.anzeigename)}</div>` : ''}</td>
        ${(g.rollen || []).map((r) => `<td><input type="checkbox" data-r="${esc(r.id)}" ${m.rollen.includes(r.id) ? 'checked' : ''} aria-label="${esc(r.name)}"></td>`).join('')}
        <td>${m.status === 'beantragt' ? '<button class="zweit klein-btn" data-ab>Ablehnen</button>' : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="leer">Noch niemand hat Zugang zu dieser App. Zugang vergibst du unter „Zugriffe“.</p>'}`;
  $('#gWahl').onchange = (e) => { S.rollenGruppe = e.target.value; seiteRollen(); };
  $$('tr[data-k]').forEach((tr) => {
    const kid = tr.dataset.k;
    $$('[data-r]', tr).forEach((cb) => cb.onchange = async () => {
      const rollen = $$('[data-r]', tr).filter((x) => x.checked).map((x) => x.dataset.r);
      const m = mitglied(kid, g.id);
      try {
        await q(sb.from('mitgliedschaften').update({ rollen, status: rollen.length ? 'aktiv' : m.status }).eq('konto_id', kid).eq('gruppe_id', g.id));
        toast('Rollen gespeichert'); if (m.status === 'beantragt' && rollen.length) seiteRollen(); else m.rollen = rollen;
      } catch (err) { cb.checked = !cb.checked; fehler(err); }
    });
    const ab = $('[data-ab]', tr);
    if (ab) ab.onclick = async () => {
      if (!confirm(`Anfrage von ${kontoName(kontoVon(kid))} für „${g.name}“ ablehnen?`)) return;
      try { await q(sb.from('mitgliedschaften').delete().eq('konto_id', kid).eq('gruppe_id', g.id)); toast('Anfrage abgelehnt'); seiteRollen(); }
      catch (err) { fehler(err); }
    };
  });
}

// ------------------------------------------------------------------ Apps
async function seiteApps() {
  await laden();
  main().innerHTML = `<h1>Apps</h1>
    <p class="klein">Jede App ist eine „Gruppe“ in TeoNet. Die Adresse erscheint bei allen unter „Meine Gruppen“ als Link.
      Die Standardrolle bekommen neue Konten bei der Registrierung und neue Zugänge unter „Zugriffe“.</p>
    ${S.gruppen.map((g) => `<div class="karte"><form data-g="${esc(g.id)}">
      <h3 style="margin-top:0">${esc(g.name)} <span class="klein">(${esc(g.id)})</span></h3>
      <div class="raster">
        <div><label>Name</label><input name="name" value="${esc(g.name)}" required></div>
        <div><label>Adresse (URL)</label><input name="url" type="url" value="${esc(g.url || '')}" placeholder="https://…"></div>
      </div>
      ${g.id === 'superadmin' ? '<p class="klein">Für die Superadmin-App gibt es keine Registrierung und keine Standardrolle.</p>' : `
      <label>Standardrolle(n)</label>
      <div>${(g.rollen || []).map((r) => `<label class="check"><input type="checkbox" name="std" value="${esc(r.id)}" ${g.standardrollen.includes(r.id) ? 'checked' : ''}>${esc(r.name)}</label>`).join('')}</div>
      <label class="check" style="margin-top:.5rem"><input type="checkbox" name="offen" ${g.registrierung_offen ? 'checked' : ''}>Neuregistrierung möglich</label>`}
      <p><button type="submit">Speichern</button></p></form></div>`).join('')}`;
  $$('form[data-g]').forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault();
    const gid = f.dataset.g;
    const feld = (n) => f.elements.namedItem(n);
    const daten = { name: feld('name').value.trim(), url: feld('url').value.trim() || null };
    if (gid !== 'superadmin') {
      daten.standardrollen = $$('input[name=std]', f).filter((x) => x.checked).map((x) => x.value);
      daten.registrierung_offen = feld('offen').checked;
    }
    try { await q(sb.from('gruppen').update(daten).eq('id', gid)); toast('Gespeichert'); }
    catch (err) { fehler(err); }
  });
}

// ------------------------------------------------------------------ Start
TeoNet.init({ sb, gruppe: 'superadmin', appName: CFG.APP_NAME, logo: '🛡️', main, registrierung: false, nachAnmeldung: () => start() });

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { S.me = null; return TeoNet.anmeldeSeite(); }
  let st;
  try { st = await TeoNet.status(); }
  catch (e) { main().innerHTML = `<p class="fehler">${esc(e.message || e)}</p>`; return; }
  if (!st.konto || !st.konto.aktiv) { await sb.auth.signOut(); S.me = null; return TeoNet.anmeldeSeite('login', 'Dein TeoNet-Konto ist gesperrt.'); }
  if (st.konto.passwort_aendern) { S.me = null; return TeoNet.passwortSeite(st.konto); }
  if (!st.mitglied || st.mitglied.status !== 'aktiv' || !st.mitglied.rollen.includes('superadmin')) {
    S.me = null;
    $('#kopf').hidden = true; $('#nav').hidden = true;
    main().innerHTML = `<div class="anmelde karte"><h1>🛡️ Kein Zugriff</h1>
      <p>Das Konto <b>${esc(kontoName(st.konto))}</b> ist kein Superadmin. Neuregistrierungen sind hier nicht möglich.</p>
      <p><button id="aus">Abmelden</button></p></div>`;
    $('#aus').onclick = () => TeoNet.abmelden();
    return;
  }
  S.me = st.konto;
  $('#kopf').hidden = false; $('#nav').hidden = false;
  if (!location.hash) location.hash = '#start';
  await route();
  try { await TeoNet.nachrichten(zeigeModal); } catch (e) { console.error(e); }
}

$('#menuBtn').onclick = () => $('#nav').classList.toggle('offen');
window.addEventListener('hashchange', route);
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.me) { S.me = null; TeoNet.anmeldeSeite(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
