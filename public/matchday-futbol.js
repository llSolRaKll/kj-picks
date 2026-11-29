/* KJ Picks – Fútbol: PARTIDOS de los próximos días con su predicción (modelo de Poisson de team-futbol.js) */

const DAYS_AHEAD = 10;
const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

async function upcomingEvents(league) {
  const today = new Date();
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() + i); return ymd(d); });
  const res = await Promise.all(days.map((d) => api(`site/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${d}`).catch(() => ({ events: [] }))));
  const seen = new Set();
  return res.flatMap((r) => r.events || []).filter((e) => !seen.has(e.id) && seen.add(e.id))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

async function renderMatchday(league) {
  loading();
  const page = location.hash;
  const [events, ctx] = await Promise.all([upcomingEvents(league), soccerContext(league).catch(() => null)]);
  if (location.hash !== page) return;
  const mu = ctx?.leagueGA;
  const pctTxt = (x) => fmt(x * 100, 0) + '%';

  const matches = await pool(events, 6, async (e) => {
    const c = e.competitions[0];
    const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
    const st = c.status?.type || {};
    const out = { e, date: new Date(e.date), H, A, state: st.state, detail: st.shortDetail || '', venue: c.venue?.fullName || '' };
    if (mu && out.state === 'pre') {
      const [gh, ga] = await Promise.all([teamMatches(league, H.id).catch(() => []), teamMatches(league, A.id).catch(() => [])]);
      if (gh.length && ga.length) {
        const [lh, la] = expectedGoals(gh, ga, mu, true);
        out.lh = lh; out.la = la; out.m = matchModel(lh, la); out.n = Math.min(gh.length, ga.length);
      }
    }
    return out;
  });
  if (location.hash !== page) return;
  const list = matches.filter((x) => x && x.e);
  const withPred = list.filter((x) => x.m && x.state === 'pre');

  const pick = (x) => { const o = [['1', x.m.w, x.H], ['X', x.m.d, null], ['2', x.m.l, x.A]].sort((a, b) => b[1] - a[1])[0]; return { k: o[0], p: o[1], team: o[2] }; };
  const favs = [...withPred].map((x) => ({ x, f: pick(x) })).filter((o) => o.f.team).sort((a, b) => b.f.p - a.f.p).slice(0, 10);
  const goals = [...withPred].sort((a, b) => (b.lh + b.la) - (a.lh + a.la)).slice(0, 10);
  const name = (c) => c.team?.shortDisplayName || c.team?.displayName || '?';

  const byDay = new Map();
  for (const x of list) {
    const k = x.date.toDateString();
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(x);
  }

  const card = (x) => {
    const H = x.H, A = x.A;
    const sc = (c) => (c.score && typeof c.score === 'object' ? c.score.displayValue : c.score) ?? '';
    const time = x.state === 'pre' ? x.date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : `${sc(H)}–${sc(A)}`;
    const team = (c, xg) => `<a class="md-team" href="#/${league.slug}/equipo/${c.id}"><img src="${esc(teamLogo(c.team || {}))}" alt="" ${imgFallback}><b>${esc(name(c))}</b>${xg != null ? `<small>${fmt(xg, 2)} xG</small>` : ''}</a>`;
    return `<article class="card md-card has-spot">${SPOT}
      <div class="md-row">${team(H, x.lh)}
        <div class="md-mid"><span class="md-time ${x.state === 'in' ? 'live' : ''}">${esc(time)}</span><small>${x.state === 'pre' ? (x.m ? `Más probable ${x.m.best.i}–${x.m.best.j}` : '') : esc(x.detail)}</small></div>
        ${team(A, x.la)}</div>
      ${x.m ? `<div class="mp-bar sm">
          <i class="w" style="width:${x.m.w * 100}%" data-tip="Gana ${esc(name(H))}|${pctTxt(x.m.w)}">${x.m.w > 0.12 ? pctTxt(x.m.w) : ''}</i>
          <i class="d" style="width:${x.m.d * 100}%" data-tip="Empate|${pctTxt(x.m.d)}">${x.m.d > 0.12 ? pctTxt(x.m.d) : ''}</i>
          <i class="l" style="width:${x.m.l * 100}%" data-tip="Gana ${esc(name(A))}|${pctTxt(x.m.l)}">${x.m.l > 0.12 ? pctTxt(x.m.l) : ''}</i></div>
        <div class="md-chips"><span data-tip="Más de 2,5 goles|${pctTxt(x.m.over)}">+2,5: <b>${pctTxt(x.m.over)}</b></span><span data-tip="Ambos marcan|${pctTxt(x.m.btts)}">Ambos marcan: <b>${pctTxt(x.m.btts)}</b></span><span data-tip="Goles esperados en total|${fmt(x.lh + x.la, 2)}">Goles: <b>${fmt(x.lh + x.la, 1)}</b></span><a class="cmp-chip" href="#/${league.slug}/comparar/${H.id}-${A.id}">⚔️ Comparar</a></div>`
        : x.state === 'pre' ? '<div class="sub">Sin datos suficientes para predecir.</div>' : ''}
    </article>`;
  };

  app.innerHTML = pageHead({ eyebrow: 'Algoritmo KJ Picks', title: 'Partidos y predicciones', logo: league.logo,
    sub: `${league.name} · próximos ${DAYS_AHEAD} días · ${list.length} partidos` }) +
    (list.length ? `${withPred.length ? `<div class="grid2">
      <div class="card"><div class="card-head"><div><h2>🏆 Favoritos más claros</h2><div class="sub">Probabilidad de victoria del favorito</div></div></div>
        ${hbars(favs.map(({ x, f }) => ({ label: name(f.team), sub: `${f.team === x.H ? 'vs' : '@'} ${f.team === x.H ? x.A.team?.abbreviation : x.H.team?.abbreviation}`, img: teamLogo(f.team.team || {}),
          value: f.p * 100, display: pctTxt(f.p), href: `#/${league.slug}/equipo/${f.team.id}`,
          tip: `${name(x.H)} vs ${name(x.A)}|1: ${pctTxt(x.m.w)} · X: ${pctTxt(x.m.d)} · 2: ${pctTxt(x.m.l)}|${x.date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}` })), { max: 100 })}</div>
      <div class="card"><div class="card-head"><div><h2>⚽ Partidos con más goles esperados</h2><div class="sub">Suma de goles esperados (xG del modelo)</div></div></div>
        ${hbars(goals.map((x) => ({ label: `${x.H.team?.abbreviation} – ${x.A.team?.abbreviation}`, value: x.lh + x.la, display: fmt(x.lh + x.la, 2),
          tip: `${name(x.H)} vs ${name(x.A)}|Goles esperados: ${fmt(x.lh, 2)} – ${fmt(x.la, 2)}|Más de 2,5: ${pctTxt(x.m.over)} · Ambos marcan: ${pctTxt(x.m.btts)}` })), { decimals: 2 })}</div>
    </div>` : ''}
    ${[...byDay.values()].map((day) => `<section class="md-day"><div class="group-title">${esc(whenText(day[0].date).split(' · ')[0])} · ${day[0].date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} · ${day.length} partido${day.length > 1 ? 's' : ''}</div>
      <div class="md-grid">${day.map(card).join('')}</div></section>`).join('')}
    <div id="backtest"></div>
    <div class="card method"><h2>¿Cómo se calcula?</h2>
      <p>Para cada equipo se estima su <b>ataque</b> (goles a favor) y su <b>defensa</b> (goles en contra) respecto a la media de la liga${mu ? ` (${fmt(mu, 2)} goles por equipo y partido)` : ''}, mezclando un 70% la temporada y un 30% los últimos 5 partidos. Los goles esperados de cada equipo son: media de la liga × su ataque × la defensa del rival, con un +10% al local y −10% al visitante. Con esos goles esperados, un modelo de Poisson calcula la probabilidad de cada marcador, y de ahí el 1X2, el resultado más probable, más de 2,5 goles y ambos marcan.</p>
      <p class="note">ⓘ Solo cuenta partidos de esta competición. No tiene en cuenta lesiones, rotaciones ni alineaciones: es una estimación estadística, no una garantía.</p></div>`
    : '<div class="card empty">No hay partidos en los próximos días.</div><div id="backtest"></div>');
  renderBacktest(league).catch((e) => { console.error(e); const b = document.getElementById('backtest'); if (b) b.innerHTML = ''; });
}
