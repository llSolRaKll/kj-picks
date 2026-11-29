/* KJ Picks – Fútbol: estadísticas de temporada de un equipo y PREDICCIÓN DEL PARTIDO
 *
 * Modelo de goles (Poisson independiente, estilo Maher):
 *   λ equipo = media de goles de la liga × ataque del equipo × defensa del rival × factor casa/fuera
 *     ataque  = goles a favor por partido / media de la liga   (70% temporada + 30% últimos 5)
 *     defensa = goles en contra por partido / media de la liga (70% temporada + 30% últimos 5)
 *     casa ×1,10 · fuera ×0,90
 * Con λ de cada equipo se calcula la tabla de marcadores 0–8 y de ahí: 1X2, resultado más probable,
 * más de 2,5 goles, ambos marcan y portería a cero.
 */
const pois = (l, k) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };

function scoreOf(c) { const s = c.score; return s && typeof s === 'object' ? +s.value : +s; }

// Partidos de liga ya jugados de un equipo: goles a favor y en contra, casa/fuera…
async function teamMatches(league, teamId) {
  const d = await getSchedule(league, teamId);
  return (d.events || []).filter((e) => e.competitions?.[0]?.status?.type?.completed).map((e) => {
    const c = e.competitions[0];
    const me = c.competitors.find((x) => String(x.id) === String(teamId)) || c.competitors[0];
    const op = c.competitors.find((x) => x !== me) || {};
    const gf = scoreOf(me), ga = scoreOf(op);
    return { date: new Date(e.date), home: me.homeAway === 'home', gf, ga, res: gf > ga ? 'W' : gf < ga ? 'L' : 'D',
      opp: op.team?.displayName || '?', oppAbbr: op.team?.abbreviation || '' };
  }).filter((g) => !isNaN(g.gf) && !isNaN(g.ga)).sort((a, b) => a.date - b.date);
}

function seasonSummary(games) {
  const n = games.length || 1;
  const pct = (f) => games.filter(f).length / n;
  const side = (h) => {
    const g = games.filter((x) => x.home === h); const m = g.length || 1;
    return { n: g.length, ppg: g.reduce((s, x) => s + (x.res === 'W' ? 3 : x.res === 'D' ? 1 : 0), 0) / m,
      gf: g.reduce((s, x) => s + x.gf, 0) / m, ga: g.reduce((s, x) => s + x.ga, 0) / m };
  };
  let streak = null;
  for (let i = games.length - 1; i >= 0; i--) {
    const r = games[i].res;
    if (!streak) streak = { res: r, n: 1 }; else if (r === streak.res) streak.n++; else break;
  }
  let unbeaten = 0; for (let i = games.length - 1; i >= 0 && games[i].res !== 'L'; i--) unbeaten++;
  let scoring = 0; for (let i = games.length - 1; i >= 0 && games[i].gf > 0; i--) scoring++;
  return {
    n: games.length, gf: mean(games.map((g) => g.gf)), ga: mean(games.map((g) => g.ga)),
    cs: pct((g) => g.ga === 0), btts: pct((g) => g.gf > 0 && g.ga > 0), over25: pct((g) => g.gf + g.ga > 2.5), fts: pct((g) => g.gf === 0),
    home: side(true), away: side(false), streak, unbeaten, scoring,
  };
}

// Goles esperados [equipo, rival] con ataque/defensa de cada uno (70% temporada + 30% últimos 5)
function expectedGoals(games, opGames, mu, home) {
  const blend = (list, k) => { const all = mean(list.map((g) => g[k])); const l5 = mean(list.slice(-5).map((g) => g[k])); return list.length >= 5 ? 0.7 * all + 0.3 * l5 : all; };
  const atkMe = blend(games, 'gf') / mu, defMe = blend(games, 'ga') / mu;
  const atkOp = blend(opGames, 'gf') / mu, defOp = blend(opGames, 'ga') / mu;
  return [clamp(mu * atkMe * defOp * (home ? 1.1 : 0.9), 0.15, 4.5), clamp(mu * atkOp * defMe * (home ? 0.9 : 1.1), 0.15, 4.5)];
}

