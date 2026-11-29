/* KJ Picks – NBA: PARTIDOS de los próximos días con su predicción
 *
 *   Ataque  = puntos anotados por partido (70% temporada + 30% últimos 10)
 *   Defensa = puntos encajados por partido (70% temporada + 30% últimos 10)
 *   Puntos esperados = ataque propio × defensa rival / media de la liga  ± 1,2 por jugar en casa / fuera
 *   Back-to-back: −1,5 puntos
 *   Regresión a la media: la diferencia respecto a la media de la liga se reduce al 60%
 *   Probabilidad de victoria = Normal(diferencia esperada, σ = 13 puntos)
 */
const NBA_DAYS_AHEAD = 4;
const NBA_SIGMA = 13;
const NBA_SHRINK = 0.6;

function nbaRating(games) {
  const blend = (k) => { const all = mean(games.map((g) => g[k])); const l10 = mean(games.slice(-10).map((g) => g[k])); return games.length >= 10 ? 0.7 * all + 0.3 * l10 : all; };
  const w = games.filter((g) => g.res === 'W').length;
  return { off: blend('gf'), def: blend('ga'), last: games[games.length - 1]?.date, record: `${w}-${games.length - w}`,
    l10: games.slice(-10).filter((g) => g.res === 'W').length + '-' + games.slice(-10).filter((g) => g.res !== 'W').length };
}

// Predicción de un partido a partir de los partidos jugados de cada equipo (antes de `date`)
function nbaPredict(gh, ga, date, lg) {
  const rh = nbaRating(gh), ra = nbaRating(ga);
  const b2b = (r) => !!r.last && Math.round((date - r.last) / 86400000) <= 1;
  const b2bH = b2b(rh), b2bA = b2b(ra);
  // Regresión a la media (60%): con 20-30 partidos los extremos suelen exagerar la diferencia real
  const shrink = (v) => lg + NBA_SHRINK * (v - lg);
  const ph = shrink((rh.off * ra.def) / lg) + 1.2 - (b2bH ? 1.5 : 0);
  const pa = shrink((ra.off * rh.def) / lg) - 1.2 - (b2bA ? 1.5 : 0);
  return { rh, ra, b2bH, b2bA, ph, pa, pH: normCdf((ph - pa) / NBA_SIGMA) };
}

