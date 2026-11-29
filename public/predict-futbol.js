/* KJ Picks – Fútbol: predicción de TIROS A PUERTA de los máximos goleadores
 *
 *   1. Base ponderada:        40% media temporada + 35% últimos 10 + 25% últimos 5 (tiros a puerta)
 *   2. Defensa del rival:     goles que encaja por partido / media de la liga (amortiguado al 50%)
 *   3. Casa / fuera:          su propia media en casa o fuera vs su media (amortiguado al 50%)
 *   4. Volumen de tiro:       tiros totales de los últimos 5 vs su media (amortiguado al 30%)
 *   5. Descanso:              ≤3 días (semana con partido entre semana) −3% · ≥7 días +2%
 *   6. Historial vs. rival:   si ya se han enfrentado esta temporada, pesa un 15%
 *
 * Las probabilidades (1+, 2+, 3+ tiros a puerta) salen de una distribución de Poisson con λ = predicción.
 * Usa las utilidades de predict.js (mean, stdev, clamp, pool) y de app.js (api, parseGamelog…).
 */
const poissonAtLeast = (lambda, k) => {
  let p = 0, term = Math.exp(-lambda);
  for (let i = 0; i < k; i++) { p += term; term *= lambda / (i + 1); }
  return 1 - p;
};

// En fútbol el calendario normal solo trae partidos jugados; los próximos vienen con ?fixture=true
const fixtureCache = new Map();
function getFixtures(league, teamId) {
  const key = league.slug + ':' + teamId;
  if (!fixtureCache.has(key)) {
    fixtureCache.set(key, api(`site/site/v2/sports/soccer/${league.slug}/teams/${teamId}/schedule?fixture=true`)
      .catch((e) => { fixtureCache.delete(key); throw e; }));
  }
  return fixtureCache.get(key);
}

