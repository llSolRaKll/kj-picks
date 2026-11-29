/* KJ Picks – ⚔️ Comparador de equipos (NBA y fútbol)
 * Elige dos equipos: predicción del partido entre ellos, estadísticas cara a cara, forma y enfrentamientos de la temporada.
 * Ruta: #/{liga}/comparar/{idLocal}-{idVisitante}
 */
async function renderCompare(league, ids) {
  loading();
  const isNba = league.sport === 'basketball';
  const d = await api(`site/site/v2/sports/${league.sport}/${league.slug}/teams`);
  const teams = (d.sports?.[0]?.leagues?.[0]?.teams || []).map((t) => t.team).sort((a, b) => a.displayName.localeCompare(b.displayName));
  if (teams.length < 2) { app.innerHTML = '<div class="card empty">No hay equipos disponibles.</div>'; return; }
  let [hId, aId] = String(ids || '').split('-');
  if (!teams.some((t) => t.id === hId)) hId = teams[0].id;
  if (!teams.some((t) => t.id === aId) || aId === hId) aId = teams.find((t) => t.id !== hId).id;
  const H = teams.find((t) => t.id === hId), A = teams.find((t) => t.id === aId);
  const go = (h, a) => { location.hash = `#/${league.slug}/comparar/${h}-${a}`; };
  const sel = (id, cur, other) => `<select id="${id}">${teams.map((t) => `<option value="${t.id}" ${t.id === cur ? 'selected' : ''} ${t.id === other ? 'disabled' : ''}>${esc(t.displayName)}</option>`).join('')}</select>`;

  app.innerHTML = pageHead({ eyebrow: league.name, title: '⚔️ Comparar equipos', logo: league.logo, sub: 'Predicción del partido, estadísticas cara a cara y forma reciente',
    controls: field('Local', sel('cmpH', hId, aId)) + `<button type="button" class="more-btn cmp-swap" id="cmpSwap" title="Intercambiar local y visitante">⇄</button>` + field('Visitante', sel('cmpA', aId, hId)) }) +
    '<div id="cmpBody"><div class="sk" style="height:260px"></div><div class="sk" style="height:420px;margin-top:18px"></div></div>';
  document.getElementById('cmpH').onchange = (e) => go(e.target.value, aId);
  document.getElementById('cmpA').onchange = (e) => go(hId, e.target.value);
  document.getElementById('cmpSwap').onclick = () => go(aId, hId);

  const page = location.hash;
  const [gh, ga, ctx] = await Promise.all([teamMatches(league, hId), teamMatches(league, aId), (isNba ? nbaContext() : soccerContext(league)).catch(() => null)]);
  if (location.hash !== page) return;
  const body = document.getElementById('cmpBody');
  if (!gh.length || !ga.length) { body.innerHTML = '<div class="card empty">Alguno de los dos equipos aún no ha jugado partidos esta temporada.</div>'; return; }
  const pct = (x) => fmt(x * 100, 0) + '%';
  const nm = (t) => t.shortDisplayName || t.displayName;

  // ---- Predicción
  let pred = '';
  if (isNba && ctx?.leaguePA) {
    const p = nbaPredict(gh, ga, new Date(), ctx.leaguePA);
    pred = `<div class="mp-teams">
        <div><img src="${esc(teamLogo(H))}" alt="" ${imgFallback}><b>${esc(H.displayName)}</b><small>${fmt(p.ph, 1)} puntos esperados</small></div>
        <div class="mp-score"><span>${fmt(p.ph, 0)}–${fmt(p.pa, 0)}</span><small>Total ${fmt(p.ph + p.pa, 1)} · hándicap ${esc(p.ph >= p.pa ? H.abbreviation : A.abbreviation)} −${fmt(Math.abs(p.ph - p.pa), 1)}</small></div>
        <div><img src="${esc(teamLogo(A))}" alt="" ${imgFallback}><b>${esc(A.displayName)}</b><small>${fmt(p.pa, 1)} puntos esperados</small></div></div>
      <div class="mp-bar"><i class="w" style="width:${p.pH * 100}%">${pct(p.pH)}</i><i class="a" style="width:${(1 - p.pH) * 100}%">${pct(1 - p.pH)}</i></div>
      <div class="mp-legend"><span><i class="w"></i>Gana ${esc(nm(H))}</span><span><i class="a" style="background:#4f7fd9"></i>Gana ${esc(nm(A))}</span></div>`;
  } else if (!isNba && ctx?.leagueGA) {
    const [lh, la] = expectedGoals(gh, ga, ctx.leagueGA, true);
    const m = matchModel(lh, la);
    pred = `<div class="mp-teams">
        <div><img src="${esc(teamLogo(H))}" alt="" ${imgFallback}><b>${esc(H.displayName)}</b><small>${fmt(lh, 2)} goles esperados</small></div>
        <div class="mp-score"><span>${m.best.i}–${m.best.j}</span><small>Resultado más probable (${pct(m.best.p)})</small></div>
        <div><img src="${esc(teamLogo(A))}" alt="" ${imgFallback}><b>${esc(A.displayName)}</b><small>${fmt(la, 2)} goles esperados</small></div></div>
      <div class="mp-bar"><i class="w" style="width:${m.w * 100}%">${m.w > 0.08 ? pct(m.w) : ''}</i><i class="d" style="width:${m.d * 100}%">${m.d > 0.08 ? pct(m.d) : ''}</i><i class="l" style="width:${m.l * 100}%">${m.l > 0.08 ? pct(m.l) : ''}</i></div>
      <div class="mp-legend"><span><i class="w"></i>Gana ${esc(nm(H))}</span><span><i class="d"></i>Empate</span><span><i class="l"></i>Gana ${esc(nm(A))}</span></div>
      <div class="md-chips"><span>+2,5 goles: <b>${pct(m.over)}</b></span><span>Ambos marcan: <b>${pct(m.btts)}</b></span><span>Portería a cero ${esc(H.abbreviation)}: <b>${pct(m.csH)}</b></span><span>Portería a cero ${esc(A.abbreviation)}: <b>${pct(m.csA)}</b></span></div>`;
  }

  // ---- Estadísticas cara a cara: [nombre, valor local, valor visitante, decimales, menor es mejor, sufijo]
  const sH = seasonSummary(gh), sA = seasonSummary(ga);
  const wr = (g) => g.filter((x) => x.res === 'W').length / (g.length || 1);
  const ppg = (g) => g.reduce((s, x) => s + (x.res === 'W' ? 3 : x.res === 'D' ? 1 : 0), 0) / (g.length || 1);
  const side = (g, home) => g.filter((x) => x.home === home);
  const l5 = (g) => g.slice(-5);
  const rows = isNba ? [
    ['% de victorias', wr(gh) * 100, wr(ga) * 100, 0, false, '%'],
    ['Puntos anotados / partido', sH.gf, sA.gf, 1],
    ['Puntos encajados / partido', sH.ga, sA.ga, 1, true],
    ['Diferencia / partido', sH.gf - sH.ga, sA.gf - sA.ga, 1],
    [`% victorias (${nm(H)} en casa · ${nm(A)} fuera)`, wr(side(gh, true)) * 100, wr(side(ga, false)) * 100, 0, false, '%'],
    ['Victorias en los últimos 10', gh.slice(-10).filter((x) => x.res === 'W').length, ga.slice(-10).filter((x) => x.res === 'W').length, 0],
    ['Puntos anotados (últimos 5)', mean(l5(gh).map((x) => x.gf)), mean(l5(ga).map((x) => x.gf)), 1],
  ] : [
    ['Puntos / partido', ppg(gh), ppg(ga), 2],
    ['Goles a favor / partido', sH.gf, sA.gf, 2],
    ['Goles en contra / partido', sH.ga, sA.ga, 2, true],
    [`Puntos / partido (${nm(H)} en casa · ${nm(A)} fuera)`, ppg(side(gh, true)), ppg(side(ga, false)), 2],
    ['Puntos en los últimos 5', l5(gh).reduce((s, x) => s + (x.res === 'W' ? 3 : x.res === 'D' ? 1 : 0), 0), l5(ga).reduce((s, x) => s + (x.res === 'W' ? 3 : x.res === 'D' ? 1 : 0), 0), 0],
    ['Porterías a cero', sH.cs * 100, sA.cs * 100, 0, false, '%'],
    ['Ambos marcan', sH.btts * 100, sA.btts * 100, 0, null, '%'],
    ['Más de 2,5 goles', sH.over25 * 100, sA.over25 * 100, 0, null, '%'],
    ['Partidos sin marcar', sH.fts * 100, sA.fts * 100, 0, true, '%'],
  ];
  const duel = rows.map(([k, a, b, dec, lowBetter, suf = '']) => {
    const mx = Math.max(Math.abs(a), Math.abs(b)) || 1;
    const better = lowBetter == null || a === b ? '' : (lowBetter ? a < b : a > b) ? 'h' : 'a';
    return `<div class="duel ${better ? 'best-' + better : ''}"><b class="dv">${fmt(a, dec)}${suf}</b>
      <span class="dbar l"><i style="width:${(Math.abs(a) / mx) * 100}%"></i></span><span class="dk">${esc(k)}</span>
      <span class="dbar r"><i style="width:${(Math.abs(b) / mx) * 100}%"></i></span><b class="dv">${fmt(b, dec)}${suf}</b></div>`;
  }).join('');

  const toForm = (g) => g.slice(-5).map((x) => ({ res: x.res, date: x.date, home: x.home, opp: x.opp, score: `${x.gf}-${x.ga}` }));
  const h2h = gh.filter((x) => x.oppAbbr === A.abbreviation);
  body.innerHTML = `${pred ? `<div class="card mp-card"><div class="card-head"><div><h2>🔮 Si jugaran hoy</h2><div class="sub">${esc(H.displayName)} en casa · algoritmo KJ Picks</div></div></div>${pred}</div>` : ''}
    <div class="card"><div class="card-head"><div><h2>📊 Cara a cara</h2><div class="sub">Temporada actual · el mejor de cada fila va resaltado</div></div></div>
      <div class="duel-head"><span><img src="${esc(teamLogo(H))}" alt="" ${imgFallback}>${esc(nm(H))}</span><span>${esc(nm(A))}<img src="${esc(teamLogo(A))}" alt="" ${imgFallback}></span></div>
      ${duel}
      <div class="duel-form"><div>${formBadges(toForm(gh))}</div><span class="dk">Últimos 5</span><div>${formBadges(toForm(ga))}</div></div>
    </div>
    <div class="card"><div class="card-head"><div><h2>🤝 Enfrentamientos esta temporada</h2></div></div>
      ${h2h.length ? `<div class="last-games">${h2h.map((x) => `<div class="lg ${x.res}"><span class="badge ${x.res}">${RES_ES[x.res][0]}</span><b>${x.gf}-${x.ga}</b><span>${x.home ? 'vs' : '@'} ${esc(A.abbreviation)}</span><small>${fDate(x.date)}</small></div>`).join('')}</div>`
        : '<div class="empty">Todavía no se han enfrentado esta temporada.</div>'}</div>`;
}