async function renderNbaMatchday(league) {
  loading();
  const page = location.hash;
  const today = new Date();
  const days = Array.from({ length: NBA_DAYS_AHEAD }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() + i); return ymd(d); });
  const [res, ctx] = await Promise.all([
    Promise.all(days.map((d) => api(`site/site/v2/sports/basketball/nba/scoreboard?dates=${d}`).catch(() => ({ events: [] })))),
    nbaContext().catch(() => null),
  ]);
  if (location.hash !== page) return;
  const seen = new Set();
  const events = res.flatMap((r) => r.events || []).filter((e) => !seen.has(e.id) && seen.add(e.id)).sort((a, b) => new Date(a.date) - new Date(b.date));
  const lg = ctx?.leaguePA;
  const pctTxt = (x) => fmt(x * 100, 0) + '%';

  const list = (await pool(events, 6, async (e) => {
    const c = e.competitions[0];
    const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
    const st = c.status?.type || {};
    const out = { e, date: new Date(e.date), H, A, state: st.state, detail: st.shortDetail || '' };
    if (lg && st.state === 'pre') {
      const [gh, ga] = await Promise.all([teamMatches(league, H.id).catch(() => []), teamMatches(league, A.id).catch(() => [])]);
      if (gh.length >= 3 && ga.length >= 3) {
        Object.assign(out, nbaPredict(gh, ga, out.date, lg));
      }
    }
    return out;
  })).filter((x) => x && x.e);
  if (location.hash !== page) return;

  const name = (c) => c.team?.shortDisplayName || c.team?.displayName || '?';
  const ab = (c) => c.team?.abbreviation || name(c);
  const withPred = list.filter((x) => x.pH != null);
  const favs = withPred.map((x) => ({ x, fav: x.pH >= 0.5 ? x.H : x.A, p: Math.max(x.pH, 1 - x.pH) })).sort((a, b) => b.p - a.p).slice(0, 10);
  const totals = [...withPred].sort((a, b) => (b.ph + b.pa) - (a.ph + a.pa)).slice(0, 10);
  const half = (v) => fmt(Math.round(v * 2) / 2, 1);

  const byDay = new Map();
  for (const x of list) { const k = x.date.toDateString(); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(x); }

  const card = (x) => {
    const sc = (c) => (c.score && typeof c.score === 'object' ? c.score.displayValue : c.score) ?? '';
    const mid = x.state === 'pre' ? x.date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : `${sc(x.H)}–${sc(x.A)}`;
    const team = (c, r, pts, b2b) => `<a class="md-team" href="#/nba/equipo/${c.id}"><img src="${esc(teamLogo(c.team || {}))}" alt="" ${imgFallback}><b>${esc(name(c))}</b>
      <small>${r ? `${r.record} · últ. 10: ${r.l10}` : ''}${b2b ? ' · <span class="b2b" data-tip="Back-to-back|Jugó ayer: −1,5 puntos">B2B</span>' : ''}</small>${pts != null ? `<small><b class="md-pts">${fmt(pts, 0)}</b> pts esperados</small>` : ''}</a>`;
    const spread = x.pH != null ? (x.ph >= x.pa ? `${ab(x.H)} −${half(x.ph - x.pa)}` : `${ab(x.A)} −${half(x.pa - x.ph)}`) : '';
    return `<article class="card md-card has-spot">${SPOT}
      <div class="md-row">${team(x.A, x.ra, x.pa, x.b2bA)}
        <div class="md-mid"><span class="md-time ${x.state === 'in' ? 'live' : ''}">${esc(mid)}</span><small>${x.state === 'pre' ? '@' : esc(x.detail)}</small></div>
        ${team(x.H, x.rh, x.ph, x.b2bH)}</div>
      ${x.pH != null ? `<div class="mp-bar sm">
          <i class="a" style="width:${(1 - x.pH) * 100}%" data-tip="Gana ${esc(name(x.A))}|${pctTxt(1 - x.pH)}">${1 - x.pH > 0.12 ? pctTxt(1 - x.pH) : ''}</i>
          <i class="w" style="width:${x.pH * 100}%" data-tip="Gana ${esc(name(x.H))}|${pctTxt(x.pH)}">${x.pH > 0.12 ? pctTxt(x.pH) : ''}</i></div>
        <div class="md-chips"><span data-tip="Diferencia esperada|${esc(spread)}">Hándicap: <b>${esc(spread)}</b></span><span data-tip="Puntos totales esperados|${fmt(x.ph + x.pa, 1)}">Total: <b>${half(x.ph + x.pa)}</b></span><a class="cmp-chip" href="#/nba/comparar/${x.H.id}-${x.A.id}">⚔️ Comparar</a></div>`
        : x.state === 'pre' ? '<div class="sub">Sin datos suficientes para predecir.</div>' : ''}
    </article>`;
  };

  app.innerHTML = pageHead({ eyebrow: 'Algoritmo KJ Picks', title: 'Partidos y predicciones', logo: league.logo,
    sub: `NBA · próximos ${NBA_DAYS_AHEAD} días · ${list.length} partidos` }) +
    (list.length ? `${withPred.length ? `<div class="grid2">
      <div class="card"><div class="card-head"><div><h2>🏆 Favoritos más claros</h2><div class="sub">Probabilidad de victoria del favorito</div></div></div>
        ${hbars(favs.map(({ x, fav, p }) => ({ label: name(fav), sub: `${fav === x.H ? 'vs' : '@'} ${ab(fav === x.H ? x.A : x.H)}`, img: teamLogo(fav.team || {}), value: p * 100, display: pctTxt(p),
          href: `#/nba/equipo/${fav.id}`, tip: `${name(x.A)} @ ${name(x.H)}|${fmt(x.pa, 0)}–${fmt(x.ph, 0)} esperado|${x.date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}` })), { max: 100 })}</div>
      <div class="card"><div class="card-head"><div><h2>🔥 Partidos con más puntos esperados</h2><div class="sub">Suma de los puntos esperados de ambos equipos</div></div></div>
        ${hbars(totals.map((x) => ({ label: `${ab(x.A)} @ ${ab(x.H)}`, value: x.ph + x.pa, display: fmt(x.ph + x.pa, 1),
          tip: `${name(x.A)} @ ${name(x.H)}|${fmt(x.pa, 1)} – ${fmt(x.ph, 1)}` })))}</div>
    </div>` : ''}
    ${[...byDay.values()].map((day) => `<section class="md-day"><div class="group-title">${esc(whenText(day[0].date).split(' · ')[0])} · ${day[0].date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} · ${day.length} partido${day.length > 1 ? 's' : ''}</div>
      <div class="md-grid">${day.map(card).join('')}</div></section>`).join('')}
    <div id="backtest"></div>
    <div class="card method"><h2>¿Cómo se calcula?</h2>
      <p>Para cada equipo se mezcla su media de la temporada (70%) con la de sus últimos 10 partidos (30%), en puntos anotados (<b>ataque</b>) y encajados (<b>defensa</b>). Los puntos esperados parten de: ataque propio × defensa del rival / media de la liga${lg ? ` (${fmt(lg, 1)})` : ''}; esa diferencia con la media se reduce al 60% (regresión a la media, porque con pocos partidos los extremos exageran), con +1,2 puntos para el local y −1,2 para el visitante. Si un equipo jugó el día anterior (back-to-back) se le restan 1,5 puntos. La probabilidad de victoria sale de una distribución normal de la diferencia con una desviación de ${fmt(NBA_SIGMA, 1)} puntos.</p>
      <p class="note">ⓘ No tiene en cuenta lesiones ni descansos de jugadores: es una estimación estadística, no una garantía.</p></div>`
    : '<div class="card empty">No hay partidos en los próximos días.</div><div id="backtest"></div>');
  renderBacktest(league).catch((e) => { console.error(e); const b = document.getElementById('backtest'); if (b) b.innerHTML = ''; });
}