async function predictScorer(league, p, defense, leagueGA) {
  const [gl, sched] = await Promise.all([
    api(`web/common/v3/sports/soccer/${league.slug}/athletes/${p.id}/gamelog`),
    getFixtures(league, p.teamId),
  ]);
  const { games } = parseGamelog(gl); // más reciente primero
  if (games.length < P_MIN_GAMES || !('SOG' in games[0].vals)) return { p, skip: true };
  const sog = games.map((g) => g.vals.SOG);
  const shots = games.map((g) => g.vals.SHOT ?? 0);
  const season = mean(sog), l10 = mean(sog.slice(0, 10)), l5 = mean(sog.slice(0, 5));
  const base = 0.4 * season + 0.35 * l10 + 0.25 * l5;

  const next = (sched.events || [])
    .filter((e) => !e.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
  if (!next) return { p, skip: true };
  const comp = next.competitions[0];
  const me = comp.competitors.find((x) => String(x.id) === String(p.teamId)) || comp.competitors[0];
  const op = comp.competitors.find((x) => x !== me);
  const home = me.homeAway === 'home';
  const nextDate = new Date(next.date);
  const factors = [];

  // 2. Defensa rival (goles encajados por partido)
  const od = defense[op.id];
  let oppF = 1;
  if (od?.ga != null && leagueGA) {
    oppF = clamp(1 + 0.5 * (od.ga / leagueGA - 1), 0.85, 1.15);
    factors.push({ name: 'Defensa rival', f: oppF, tip: `${od.name} encaja ${fmt(od.ga, 2)} goles/partido (media liga ${fmt(leagueGA, 2)}) · ${od.rank}º en la tabla` });
  }
  // 3. Casa / fuera
  const side = games.filter((g) => (g.atVs === 'vs') === home).map((g) => g.vals.SOG);
  let haF = home ? 1.04 : 0.96;
  let haTip = `Ventaja genérica de jugar ${home ? 'en casa' : 'fuera'}`;
  if (side.length >= 3 && season > 0) {
    haF = clamp(1 + 0.5 * (mean(side) / season - 1), 0.88, 1.12);
    haTip = `Promedia ${fmt(mean(side), 2)} tiros a puerta ${home ? 'en casa' : 'fuera'} (${side.length} partidos)`;
  }
  factors.push({ name: home ? 'En casa' : 'Fuera', f: haF, tip: haTip });
  // 4. Volumen de tiro reciente
  const volF = mean(shots) > 0 ? clamp(1 + 0.3 * (mean(shots.slice(0, 5)) / mean(shots) - 1), 0.9, 1.1) : 1;
  factors.push({ name: 'Volumen de tiro', f: volF, tip: `Tiros totales últimos 5: ${fmt(mean(shots.slice(0, 5)), 1)}/partido · temporada: ${fmt(mean(shots), 1)}` });
  // 5. Descanso
  const restDays = games[0]?.date ? Math.round((nextDate - games[0].date) / 86400000) : 5;
  const restF = restDays <= 3 ? 0.97 : restDays >= 7 ? 1.02 : 1;
  factors.push({ name: restDays <= 3 ? 'Poco descanso' : 'Descanso', f: restF, tip: `${restDays} día(s) desde su último partido de liga` });

  let pred = base * oppF * haF * volF * restF;
  // 6. Historial contra el rival
  const h2h = games.filter((g) => g.opp === op.team?.abbreviation).map((g) => g.vals.SOG);
  if (h2h.length) {
    const before = pred;
    pred = 0.85 * pred + 0.15 * mean(h2h);
    factors.push({ name: 'Vs. este rival', f: before ? pred / before : 1, tip: `${h2h.length} partido(s) esta temporada: ${fmt(mean(h2h), 2)} tiros a puerta de media` });
  }

  const cv = stdev(sog) / Math.max(season, 0.3);
  const conf = games.length < 6 ? 'Baja' : cv < 0.6 ? 'Alta' : cv < 0.9 ? 'Media' : 'Baja';
  const tot = (k) => games.reduce((s, g) => s + (g.vals[k] ?? 0), 0);
  const last5 = games.slice(0, 5);

  return {
    p, pred, conf, season, l5, l10, base, factors, home, nextDate, gamesUsed: games.length,
    p1: poissonAtLeast(pred, 1), p2: poissonAtLeast(pred, 2), p3: poissonAtLeast(pred, 3),
    accuracy: tot('SHOT') ? tot('SOG') / tot('SHOT') : null, conversion: tot('SOG') ? tot('G') / tot('SOG') : null,
    goals: p.goals,
    opp: { name: op.team?.displayName, abbr: op.team?.abbreviation, logo: teamLogo(op.team || {}), rank: od?.rank },
    last5, hit1: last5.filter((g) => g.vals.SOG >= 1).length, hit2: last5.filter((g) => g.vals.SOG >= 2).length,
  };
}

async function renderSoccerPredictions(league) {
  const progress = (n, total) => {
    const el = document.getElementById('predProgress');
    if (el) el.innerHTML = `Analizando goleadores… <b>${n}/${total}</b><div class="pbar"><i style="width:${(n / total) * 100}%"></i></div>`;
  };
  app.innerHTML = `<div class="skeleton"><div class="card pred-loading" id="predProgress">Cargando máximos goleadores…</div>
    <div class="pred-grid">${'<div class="sk" style="height:340px"></div>'.repeat(6)}</div></div>`;

  const [stats, standings] = await Promise.all([
    api(`site/site/v2/sports/soccer/${league.slug}/statistics`),
    api(`site/v2/sports/soccer/${league.slug}/standings`),
  ]);
  const defense = {};
  for (const g of (standings.children?.length ? standings.children : [standings])) {
    for (const e of g.standings?.entries || []) {
      const gp = getStat(e, 'gamesPlayed').v;
      defense[e.team.id] = { ga: gp ? getStat(e, 'pointsAgainst').v / gp : null, name: e.team.displayName, rank: getStat(e, 'rank').v };
    }
  }
  const leagueGA = mean(Object.values(defense).map((d) => d.ga).filter((x) => x != null));
  const scorers = (stats.stats.find((s) => s.name === 'goalsLeaders')?.leaders || []).slice(0, 15).map((l) => ({
    id: l.athlete.id, name: l.athlete.displayName, team: l.athlete.team?.displayName || '',
    teamId: l.athlete.team?.id, teamLogo: teamLogo(l.athlete.team || {}), goals: l.value,
  })).filter((p) => p.teamId);

  const page = location.hash;
  const results = await pool(scorers, 6, (p) => predictScorer(league, p, defense, leagueGA), progress);
  if (location.hash !== page) return;
  const all = results.filter((r) => r && r.pred != null);
  const skipped = results.filter((r) => r && r.p && r.pred == null).map((r) => r.p.name);
  const state = { sort: 'pred' };
  const pctTxt = (x) => fmt(x * 100, 0) + '%';
  const fpct = (f) => { const v = (f - 1) * 100; return (v >= 0 ? '+' : '') + fmt(v, 1) + '%'; };
  const RES_SHORT = { W: ['V', 'W'], L: ['D', 'L'], T: ['E', 'D'], D: ['E', 'D'] };

  const draw = () => {
    clickHandlers = [];
    const list = [...all].sort((a, b) => (state.sort === 'pred' ? b.pred - a.pred : state.sort === 'p2' ? b.p2 - a.p2 : state.sort === 'goals' ? b.goals - a.goals : a.nextDate - b.nextDate));
    const dateTxt = (r) => r.nextDate.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + r.nextDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const initials = (n) => n.split(' ').map((x) => x[0]).slice(0, 2).join('');

    app.innerHTML = pageHead({ eyebrow: 'Algoritmo KJ Picks', title: 'Predicción de tiros a puerta', logo: league.logo,
      sub: `${league.name} · los ${all.length} máximos goleadores · estimación para su próximo partido de liga`,
      controls: field('Ordenar por', `<select id="psort">
        <option value="pred" ${state.sort === 'pred' ? 'selected' : ''}>Tiros a puerta previstos</option>
        <option value="p2" ${state.sort === 'p2' ? 'selected' : ''}>Prob. de 2+ tiros a puerta</option>
        <option value="goals" ${state.sort === 'goals' ? 'selected' : ''}>Goles en la liga</option>
        <option value="date" ${state.sort === 'date' ? 'selected' : ''}>Fecha del partido</option></select>`) }) +
      `<div class="card"><div class="card-head"><div><h2>Tiros a puerta previstos en el próximo partido</h2><div class="sub">Pasa el ratón para ver las probabilidades y el rival</div></div></div>
        ${hbars(list.slice(0, state.all ? list.length : PRED_TOP).map((r) => ({ label: r.p.name, sub: `${r.home ? 'vs' : '@'} ${r.opp.abbr}`, img: r.p.teamLogo, value: r.pred, display: fmt(r.pred, 2),
          href: `#/${league.slug}/jugador/${r.p.id}`, tip: `${r.p.name} · ${r.p.team}|Previsión: ${fmt(r.pred, 2)} tiros a puerta|1+: ${pctTxt(r.p1)} · 2+: ${pctTxt(r.p2)} · 3+: ${pctTxt(r.p3)}|${r.home ? 'vs' : '@'} ${r.opp.name} · ${dateTxt(r)}` })))}
        ${moreButton(list.length, state.all)}
      </div>
      <div class="pred-grid">${list.map((r) => {
        const maxV = Math.max(...r.last5.map((g) => g.vals.SOG), r.pred, 1);
        return `<article class="pred-card has-spot">${SPOT}
          <header>
            <span class="avatar face">${esc(initials(r.p.name))}</span>
            <div><a href="#/${league.slug}/jugador/${r.p.id}"><b>${esc(r.p.name)}</b></a><small>${esc(r.p.team)} · ${r.goals} goles · ${fmt(r.season, 2)} TaP/partido</small></div>
            <span class="conf conf-${r.conf}" data-tip="Confianza ${r.conf}|Según lo regular que es en tiros a puerta y los partidos disponibles (${r.gamesUsed})">${r.conf}</span>
          </header>
          <div class="matchup"><span>${r.home ? 'vs' : '@'}</span><img src="${esc(r.opp.logo)}" alt="" ${imgFallback}><b>${esc(r.opp.name || '')}</b>${r.opp.rank ? `<small>${r.opp.rank}º</small>` : ''}<em>${esc(dateTxt(r))}</em></div>
          <div class="pred-main"><div><span class="pred-num">${cu(r.pred, 2)}</span><span class="pred-unit">tiros a puerta</span></div></div>
          <div class="probs">
            ${[['1+', r.p1], ['2+', r.p2], ['3+', r.p3]].map(([k, v]) => `<div data-tip="Probabilidad de ${k} tiros a puerta|${pctTxt(v)} (modelo de Poisson)"><span>${k} TIROS A PUERTA</span><b>${pctTxt(v)}</b><div class="pbar"><i style="width:${v * 100}%"></i></div></div>`).join('')}
          </div>
          <div class="l5">
            <div class="spark-title"><span>Últimos 5 partidos</span><span>≥1 TaP en ${r.hit1}/5 · ≥2 en ${r.hit2}/5</span></div>
            <table class="l5-table"><thead><tr><th class="l">Rival</th><th>Res.</th><th class="hl">Tiros a puerta</th><th>Tiros</th><th>Goles</th></tr></thead><tbody>
              ${r.last5.map((g) => { const [rl, rc] = RES_SHORT[g.result] || ['', '']; return `<tr>
                <td class="l"><span class="team-cell">${g.oppLogo ? `<img src="${esc(g.oppLogo)}" alt="" ${imgFallback}>` : ''}<span class="muted-s">${esc(g.atVs)}</span>${esc(g.opp)}<span class="muted-s">${g.date ? g.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : ''}</span></span></td>
                <td>${rl ? `<span class="badge ${rc}" data-tip="${esc(g.score)}">${rl}</span>` : ''}</td>
                <td class="hl"><span class="tap"><span class="tap-bar"><i style="width:${(g.vals.SOG / maxV) * 100}%"></i></span><b>${fmt(g.vals.SOG, 0)}</b></span></td>
                <td>${fmt(g.vals.SHOT, 0)}</td><td>${g.vals.G ? '⚽'.repeat(Math.min(g.vals.G, 3)) : '0'}</td></tr>`; }).join('')}
            </tbody></table>
            <div class="sub" style="margin-top:8px">Precisión: <b>${r.accuracy == null ? '–' : pctTxt(r.accuracy)}</b> de sus tiros van a puerta · Conversión: <b>${r.conversion == null ? '–' : pctTxt(r.conversion)}</b> de sus tiros a puerta acaban en gol</div>
          </div>
          <div class="factors">
            <span class="factor neutral" data-tip="Base ponderada|40% temporada (${fmt(r.season, 2)}) + 35% últimos 10 (${fmt(r.l10, 2)}) + 25% últimos 5 (${fmt(r.l5, 2)})">Base ${fmt(r.base, 2)}</span>
            ${r.factors.map((f) => `<span class="factor ${Math.abs(f.f - 1) < 0.005 ? 'neutral' : f.f > 1 ? 'up' : 'down'}" data-tip="${esc(f.name)} ${fpct(f.f)}|${esc(f.tip)}">${esc(f.name)} ${fpct(f.f)}</span>`).join('')}
          </div>
        </article>`;
      }).join('')}</div>
      <div class="card method">
        <h2>¿Cómo funciona el algoritmo?</h2>
        <ol>
          <li><b>Base:</b> 40% media de tiros a puerta de la temporada + 35% últimos 10 partidos + 25% últimos 5.</li>
          <li><b>Defensa del rival:</b> goles que encaja por partido comparados con la media de la liga (${fmt(leagueGA, 2)}). Contra defensas débiles se esperan más tiros a puerta.</li>
          <li><b>Casa o fuera:</b> usa su diferencia real jugando en casa y fuera, reducida a la mitad.</li>
          <li><b>Volumen de tiro:</b> si en los últimos 5 partidos tira más (o menos) de lo habitual, se ajusta.</li>
          <li><b>Descanso:</b> 3 días o menos desde su último partido resta un 3%; una semana o más suma un 2%.</li>
          <li><b>Historial contra el rival:</b> si ya se han enfrentado esta temporada, ese dato pesa un 15%.</li>
          <li><b>Probabilidades:</b> la previsión se usa como media de una distribución de Poisson para calcular la probabilidad de 1, 2 o 3+ tiros a puerta.</li>
        </ol>
        <p class="note">ⓘ Solo usa partidos de liga. ESPN no da minutos jugados en fútbol, así que también cuentan los partidos en que salió desde el banquillo. No tiene en cuenta lesiones, rotaciones ni alineaciones: es una estimación estadística, no una garantía.${skipped.length ? ` Sin predicción (sin próximo partido o pocos datos): ${skipped.map(esc).join(', ')}.` : ''}</p>
      </div>`;
    document.getElementById('psort').onchange = (e) => { state.sort = e.target.value; draw(); };
    bindMoreButton(() => { state.all = !state.all; draw(); });
  };
  draw();
}
