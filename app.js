(function () {
  'use strict';

  var META = window.RLRT_META || {};
  var PLAYERS = window.RLRT_PLAYERS || [];
  var EVENTS = window.RLRT_EVENTS || [];
  var app = document.getElementById('app');

  // Colonnes (voir construire-site.ps1).
  var P = { rank: 0, id: 1, tag: 2, region: 3, team: 4, user: 5, note: 6, res: 7, prev: 8 };
  var E = { idx: 0, tname: 1, ename: 2, slug: 3, start: 4, entrants: 5, tier: 6, region: 7, season: 8, sets: 9, top: 10, isNew: 11 };
  var REGIONS = { EU: 'Europe', NA: 'Amérique du Nord', SAM: 'Amérique du Sud', MENA: 'MENA', OCE: 'Océanie', APAC: 'Asie-Pacifique', SSA: 'Afrique subsaharienne' };

  var byId = {};
  PLAYERS.forEach(function (r) { byId[r[P.id]] = r; });

  // ---------- utilitaires ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var nf = new Intl.NumberFormat('fr-FR');
  function num(n) { return nf.format(n || 0); }
  function date(ts) { return ts ? new Date(ts * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '–'; }
  // Place affichée comme sur start.gg : une place partagée garde le premier rang (5e-8e -> « 5e »).
  function topLabel(p) {
    return p === 1 ? '1er' : p + 'e';
  }
  function evName(ev) {
    // « RLCS 2026 - Europe Open 4 » -> « 2026 · Europe Open 4 »
    // « Club Championship - Europe Club Kick-Off Open » -> « 2027 · Europe Kick-Off Open »
    var n = String(ev[E.tname] || '');
    if (/^\s*Club Championship\s*[-–:]/i.test(n)) return esc((ev[E.season] ? ev[E.season] + ' · ' : '') + n.replace(/^\s*Club Championship\s*[-–:]\s*/i, '').replace(/\bClub\s+/i, ''));
    return esc(n.replace(/^\s*RLCS\s*(20\d\d)\s*[-–:]?\s*/i, '$1 · '));
  }
  function evLink(ev) {
    return '<a href="https://www.start.gg/' + esc(ev[E.slug]) + '" target="_blank" rel="noopener" title="Voir sur start.gg">' + evName(ev) + '</a>';
  }
  function playerLink(id, tag) { return byId[id] ? '<a href="#/joueur/' + id + '">' + esc(tag) + '</a>' : esc(tag); }
  // Évolution depuis la dernière mise à jour d'un autre jour.
  function move(r) {
    var prev = r[P.prev];
    if (prev == null || prev < 0) return '';
    if (prev === 0) return '<span class="mv new" title="Nouveau dans le classement">NEW</span>';
    var d = prev - r[P.rank];
    if (d > 0) return '<span class="mv up" title="Rang précédent : ' + prev + '">▲' + d + '</span>';
    if (d < 0) return '<span class="mv down" title="Rang précédent : ' + prev + '">▼' + (-d) + '</span>';
    return '';
  }
  function newsLine() {
    if (!META.prevDate) return '';
    var d = new Date(META.prevDate + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    if (!META.newEvents && !META.newcomers) return '<p class="callout">Rien de nouveau depuis le ' + d + '.</p>';
    return '<p class="callout">Depuis le ' + d + ' : ' +
      (META.newEvents ? '<a href="#/events/nouveaux">' + META.newEvents + ' nouvel' + (META.newEvents > 1 ? 's events' : ' event') + '</a>' : 'aucun nouvel event') +
      ', ' + num(META.newcomers) + ' nouveau' + (META.newcomers > 1 ? 'x' : '') + ' joueur' + (META.newcomers > 1 ? 's' : '') + ' dans le classement.</p>';
  }
  function isTied(r) { return !!r[P.note] && (r[P.note] === 'ex' || r[P.note].indexOf('Ex aequo') === 0); }
  function setNav(name) {
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === name); });
  }
  function opt(v, label, cur) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + label + '</option>'; }
  function pager(cur, pages, key) {
    if (pages <= 1) return '';
    return '<div class="pager"><button data-pg="' + key + '" data-d="-1"' + (cur === 0 ? ' disabled' : '') + '>Précédent</button>' +
      (cur + 1) + ' / ' + pages +
      '<button data-pg="' + key + '" data-d="1"' + (cur >= pages - 1 ? ' disabled' : '') + '>Suivant</button></div>';
  }
  function bindPager(key, rerender) {
    app.querySelectorAll('[data-pg="' + key + '"]').forEach(function (b) {
      b.addEventListener('click', function () { state[key] += +b.getAttribute('data-d'); rerender(); window.scrollTo(0, 0); });
    });
  }
  function keepFocus(id) { var el = document.getElementById(id); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }

  var state = { q: '', region: '', page: 0, eq: '', season: '', epage: 0 };

  // ---------- classement ----------
  function renderRanking() {
    setNav('ranking');
    var q = state.q.trim().toLowerCase();
    var list = PLAYERS.filter(function (r) {
      if (state.region && r[P.region] !== state.region) return false;
      if (q && (r[P.tag] || '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var per = 100, pages = Math.max(1, Math.ceil(list.length / per));
    if (state.page >= pages) state.page = pages - 1;

    var html = '<h1>Classement RLCS 3v3 Europe</h1>' +
      '<p class="callout">Ce classement ne mesure pas le niveau des joueurs : il est calculé uniquement sur leurs <b>résultats aux RLCS Opens</b> ' +
      '(et aux LCQ, Majors et Worlds quand ils sont sur start.gg).</p>' +
      '<p class="sub">Les ' + num(META.maxRank) + ' meilleurs joueurs européens selon leurs places en RLCS depuis ' +
      new Date((META.first || 0) * 1000).getFullYear() + '. <a href="#/regles">Les règles</a></p>' + newsLine() +
      '<div class="filters">' +
      '<input type="search" id="f-q" placeholder="Chercher un joueur" value="' + esc(state.q) + '">' +
      '<span class="count">' + num(list.length) + ' joueurs</span></div>' +
      '<div class="scroll"><table><thead><tr><th class="num">#</th><th></th><th>Joueur</th><th>Meilleur top</th><th class="num">Events</th></tr></thead><tbody>';

    list.slice(state.page * per, state.page * per + per).forEach(function (r) {
      var res = r[P.res], best = res[0], ev = EVENTS[best[0]];
      var same = 0;
      for (var i = 0; i < res.length && res[i][1] === best[1] && EVENTS[res[i][0]][E.tier] === ev[E.tier]; i++) same++;
      html += '<tr>' +
        '<td class="num rank">' + r[P.rank] + (isTied(r) ? '<span class="eq" title="Ex aequo">=</span>' : '') + '</td>' +
        '<td>' + move(r) + '</td>' +
        '<td><a href="#/joueur/' + r[P.id] + '">' + esc(r[P.tag]) + '</a></td>' +
        '<td class="best"><b>' + topLabel(best[1], best[2]) + (same > 1 ? ' ×' + same : '') + '</b> <span class="muted">' + (same > 1 ? 'dont ' : '') + evName(ev) + '</span></td>' +
        '<td class="num">' + res.length + '</td></tr>';
    });
    if (!list.length) html += '<tr><td colspan="5" class="muted">Aucun joueur trouvé.</td></tr>';
    html += '</tbody></table></div>' + pager(state.page, pages, 'page');
    app.innerHTML = html;

    var fq = document.getElementById('f-q');
    fq.addEventListener('input', function () { state.q = fq.value; state.page = 0; renderRanking(); keepFocus('f-q'); });
    bindPager('page', renderRanking);
  }

  // ---------- fiche joueur ----------
  function renderPlayer(id) {
    setNav('ranking');
    var r = byId[id];
    if (!r) { app.innerHTML = '<p>Ce joueur n\'est pas dans le top ' + num(META.maxRank) + '. <a href="#/">Retour au classement</a></p>'; return; }
    var res = r[P.res];
    var titles = res.filter(function (x) { return x[1] === 1; }).length;
    var top8 = res.filter(function (x) { return x[1] <= 8; }).length;
    var profile = r[P.user] ? '<a href="https://www.start.gg/' + esc(r[P.user]) + '" target="_blank" rel="noopener">Profil start.gg</a>' : '';

    var html = '<p><a href="#/" class="muted">← Classement</a></p>' +
      '<div class="hero"><span class="big">#' + r[P.rank] + '</span><h1>' + esc(r[P.tag]) + '</h1>' + move(r) + '</div>' +
      '<p class="sub">' + [r[P.region] ? esc(REGIONS[r[P.region]] || r[P.region]) : '', profile].filter(Boolean).join(' · ') + '</p>' +
      '<div class="facts"><span><b>' + res.length + '</b> events RLCS</span><span><b>' + titles + '</b> victoire' + (titles > 1 ? 's' : '') + '</span><span><b>' + top8 + '</b> top 8</span></div>';
    if (r[P.note] && r[P.note] !== 'ex') html += '<p class="callout">' + esc(r[P.note]) + '</p>';
    else if (r[P.note] === 'ex') html += '<p class="callout">Ex aequo : mêmes tops qu\'un ou plusieurs autres joueurs (pas de départage au-delà du top ' + META.tieTop + ').</p>';

    html += '<h2>Ses tops, du meilleur au moins bon</h2><div class="scroll"><table><thead><tr><th>Top</th><th>Event</th><th class="hide-sm">Date</th><th class="num hide-sm">Équipes</th></tr></thead><tbody>';
    res.forEach(function (x) {
      var ev = EVENTS[x[0]];
      html += '<tr><td><b>' + topLabel(x[1], x[2]) + '</b></td><td>' + evLink(ev) + '</td><td class="hide-sm muted">' + date(ev[E.start]) + '</td>' +
        '<td class="num hide-sm muted">' + num(ev[E.entrants]) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    app.innerHTML = html;
  }

  // ---------- events ----------
  function renderEvents() {
    setNav('events');
    var q = state.eq.trim().toLowerCase();
    var seasons = {};
    EVENTS.forEach(function (ev) { if (ev[E.season]) seasons[ev[E.season]] = true; });
    var list = EVENTS.filter(function (ev) {
      if (state.onlyNew && !ev[E.isNew]) return false;
      if (state.season && ev[E.season] !== state.season) return false;
      if (q && (ev[E.tname] || '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).slice().reverse();
    var per = 50, pages = Math.max(1, Math.ceil(list.length / per));
    if (state.epage >= pages) state.epage = pages - 1;

    var opts = '<option value="">Toutes les saisons</option>';
    Object.keys(seasons).sort().reverse().forEach(function (s) { opts += opt(s, 'RLCS ' + s, state.season); });
    var html = '<h1>Events RLCS 3v3</h1><p class="sub">' + num(EVENTS.length) + ' events officiels européens et internationaux trouvés sur start.gg.</p>' +
      '<div class="filters"><input type="search" id="e-q" placeholder="Chercher un event" value="' + esc(state.eq) + '">' +
      '<select id="e-season">' + opts + '</select>' +
      (META.newEvents ? '<label class="muted"><input type="checkbox" id="e-new"' + (state.onlyNew ? ' checked' : '') + '> Nouveaux seulement</label>' : '') +
      '<span class="count">' + num(list.length) + ' events</span></div>' +
      '<div class="scroll"><table><thead><tr><th class="hide-sm">Date</th><th>Event</th><th class="num hide-sm">Équipes</th><th>Vainqueur</th></tr></thead><tbody>';
    list.slice(state.epage * per, state.epage * per + per).forEach(function (ev) {
      var w = (ev[E.top] || []).filter(function (t) { return t[0] === 1; })[0];
      var win = w ? '<b>' + esc(w[2]) + '</b><span class="team">' + w[3].map(function (p) { return playerLink(p[0], p[1]); }).join(', ') + '</span>' : '<span class="muted">–</span>';
      html += '<tr><td class="hide-sm muted">' + date(ev[E.start]) + '</td><td>' + evLink(ev) + (ev[E.isNew] ? ' <span class="mv new">NEW</span>' : '') + '</td><td class="num hide-sm">' + num(ev[E.entrants]) + '</td><td>' + win + '</td></tr>';
    });
    html += '</tbody></table></div>' + pager(state.epage, pages, 'epage');
    app.innerHTML = html;

    var eq = document.getElementById('e-q');
    eq.addEventListener('input', function () { state.eq = eq.value; state.epage = 0; renderEvents(); keepFocus('e-q'); });
    var es = document.getElementById('e-season');
    es.addEventListener('change', function () { state.season = es.value; state.epage = 0; renderEvents(); });
    var en = document.getElementById('e-new');
    if (en) en.addEventListener('change', function () { state.onlyNew = en.checked; state.epage = 0; renderEvents(); });
    bindPager('epage', renderEvents);
  }

  // ---------- règles ----------
  function renderRules() {
    setNav('rules');
    app.innerHTML = '<div class="rules"><h1>Les règles</h1>' +
      '<p>RLRT ne mesure pas le niveau des joueurs (rang en jeu, MMR…) : il classe les <b>joueurs européens</b> uniquement selon leurs <b>résultats aux RLCS Opens</b>, c\'est-à-dire leur place finale dans chaque event officiel publié sur start.gg (Opens et Last Chance Qualifiers Europe, et Majors/Worlds quand ils y sont). ' +
      'Un joueur compte comme européen si son dernier Open ou LCQ était en Europe. ' +
      num(META.events) + ' events et ' + num(META.sets) + ' séries sont pris en compte.</p>' +
      '<h2>Comparer deux joueurs</h2><ol>' +
      '<li>Un top aux Worlds passe avant un top en Major, qui passe avant un top en Open ou en LCQ.</li>' +
      '<li>Au même niveau, la meilleure place passe devant (1er, 2e, 3e, 5e, 9e…). Les places sont celles affichées sur start.gg : une place partagée garde le premier rang (par ex. 5e-8e s\'affiche « 5e »).</li>' +
      '<li>On compare d\'abord le meilleur top de chacun, puis le 2e meilleur, et ainsi de suite.</li>' +
      '<li>À tops égaux, celui qui a un top de plus passe devant.</li></ol>' +
      '<h2>Égalité parfaite (top ' + META.tieTop + ')</h2><p>Si deux joueurs ont exactement les mêmes tops :</p><ol>' +
      '<li><b>Face-à-face</b> : leurs séries RLCS l\'un contre l\'autre.</li>' +
      '<li><b>Adversaires communs</b> : s\'ils ne se sont jamais joués, celui qui a le meilleur bilan contre les adversaires qu\'ils ont tous les deux affrontés.</li>' +
      '<li><b>Top le plus récent</b> : sinon, celui qui a fait son meilleur top le plus récemment.</li></ol>' +
      '<p>Des coéquipiers qui ont tout joué ensemble restent ex aequo (marqués « = »). Après le rang ' + META.tieTop + ', les égalités ne sont pas départagées.</p>' +
      '<h2>Limites</h2><ul>' +
      '<li>Seuls les events RLCS publiés sur start.gg comptent. Les Regionals, et les Majors et Worlds depuis 2025, ne sont pas sur start.gg.</li>' +
      '<li>Les remplaçants inscrits dans une équipe (souvent le manager) ne prennent pas le top de l\'équipe : seuls les titulaires le gardent.</li>' +
      '<li>Les équipes ne sont pas affichées : celles inscrites sur start.gg ne sont souvent plus d\'actualité.</li></ul>' +
      '<p class="muted">Données mises à jour le ' + date(META.generated) + '. Source : API officielle de start.gg.</p></div>';
  }

  function route() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/joueur\/(\d+)/);
    if (m) renderPlayer(+m[1]);
    else if (h.indexOf('#/events/nouveaux') === 0) { state.onlyNew = true; state.epage = 0; renderEvents(); }
    else if (h.indexOf('#/events') === 0) renderEvents();
    else if (h.indexOf('#/regles') === 0) renderRules();
    else renderRanking();
  }
  window.addEventListener('hashchange', function () { route(); window.scrollTo(0, 0); });
  document.getElementById('meta-line').textContent = META.generated ? 'Mis à jour le ' + date(META.generated) + '.' : '';
  if (!PLAYERS.length) { app.innerHTML = '<p>Pas encore de données : lance <code>recuperer-startgg.ps1</code>.</p>'; return; }
  route();
})();