function matchModel(lh, la) {
  let w = 0, d = 0, l = 0, over = 0, btts = 0, csH = 0, csA = 0, best = { p: 0 };
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const p = pois(lh, i) * pois(la, j);
    if (i > j) w += p; else if (i === j) d += p; else l += p;
    if (i + j > 2.5) over += p;
    if (i > 0 && j > 0) btts += p;
    if (j === 0) csH += p;
    if (i === 0) csA += p;
    if (p > best.p) best = { p, i, j };
  }
  const t = w + d + l;
  return { w: w / t, d: d / t, l: l / t, over: over / t, btts: btts / t, csH: csH / t, csA: csA / t, best };
}

async function renderSoccerTeamExtras(league, team, teamId) {
  const box = document.getElementById('teamStats');
  if (!box) return;
  const page = location.hash;
  const [games, fx, ctx] = await Promise.all([
    teamMatches(league, teamId), getFixtures(league, teamId).catch(() => null), soccerContext(league).catch(() => null),
  ]);
  if (location.hash !== page || !document.getElementById('teamStats')) return;
  if (!games.length) { box.innerHTML = ''; return; }
  const s = seasonSummary(games);
  const pctTxt = (x) => fmt(x * 100, 0) + '%';
  const RESW = { W: 'victorias', D: 'empates', L: 'derrotas' };

  // ---- Predicción del próximo partido
  let predHtml = '';
  const next = (fx?.events || []).filter((e) => !e.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
  if (next && ctx) {
    const c = next.competitions[0];
    const me = c.competitors.find((x) => String(x.id) === String(teamId)) || c.competitors[0];
    const op = c.competitors.find((x) => x !== me);
    const home = me.homeAway === 'home';
    const mu = ctx.leagueGA;
    const opGames = await teamMatches(league, op.id).catch(() => []);
    if (mu && opGames.length) {
      const [lMe, lOp] = expectedGoals(games, opGames, mu, home);
      const m = matchModel(lMe, lOp);
      const opName = op.team?.displayName || 'Rival', meName = team.displayName || 'Equipo';
      const opLogo = teamLogo(op.team || {}), meLogo = teamLogo(team);
      const when = new Date(next.date);
      const os = seasonSummary(opGames);
      predHtml = `<div class="card mp-card"><div class="card-head"><div><h2>🔮 Predicción del próximo partido</h2>
          <div class="sub">${home ? 'En casa' : 'Fuera'} · ${esc(when.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(when.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))}</div></div>
          <span class="chip">Algoritmo KJ Picks</span></div>
        <div class="mp-teams">
          <div><img src="${esc(meLogo)}" alt="" ${imgFallback}><b>${esc(meName)}</b><small>${fmt(lMe, 2)} goles esperados</small></div>
          <div class="mp-score"><span>${m.best.i}–${m.best.j}</span><small>Resultado más probable (${pctTxt(m.best.p)})</small></div>
          <div><img src="${esc(opLogo)}" alt="" ${imgFallback}><b>${esc(opName)}</b><small>${fmt(lOp, 2)} goles esperados</small></div>
        </div>
        <div class="mp-bar" role="img" aria-label="Probabilidades">
          <i class="w" style="width:${m.w * 100}%" data-tip="Gana ${esc(meName)}|${pctTxt(m.w)}">${m.w > 0.08 ? pctTxt(m.w) : ''}</i>
          <i class="d" style="width:${m.d * 100}%" data-tip="Empate|${pctTxt(m.d)}">${m.d > 0.08 ? pctTxt(m.d) : ''}</i>
          <i class="l" style="width:${m.l * 100}%" data-tip="Gana ${esc(opName)}|${pctTxt(m.l)}">${m.l > 0.08 ? pctTxt(m.l) : ''}</i>
        </div>
        <div class="mp-legend"><span><i class="w"></i>Gana ${esc(team.abbreviation || meName)}</span><span><i class="d"></i>Empate</span><span><i class="l"></i>Gana ${esc(op.team?.abbreviation || opName)}</span></div>
        <div class="kpis mp-kpis">
          ${[['Más de 2,5 goles', m.over, `Media de goles en sus partidos: ${fmt(s.gf + s.ga, 2)} (${esc(meName)}) y ${fmt(os.gf + os.ga, 2)} (${esc(opName)})`],
             ['Ambos marcan', m.btts, `Ambos marcan en el ${pctTxt(s.btts)} de sus partidos y en el ${pctTxt(os.btts)} de los del rival`],
             [`Portería a cero ${esc(team.abbreviation || '')}`, m.csH, `Ha dejado la portería a cero en el ${pctTxt(s.cs)} de sus partidos`],
             [`Marca ${esc(team.abbreviation || meName)}`, 1 - m.csA, `Ha marcado en el ${pctTxt(1 - s.fts)} de sus partidos`]]
            .map(([k, v, tip]) => `<div class="kpi has-spot" data-tip="${k}|${tip}">${SPOT}<span>${k}</span><b>${cu(v * 100, 0, '%')}</b><div class="pbar"><i style="width:${v * 100}%"></i></div></div>`).join('')}
        </div>
        <p class="note">ⓘ Goles esperados = media de la liga (${fmt(mu, 2)}) × ataque de cada equipo × defensa del rival × casa/fuera (±10%). Ataque y defensa mezclan la temporada (70%) y los últimos 5 partidos (30%). Las probabilidades salen de un modelo de Poisson. No tiene en cuenta lesiones ni alineaciones.</p>
      </div>`;
    }
  }

  // ---- Estadísticas de la temporada
  const chart = games.map((g) => ({ value: g.gf, label: g.date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }),
    tip: `${g.home ? 'vs' : '@'} ${g.opp}|${g.gf}-${g.ga} · ${RES_ES[g.res][1]}|${g.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}` }));
  const statsHtml = `<div class="card"><div class="card-head"><div><h2>📊 Estadísticas de la temporada</h2><div class="sub">${s.n} partidos de ${esc(league.name)}</div></div>
      ${s.streak ? `<span class="chip">Racha: ${s.streak.n} ${RESW[s.streak.res]}${s.unbeaten >= 3 ? ` · ${s.unbeaten} sin perder` : ''}${s.scoring >= 3 ? ` · marcando en ${s.scoring} seguidos` : ''}</span>` : ''}</div>
    <div class="kpis">
      <div class="kpi has-spot">${SPOT}<span>Goles a favor / partido</span><b>${cu(s.gf, 2)}</b><small>Casa ${fmt(s.home.gf, 2)} · Fuera ${fmt(s.away.gf, 2)}</small></div>
      <div class="kpi has-spot">${SPOT}<span>Goles en contra / partido</span><b>${cu(s.ga, 2)}</b><small>Casa ${fmt(s.home.ga, 2)} · Fuera ${fmt(s.away.ga, 2)}</small></div>
      <div class="kpi has-spot">${SPOT}<span>Porterías a cero</span><b>${cu(s.cs * 100, 0, '%')}</b><small>${Math.round(s.cs * s.n)} de ${s.n} partidos</small></div>
      <div class="kpi has-spot">${SPOT}<span>Ambos marcan</span><b>${cu(s.btts * 100, 0, '%')}</b><small>${Math.round(s.btts * s.n)} de ${s.n} partidos</small></div>
      <div class="kpi has-spot">${SPOT}<span>Más de 2,5 goles</span><b>${cu(s.over25 * 100, 0, '%')}</b><small>${Math.round(s.over25 * s.n)} de ${s.n} partidos</small></div>
      <div class="kpi has-spot">${SPOT}<span>Sin marcar</span><b>${cu(s.fts * 100, 0, '%')}</b><small>${Math.round(s.fts * s.n)} de ${s.n} partidos</small></div>
    </div>
    <div class="card-head" style="margin-top:18px"><div><h2>Goles a favor partido a partido</h2><div class="sub">Pasa el ratón por una barra para ver el resultado</div></div></div>
    ${vbars(chart, s.gf)}
    <div class="grid2" style="margin-top:18px">
      <div><div class="card-head"><div><h2>Casa vs fuera</h2><div class="sub">Puntos por partido</div></div></div>
        ${hbars([{ label: 'En casa', sub: `${s.home.n} partidos`, value: s.home.ppg, display: fmt(s.home.ppg, 2) }, { label: 'Fuera', sub: `${s.away.n} partidos`, value: s.away.ppg, display: fmt(s.away.ppg, 2) }], { max: 3 })}</div>
      <div><div class="card-head"><div><h2>Balance</h2><div class="sub">Victorias, empates y derrotas</div></div></div>
        ${hbars(['W', 'D', 'L'].map((r) => ({ label: RES_ES[r][1] + (r === 'W' ? 's' : 's'), value: games.filter((g) => g.res === r).length, display: String(games.filter((g) => g.res === r).length) })), { max: s.n })}</div>
    </div></div>`;

  box.innerHTML = predHtml + statsHtml;
}
