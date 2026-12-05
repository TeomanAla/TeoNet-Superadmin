/* TeoNet Superadmin – Verwaltung aller TeoNet-Konten und Apps */
'use strict';

// Versionsnummer 0.X.Y – neue Funktion: X + 1 (Y auf 0); Fehlerkorrektur oder Anpassung: Y + 1
const VERSION = '0.3.0';

const CFG = window.TEONET_CONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

// ------------------------------------------------------------------ Hilfen
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Strich-Symbole (lucide, 24er-Raster) statt Emojis, wie in der Karate-App; .ico in styles.css verfeinert Größe und Farbe
const ICONS = {
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  sanduhr: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
};
const ico = (n) => `<svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-.2em" aria-hidden="true">${ICONS[n] || ''}</svg>`;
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
      <div class="modal-kopf"><h2>${esc(titel)}</h2><button class="icon-btn" data-zu aria-label="Schließen">${ico('x')}</button></div>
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

// eingeklappte Menügruppen (im Browser gemerkt)
function navZu() { try { return JSON.parse(localStorage.getItem('navZu') || '[]'); } catch { return []; } }
function zeichneNav(aktiv) {
  const nav = $('#nav');
  const zu = navZu();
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
    const liste = navZu().filter((x) => x !== b.dataset.gruppe);
    if (!offen) liste.push(b.dataset.gruppe);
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
  main().innerHTML = `<h1>Übersicht</h1>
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
      <td>${S.mitglied.filter((m) => m.konto_id === k.id).map((m) => `<span class="chip ${m.status === 'beantragt' ? 'vielleicht' : ''}">${esc(gruppeVon(m.gruppe_id)?.name || m.gruppe_id)}${m.status === 'beantragt' ? ' ' + ico('sanduhr') : ''}</span>`).join(' ') || '<span class="klein">keine</span>'}</td>
      <td><input type="checkbox" data-aktiv ${k.aktiv ? 'checked' : ''} aria-label="aktiv" ${k.id === S.me.id ? 'disabled' : ''}></td>
      <td style="white-space:nowrap"><button class="zweit klein-btn" data-apps>Apps</button> <button class="zweit klein-btn" data-bearb>Name/E-Mail</button> <button class="zweit klein-btn" data-reset>Passwort zurücksetzen</button></td></tr>`).join('')}
    </tbody></table></div>`;
  const such$ = $('#such');
  such$.oninput = () => { S.suche = such$.value; clearTimeout(such$.t); such$.t = setTimeout(async () => { await seiteKonten(); const f = $('#such'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 300); };
  $('#neu').onclick = () => {
    $('#neuForm').innerHTML = `<div class="karte"><form id="fNeu">
      <h3 style="margin-top:0">Neues TeoNet-Konto</h3>
      <div class="raster"><div><label for="nName">Benutzername</label><input id="nName" maxlength="30"></div>
        <div><label for="nMail">E-Mail-Adresse</label><input id="nMail" type="email"></div></div>
      <p class="klein">Mindestens eins von beiden. Das Konto bekommt das Passwort <b>000000</b> und muss beim ersten Anmelden ein eigenes wählen.</p>
      <label>Gleich freischalten für</label><div>${appHaken(null)}</div>
      <p class="klein">Die Person bekommt in jeder angehakten App die Standardrolle. Die Angaben für die App (z. B. Name in der Einteilung) ergänzt sie später im Profil.</p>
      <p><button type="submit">Anlegen</button> <button type="button" class="zweit" id="nAbbr">Abbrechen</button></p></form></div>`;
    $('#nAbbr').onclick = () => { $('#neuForm').innerHTML = ''; };
    $('#fNeu').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const erg = await sa('sa_anlegen', { benutzername: $('#nName').value.trim(), email: $('#nMail').value.trim() });
        const apps = $$('#fNeu input[name=app]').filter((x) => x.checked).map((x) => x.value);
        const fehlt = [];
        for (const gid of apps) { try { await zugangSetzen(erg.konto_id, gid, true); } catch (err) { console.error(err); fehlt.push(gruppeVon(gid)?.name || gid); } }
        toast(`Konto angelegt – Passwort 000000${apps.length - fehlt.length ? ` · freigeschaltet für ${apps.length - fehlt.length} App(s)` : ''}${fehlt.length ? ` · nicht freigeschaltet: ${fehlt.join(', ')}` : ''}`, fehlt.length ? 7000 : 4000);
        seiteKonten();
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
    $('[data-apps]', tr).onclick = () => zeigeModal(`Apps für „${kontoName(k)}“`, `<form id="fApps">
        <div>${appHaken(id)}</div>
        <p class="klein">Häkchen = Zugang zur App (neu mit der Standardrolle). ${ico('sanduhr')} = Zugang beantragt: Häkchen setzen gibt frei. Häkchen entfernen nimmt den Zugang weg. Einzelne Rollen vergibst du unter „Rollen je App“.</p>
        <p><button type="submit">Speichern</button></p></form>`, (el, zu) => {
      $('#fApps', el).onsubmit = async (e) => {
        e.preventDefault();
        const an = $$('input[name=app]', el).filter((x) => x.checked).map((x) => x.value);
        const neu = an.filter((gid) => mitglied(id, gid)?.status !== 'aktiv');
        const weg = S.mitglied.filter((m) => m.konto_id === id && m.status === 'aktiv' && !an.includes(m.gruppe_id)).map((m) => m.gruppe_id);
        if (weg.length && !confirm(`${kontoName(k)} den Zugang zu ${weg.map((g) => '„' + (gruppeVon(g)?.name || g) + '“').join(', ')} wegnehmen?`)) return;
        try {
          for (const gid of neu) await zugangSetzen(id, gid, true);
          for (const gid of weg) await zugangSetzen(id, gid, false);
          zu(); toast(neu.length || weg.length ? 'Zugänge gespeichert' : 'Keine Änderung'); seiteKonten();
        } catch (err) { fehler(err); seiteKonten(); }
      };
    });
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

// Zugang eines Kontos zu einer App vergeben (Standardrolle) oder entfernen; gibt einen Text für die Meldung zurück
async function zugangSetzen(kid, gid, an) {
  const g = gruppeVon(gid), m = mitglied(kid, gid);
  const std = gid === 'superadmin' ? ['superadmin'] : (g.standardrollen || []);
  if (an) {
    if (m) await q(sb.from('mitgliedschaften').update({ status: 'aktiv', rollen: m.rollen?.length ? m.rollen : std }).eq('konto_id', kid).eq('gruppe_id', gid));
    else await q(sb.from('mitgliedschaften').insert({ konto_id: kid, gruppe_id: gid, rollen: std, status: 'aktiv' }));
    return `${g.name}${std.length ? ' (' + std.map((r) => rollenName(g, r)).join(', ') + ')' : ' – noch ohne Rolle'}`;
  }
  await q(sb.from('mitgliedschaften').delete().eq('konto_id', kid).eq('gruppe_id', gid));
  return g.name;
}
// Häkchen je App (für „Neues Konto“ und „Apps“ eines Kontos)
const appHaken = (kid) => S.gruppen.map((g) => { const m = kid ? mitglied(kid, g.id) : null; return `<label class="check"><input type="checkbox" name="app" value="${esc(g.id)}"
  ${m && m.status === 'aktiv' ? 'checked' : ''}>${esc(g.name)}${m && m.status === 'beantragt' ? ' ' + ico('sanduhr') : ''}</label>`; }).join('');

// ------------------------------------------------------------------ Zugriffe (Matrix)
async function seiteZugriffe() {
  await laden();
  main().innerHTML = `<h1>Zugriffe</h1>
    <p class="klein">Häkchen = Zugang zur App. Neuer Zugang bekommt die Standardrolle der App (unter „Apps“ einstellbar); einzelne Rollen vergibst du unter „Rollen je App“.
      ${ico('sanduhr')} = Zugang beantragt: Häkchen setzen gibt frei. Häkchen entfernen nimmt den Zugang weg (in der Karate-App bleibt das Profil fürs Archiv erhalten, ist aber inaktiv).</p>
    <div class="tabelle-scroll"><table><thead><tr><th>Benutzer:in</th>${S.gruppen.map((g) => `<th style="text-align:center">${esc(g.name)}</th>`).join('')}</tr></thead><tbody>
    ${S.konten.map((k) => `<tr class="${k.aktiv ? '' : 'inaktiv'}"><td>${esc(kontoName(k))}</td>
      ${S.gruppen.map((g) => { const m = mitglied(k.id, g.id); return `<td style="text-align:center">
        <input type="checkbox" data-k="${k.id}" data-g="${esc(g.id)}" ${m && m.status === 'aktiv' ? 'checked' : ''} aria-label="${esc(g.name)}">${m && m.status === 'beantragt' ? ' ' + ico('sanduhr') : ''}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div>`;
  $$('input[data-k]').forEach((cb) => cb.onchange = async () => {
    const kid = cb.dataset.k, gid = cb.dataset.g, g = gruppeVon(gid), name = kontoName(kontoVon(kid));
    try {
      if (cb.checked) {
        toast(`${name} hat jetzt Zugang zu ${await zugangSetzen(kid, gid, true)}`, 4000);
      } else {
        if (!confirm(`${name} den Zugang zu „${g.name}“ wegnehmen?`)) { cb.checked = true; return; }
        await zugangSetzen(kid, gid, false);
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
const ID_MUSTER = /^[a-z][a-z0-9_-]{1,29}$/;
const rolleZeile = (r = { id: '', name: '' }) => `<div class="rolle-zeile">
  <input data-rid value="${esc(r.id)}" placeholder="kennung, z. B. leser" pattern="[a-z][a-z0-9_-]{1,29}" aria-label="Kennung der Rolle" ${r.id ? 'readonly' : ''}>
  <input data-rname value="${esc(r.name)}" placeholder="Anzeigename, z. B. Leser:in" aria-label="Name der Rolle">
  <button type="button" class="zweit klein-btn" data-rweg aria-label="Rolle entfernen">${ico('x')}</button></div>`;

function appFormular(g, neu) {
  const istSa = g.id === 'superadmin';
  return `<div class="karte"><form data-g="${esc(g.id || '')}" ${neu ? 'data-neu="1"' : ''}>
    <h3 style="margin-top:0">${neu ? 'Neue App' : `${esc(g.name)} <span class="klein">(${esc(g.id)})</span>`}</h3>
    ${neu ? `<label>Kennung *</label><input name="id" required pattern="[a-z][a-z0-9_-]{1,29}" placeholder="z. B. kochbuch">
      <p class="klein" style="margin-top:.2rem">Kleinbuchstaben, Ziffern, - und _. Muss genau der Kennung entsprechen, die die App selbst verwendet. Später nicht mehr änderbar.</p>` : ''}
    <div class="raster">
      <div><label>Name *</label><input name="name" value="${esc(g.name || '')}" required></div>
      <div><label>Adresse (URL)</label><input name="url" type="url" value="${esc(g.url || '')}" placeholder="https://…"></div>
      <div><label>E-Mail-Absender</label><input name="absender_email" type="email" value="${esc(g.absender_email || '')}" placeholder="z. B. app@teonet.at"></div>
      <div><label>Absender-Name</label><input name="absender_name" value="${esc(g.absender_name || '')}" placeholder="${esc(g.name || 'Name der App')}"></div>
      <div><label>Reihenfolge</label><input name="sortierung" type="number" value="${g.sortierung ?? 50}"></div>
    </div>
    <p class="klein">Der Absender muss in Brevo bestätigt sein (bzw. zur dort bestätigten Domain gehören). Leer = Standard-Absender aus den Supabase-Secrets.
      ${istSa ? 'Der Absender der Superadmin-App gilt für die E-Mails an Superadmins.' : 'Die Adresse wird auch für die Links in den E-Mails verwendet.'}</p>
    ${istSa ? '<p class="klein">Für die Superadmin-App gibt es keine Registrierung und keine Standardrolle.</p>' : `
    <label>Rollen</label>
    <div data-rollen>${(g.rollen || []).map((r) => rolleZeile(r)).join('')}</div>
    <p><button type="button" class="zweit klein-btn" data-rplus>+ Rolle</button></p>
    <div class="raster">
      <div><label>Standardrolle(n) für neue Konten</label><div data-std>${(g.rollen || []).map((r) => `<label class="check"><input type="checkbox" name="std" value="${esc(r.id)}" ${(g.standardrollen || []).includes(r.id) ? 'checked' : ''}>${esc(r.name)}</label>`).join('')}</div></div>
      <div><label>Bekommt Zugangsanfragen</label><select name="admin_rolle">${(g.rollen || []).map((r) => `<option value="${esc(r.id)}" ${(g.admin_rolle || 'admin') === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>
    </div>
    <label class="check" style="margin-top:.5rem"><input type="checkbox" name="offen" ${g.registrierung_offen !== false ? 'checked' : ''}>Neuregistrierung möglich</label>
    <div><label class="check"><input type="checkbox" name="gen_neu" ${g.genehmigung_neu ? 'checked' : ''}>Neue TeoNet-Konten müssen freigeschaltet werden</label></div>
    <div><label class="check"><input type="checkbox" name="gen_best" ${g.genehmigung_bestehend !== false ? 'checked' : ''}>Bestehende TeoNet-Konten müssen freigeschaltet werden</label></div>
    <p class="klein">Freischalten = die Person erscheint als Anfrage ohne Rolle, bis jemand eine Rolle vergibt. Sonst gibt es sofort die Standardrolle. Die Admins der App können das auch in der App selbst einstellen.</p>`}
    <p><button type="submit">${neu ? 'App anlegen' : 'Speichern'}</button>
      ${!neu && !istSa ? '<button type="button" class="zweit" data-loe>App löschen</button>' : ''}</p></form></div>`;
}

async function seiteApps() {
  await laden();
  main().innerHTML = `<h1>Apps</h1>
    <p class="klein">Jede App ist eine „Gruppe“ in TeoNet. Hier legst du Apps an und stellst Name, Adresse, E-Mail-Absender, Rollen und Registrierung ein.
      Eine neue App braucht zusätzlich ihr eigenes Programm (z. B. auf GitHub Pages) und ihre Datenbank-Tabellen – hier entsteht nur der TeoNet-Teil (Konten, Zugänge, Rollen).</p>
    <details class="karte"><summary><b>+ Neue App anlegen</b></summary>${appFormular({ rollen: [{ id: 'admin', name: 'Admin' }], standardrollen: [], admin_rolle: 'admin' }, true)}</details>
    ${S.gruppen.map((g) => appFormular(g, false)).join('')}`;
  $$('form[data-g]').forEach((f) => {
    const neu = !!f.dataset.neu;
    const feld = (n) => f.elements.namedItem(n);
    const rollenLesen = () => $$('.rolle-zeile', f).map((z) => ({ id: $('[data-rid]', z).value.trim().toLowerCase(), name: $('[data-rname]', z).value.trim() }));
    // Standardrollen / Anfragen-Rolle an die Rollenliste anpassen
    const auffrischen = () => {
      const std = $('[data-std]', f), ad = feld('admin_rolle');
      if (!std) return;
      const gew = $$('input[name=std]', f).filter((x) => x.checked).map((x) => x.value), adw = ad.value;
      const rollen = rollenLesen().filter((r) => r.id);
      std.innerHTML = rollen.map((r) => `<label class="check"><input type="checkbox" name="std" value="${esc(r.id)}" ${gew.includes(r.id) ? 'checked' : ''}>${esc(r.name || r.id)}</label>`).join('');
      ad.innerHTML = rollen.map((r) => `<option value="${esc(r.id)}" ${adw === r.id ? 'selected' : ''}>${esc(r.name || r.id)}</option>`).join('');
    };
    const verdrahten = () => {
      $$('[data-rweg]', f).forEach((b) => b.onclick = () => { b.closest('.rolle-zeile').remove(); auffrischen(); });
      $$('[data-rid], [data-rname]', f).forEach((i) => i.onchange = auffrischen);
    };
    verdrahten();
    const plus = $('[data-rplus]', f);
    if (plus) plus.onclick = () => { $('[data-rollen]', f).insertAdjacentHTML('beforeend', rolleZeile()); verdrahten(); $$('[data-rid]', f).at(-1).focus(); };
    const loe = $('[data-loe]', f);
    if (loe) loe.onclick = async () => {
      const g = gruppeVon(f.dataset.g);
      const n = S.mitglied.filter((m) => m.gruppe_id === g.id).length;
      if (!confirm(`„${g.name}“ aus TeoNet löschen?\n${n} Zugänge zu dieser App werden entfernt. Die TeoNet-Konten bleiben, ebenso die Daten in der App selbst.`)) return;
      if (prompt(`Zur Sicherheit bitte die Kennung „${g.id}“ eintippen:`) !== g.id) return toast('Nicht gelöscht.');
      try { await q(sb.from('gruppen').delete().eq('id', g.id)); toast('App gelöscht'); seiteApps(); } catch (err) { fehler(err); }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const gid = neu ? feld('id').value.trim().toLowerCase() : f.dataset.g;
      if (neu && !ID_MUSTER.test(gid)) return toast('Die Kennung darf nur Kleinbuchstaben, Ziffern, - und _ enthalten (2–30 Zeichen, Anfang mit Buchstabe).');
      if (neu && gruppeVon(gid)) return toast('Diese Kennung gibt es schon.');
      const daten = { name: feld('name').value.trim(), url: feld('url').value.trim() || null,
        absender_email: feld('absender_email').value.trim() || null, absender_name: feld('absender_name').value.trim() || null,
        sortierung: Number(feld('sortierung').value) || 0 };
      if (gid !== 'superadmin') {
        const rollen = rollenLesen().filter((r) => r.id || r.name);
        if (!rollen.length) return toast('Bitte mindestens eine Rolle anlegen.');
        for (const r of rollen) {
          if (!ID_MUSTER.test(r.id)) return toast(`Rollen-Kennung „${r.id}“ ist ungültig (Kleinbuchstaben, Ziffern, - und _).`);
          if (!r.name) r.name = r.id;
        }
        if (new Set(rollen.map((r) => r.id)).size !== rollen.length) return toast('Jede Rollen-Kennung darf nur einmal vorkommen.');
        const ids = rollen.map((r) => r.id);
        if (!neu) {
          const weg = (gruppeVon(gid).rollen || []).map((r) => r.id).filter((r) => !ids.includes(r));
          const betroffen = S.mitglied.filter((m) => m.gruppe_id === gid && m.rollen.some((r) => weg.includes(r)));
          if (betroffen.length) {
            if (!confirm(`Die Rolle(n) ${weg.join(', ')} haben ${betroffen.length} Person(en). Sie verlieren diese Rolle. Fortfahren?`)) return;
            for (const m of betroffen) {
              await q(sb.from('mitgliedschaften').update({ rollen: m.rollen.filter((r) => !weg.includes(r)) }).eq('konto_id', m.konto_id).eq('gruppe_id', gid));
            }
          }
        }
        Object.assign(daten, { rollen, standardrollen: $$('input[name=std]', f).filter((x) => x.checked).map((x) => x.value).filter((r) => ids.includes(r)),
          admin_rolle: ids.includes(feld('admin_rolle').value) ? feld('admin_rolle').value : ids[0], registrierung_offen: feld('offen').checked,
          genehmigung_neu: feld('gen_neu').checked, genehmigung_bestehend: feld('gen_best').checked });
      }
      try {
        if (neu) { await q(sb.from('gruppen').insert({ id: gid, ...daten })); toast('App angelegt'); }
        else { await q(sb.from('gruppen').update(daten).eq('id', gid)); toast('Gespeichert'); }
        seiteApps();
      } catch (err) { fehler(err); }
    };
  });
}

// ------------------------------------------------------------------ Start
TeoNet.init({ sb, gruppe: 'superadmin', appName: CFG.APP_NAME, logo: '🛡️', logoBild: 'icons/icon.svg', main, registrierung: false, nachAnmeldung: () => start() });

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
    main().innerHTML = `<div class="anmelde karte"><h1>${TeoNet.logoHtml()} Kein Zugriff</h1>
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
