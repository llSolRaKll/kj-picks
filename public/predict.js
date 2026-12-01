/* KJ Picks – Algoritmo de predicción NBA: PUNTOS, REBOTES y ASISTENCIAS
 *
 * Para cada jugador destacado en una estadística se estima su valor en el PRÓXIMO partido:
 *
 *   1. Base ponderada:            40% media de temporada + 35% últimos 10 + 25% últimos 5
 *   2. Ajuste por el rival:       puntos que encaja el rival / media de la liga
 *                                 (puntos: amortiguado al 60% · asistencias: al 35% · rebotes: no se aplica)
 *   3. Ajuste casa/fuera:         su propia media en casa o fuera vs su media global (amortiguado al 50%)
 *   4. Ajuste por minutos:        minutos de los últimos 5 vs su media (amortiguado al 50%)
 *   5. Ajuste por descanso:       back-to-back −3% · 3 o más días de descanso +1%
 *   6. Historial contra el rival: si ya se han enfrentado esta temporada, pesa un 15%
 *
 * El rango probable es la predicción ± 0,84 desviaciones típicas de sus últimos 15 partidos
 * (≈60% de probabilidad si la estadística sigue una distribución normal).
 * Solo se usan partidos de temporada regular con al menos 10 minutos jugados.
 */

const P_MIN_GAMES = 3;
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const stdev = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// Función de distribución normal (aproximación de Abramowitz-Stegun)
function normCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}
async function pool(items, size, fn, onProgress) {
  const out = new Array(items.length); let i = 0, done = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) {
      const k = i++;
      try { out[k] = await fn(items[k]); } catch (e) { out[k] = { error: e }; }
      onProgress?.(++done, items.length);
    }
  }));
  return out;
}

// Ranking de predicciones: se muestran los 10 primeros y "Ver más" despliega el resto
const PRED_TOP = 10;
function moreButton(total, open) {
  if (total <= PRED_TOP) return '';
  return `<div class="more-wrap"><button type="button" class="more-toggle" id="pmore" aria-expanded="${open}">
    ${open ? 'Ver menos ▲' : `Ver más ▼ <span>(${total - PRED_TOP} jugadores más)</span>`}</button></div>`;
}
function bindMoreButton(onToggle) {
  const b = document.getElementById('pmore');
  if (!b) return;
  b.onclick = () => {
    const wasOpen = b.getAttribute('aria-expanded') === 'true';
    onToggle();
    // Al plegar, vuelve al principio del ranking para no quedarse a media página
    if (wasOpen) document.getElementById('pmore')?.closest('.card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}

// Configuración de cada estadística que se puede predecir
const NBA_PRED_STATS = {
  PTS: { name: 'Puntos', icon: '🏀', unit: 'pts', long: 'puntos', prev: 'previstos', leader: 'offensive.avgPoints', mins: [20, 22, 25, 28],
    rivalW: 0.6, sigmaMin: 2.5, cv: [0.22, 0.32] },
  REB: { name: 'Rebotes', icon: '💪', unit: 'reb', long: 'rebotes', prev: 'previstos', leader: 'general.avgRebounds', mins: [8, 9, 10, 12],
    rivalW: 0, sigmaMin: 1.2, cv: [0.25, 0.38] },
  AST: { name: 'Asistencias', icon: '🎯', unit: 'ast', long: 'asistencias', prev: 'previstas', leader: 'offensive.avgAssists', mins: [6, 7, 8, 10],
    rivalW: 0.35, sigmaMin: 1.0, cv: [0.28, 0.4] },
};

async function predictPlayer(league, p, defense, leaguePA) {
  const [gl, sched] = await Promise.all([
    api(`web/common/v3/sports/basketball/nba/athletes/${p.id}/gamelog`),
    getSchedule(league, p.teamId),
  ]);
  const { games } = parseGamelog(gl); // más reciente primero
  let pool_ = games.filter((g) => /regular/i.test(g.phase));
  if (pool_.length < P_MIN_GAMES) pool_ = games.filter((g) => !/pre/i.test(g.phase));
  const played = pool_.filter((g) => (g.vals.MIN ?? 0) >= 10);
  if (played.length < P_MIN_GAMES) return { p, skip: 'Pocos partidos jugados' };

  // Próximo partido
  const next = (sched.events || [])
    .filter((e) => !e.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
  if (!next) return { p, skip: 'Sin partidos programados' };
  const comp = next.competitions[0];
  const me = comp.competitors.find((x) => String(x.id) === String(p.teamId)) || comp.competitors[0];
  const op = comp.competitors.find((x) => x !== me);
  const home = me.homeAway === 'home';
  const live = comp.status?.type?.state === 'in';
  const nextDate = new Date(next.date);
  const oppDef = defense[op.id];

  // Factores comunes a todas las estadísticas
  const mins = played.map((g) => g.vals.MIN);
  const minF = clamp(1 + 0.5 * (mean(mins.slice(0, 5)) / mean(mins) - 1), 0.92, 1.08);
  const minTip = `Últimos 5: ${fmt(mean(mins.slice(0, 5)), 1)} min · temporada: ${fmt(mean(mins), 1)} min`;
  const lastDate = pool_[0]?.date;
  const restDays = lastDate ? Math.round((nextDate - lastDate) / 86400000) : 2;
  const restF = restDays <= 1 ? 0.97 : restDays >= 3 ? 1.01 : 1;

  const predictStat = (key) => {
    const S = NBA_PRED_STATS[key];
    const vals = played.map((g) => g.vals[key] ?? 0);
    const season = mean(vals), l10 = mean(vals.slice(0, 10)), l5 = mean(vals.slice(0, 5));
    const base = 0.4 * season + 0.35 * l10 + 0.25 * l5;
    const factors = [];
    // 2. Rival
    let oppF = 1;
    if (S.rivalW && oppDef?.pa && leaguePA) {
      oppF = clamp(1 + S.rivalW * (oppDef.pa / leaguePA - 1), 0.9, 1.1);
      factors.push({ name: 'Defensa rival', f: oppF, tip: `${oppDef.name} encaja ${fmt(oppDef.pa, 1)} pts/partido (media liga ${fmt(leaguePA, 1)})` });
    }
    // 3. Casa / fuera
    const side = played.filter((g) => (g.atVs === 'vs') === home).map((g) => g.vals[key] ?? 0);
    let haF = home ? 1.015 : 0.985;
    let haTip = `Ventaja genérica de jugar ${home ? 'en casa' : 'fuera'}`;
    if (side.length >= 3 && season > 0) {
      haF = clamp(1 + 0.5 * (mean(side) / season - 1), 0.93, 1.07);
      haTip = `Promedia ${fmt(mean(side), 1)} ${S.long} ${home ? 'en casa' : 'fuera'} (${side.length} partidos)`;
    }
    factors.push({ name: home ? 'En casa' : 'Fuera', f: haF, tip: haTip });
    // 4 y 5. Minutos y descanso
    factors.push({ name: 'Minutos', f: minF, tip: minTip });
    factors.push({ name: restDays <= 1 ? 'Back-to-back' : 'Descanso', f: restF, tip: `${restDays} día(s) desde su último partido` });

    let pred = base * oppF * haF * minF * restF;
    // 6. Historial contra el rival
    const h2h = played.filter((g) => g.opp === op.team?.abbreviation).map((g) => g.vals[key] ?? 0);
    if (h2h.length && pred > 0) {
      const before = pred;
      pred = 0.85 * pred + 0.15 * mean(h2h);
      factors.push({ name: 'Vs. este rival', f: pred / before, tip: `${h2h.length} partido(s) esta temporada: ${fmt(mean(h2h), 1)} ${S.long} de media` });
    }

    const sigma = Math.max(stdev(vals.slice(0, 15)), S.sigmaMin);
    const cv = sigma / Math.max(season, 1);
    const conf = played.length < 6 ? 'Baja' : cv < S.cv[0] ? 'Alta' : cv < S.cv[1] ? 'Media' : 'Baja';
    return {
      pred, low: Math.max(0, pred - 0.84 * sigma), high: pred + 0.84 * sigma, sigma, conf,
      pOverAvg: 1 - normCdf((season - pred) / sigma), season, l5, l10, base, factors,
      recent: played.slice(0, 10).reverse().map((g) => ({ v: g.vals[key] ?? 0,
        tip: `${g.atVs} ${g.oppName}|${g.date ? g.date.toLocaleDateString('es-ES') : ''}|${g.vals[key] ?? 0} ${S.long} · ${fmt(g.vals.MIN, 0)} min` })),
    };
  };

  return {
    p, home, live, nextDate, gamesUsed: played.length, played, restDays,
    opp: { id: String(op.id), name: op.team?.displayName, abbr: op.team?.abbreviation, logo: teamLogo(op.team || {}), record: oppDef?.record },
    stats: { PTS: predictStat('PTS'), REB: predictStat('REB'), AST: predictStat('AST') },
  };
}

// Defensa NBA (puntos encajados por partido) a partir de la clasificación, con caché
let nbaCtxPromise = null;
function nbaContext() {
  nbaCtxPromise ||= api('site/v2/sports/basketball/nba/standings').then((standings) => {
    const defense = {};
    for (const g of standings.children || []) for (const e of g.standings.entries) {
      defense[e.team.id] = { abbr: e.team.abbreviation, pa: getStat(e, 'avgPointsAgainst').v, pf: getStat(e, 'avgPointsFor').v, w: getStat(e, 'wins').v || 0,
        l: getStat(e, 'losses').v || 0, name: e.team.displayName, record: getStat(e, 'overall').d };
    }
    return { defense, leaguePA: mean(Object.values(defense).map((d) => d.pa).filter(Boolean)) };
  }).catch((e) => { nbaCtxPromise = null; throw e; });
  return nbaCtxPromise;
}

// Tarjeta de predicción del próximo partido para la ficha de un jugador NBA
async function playerNbaPrediction(league, a) {
  const { defense, leaguePA } = await nbaContext();
  const r = await predictPlayer(league, { id: a.id, name: a.displayName, team: a.team.abbreviation, teamId: a.team.id, img: a.headshot?.href }, defense, leaguePA);
  if (!r.stats) return '';
  const when = r.live ? 'En juego' : r.nextDate.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }) + ' · ' + r.nextDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const tile = (icon, name, prev, s, unit) => {
    const diff = s.pred - s.season;
    return `<div class="kpi has-spot">${SPOT}<span>${icon} ${esc(name)} ${prev}</span><b>${cu(s.pred, 1)}</b>
      <small><span class="${diff >= 0 ? 'up-t' : 'down-t'}">${diff >= 0 ? '▲' : '▼'} ${fmt(Math.abs(diff), 1)}</span> vs media ${fmt(s.season, 1)}${s.conf ? ' · confianza ' + s.conf.toLowerCase() : ''}</small>
      <small>Rango <span class="pp-p">${fmt(s.low, 0)}–${fmt(s.high, 0)}</span>${s.pOverAvg != null ? ` · supera su media: <span class="pp-p">${fmt(s.pOverAvg * 100, 0)}%</span>` : ''}</small></div>`;
  };
  const P = r.stats.PTS, R = r.stats.REB, A = r.stats.AST;
  const sum = { pred: P.pred + R.pred + A.pred, season: P.season + R.season + A.season };
  const sig = Math.sqrt(P.sigma ** 2 + R.sigma ** 2 + A.sigma ** 2);
  Object.assign(sum, { low: Math.max(0, sum.pred - 0.84 * sig), high: sum.pred + 0.84 * sig, pOverAvg: 1 - normCdf((sum.season - sum.pred) / sig) });
  return `<div class="card pp-card"><div class="card-head"><div><h2>🔮 Predicción para el próximo partido</h2>
      <div class="sub">${r.home ? 'vs' : '@'} <b>${esc(r.opp.name || '')}</b>${r.opp.record ? ` (${esc(r.opp.record)})` : ''} · ${esc(when)}</div></div>
      <a class="more-btn" href="#/nba/predicciones">Ver todas las predicciones</a></div>
    <div class="kpis">${tile('🏀', 'Puntos', 'previstos', P)}${tile('💪', 'Rebotes', 'previstos', R)}${tile('🎯', 'Asistencias', 'previstas', A)}${tile('➕', 'P+R+A', 'previstos', sum)}</div>
    <p class="note">ⓘ Algoritmo KJ Picks: media ponderada de la temporada y la forma reciente, ajustada por la defensa del rival, casa/fuera, minutos, descanso e historial contra el rival. El rango cubre ~60% de los escenarios.</p></div>`;
}

async function renderPredictions(league) {
  const progress = (n, total) => {
    const el = document.getElementById('predProgress');
    if (el) el.innerHTML = `Analizando jugadores… <b>${n}/${total}</b><div class="pbar"><i style="width:${(n / total) * 100}%"></i></div>`;
  };
  app.innerHTML = `<div class="skeleton"><div class="card pred-loading" id="predProgress">Cargando líderes de puntos, rebotes y asistencias…</div>
    <div class="pred-grid">${'<div class="sk" style="height:300px"></div>'.repeat(6)}</div></div>`;

  const keys = Object.keys(NBA_PRED_STATS);
  const [standings, ...leaderLists] = await Promise.all([
    api('site/v2/sports/basketball/nba/standings'),
    ...keys.map((k) => api(`web/common/v3/sports/basketball/nba/statistics/byathlete?limit=50&sort=${NBA_PRED_STATS[k].leader}:desc`)),
  ]);
  // Defensa de cada equipo
  const defense = {};
  for (const g of standings.children || []) for (const e of g.standings.entries) {
    defense[e.team.id] = { pa: getStat(e, 'avgPointsAgainst').v, name: e.team.displayName, record: getStat(e, 'overall').d };
  }
  const leaguePA = mean(Object.values(defense).map((d) => d.pa).filter(Boolean));

  // Jugadores destacados en cualquiera de las tres estadísticas (sin repetir)
  const byId = new Map();
  leaderLists.forEach((d) => d.athletes.forEach((a) => {
    if (byId.has(a.athlete.id) || !a.athlete.teamId) return;
    byId.set(a.athlete.id, {
      id: a.athlete.id, name: a.athlete.displayName, team: a.athlete.teamShortName, teamId: a.athlete.teamId, img: a.athlete.headshot?.href,
      avg: Object.fromEntries(keys.map((k) => [k, statOf(d, a, NBA_PRED_STATS[k].leader) ?? 0])),
    });
  }));
  const players = [...byId.values()].filter((p) => keys.some((k) => p.avg[k] >= NBA_PRED_STATS[k].mins[0]));

  const page = location.hash;
  const results = await pool(players, 6, (p) => predictPlayer(league, p, defense, leaguePA), progress);
  if (location.hash !== page) return;
  const all = results.filter((r) => r && r.stats);
  const state = { stat: 'PTS', min: NBA_PRED_STATS.PTS.mins[0], sort: 'pred' };

  const draw = () => {
    clickHandlers = [];
    const S = NBA_PRED_STATS[state.stat];
    const list = all.filter((r) => r.p.avg[state.stat] >= state.min)
      .map((r) => ({ ...r, ...r.stats[state.stat] }))
      .sort((a, b) => (state.sort === 'pred' ? b.pred - a.pred : state.sort === 'date' ? a.nextDate - b.nextDate : b.pred - b.season - (a.pred - a.season)));
    const skipped = results.filter((r) => r && r.p && !r.stats && r.p.avg[state.stat] >= state.min).map((r) => r.p.name);
    const dateTxt = (r) => (r.live ? 'En juego' : r.nextDate.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + r.nextDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
    const pct = (f) => { const v = (f - 1) * 100; return (v >= 0 ? '+' : '') + fmt(v, 1) + '%'; };

    app.innerHTML = pageHead({ eyebrow: 'Algoritmo KJ Picks', title: `Predicción de ${S.long}`, logo: league.logo,
      sub: `Jugadores que promedian ${state.min}+ ${S.long} · estimación para su próximo partido`,
      controls: field('Estadística', `<div class="seg stat-seg" id="pstat">${keys.map((k) => `<button type="button" data-k="${k}" class="${k === state.stat ? 'on' : ''}">${NBA_PRED_STATS[k].icon} ${NBA_PRED_STATS[k].name}</button>`).join('')}</div>`) +
        field('Promedio mínimo', `<select id="pmin">${S.mins.map((v) => `<option value="${v}" ${v === state.min ? 'selected' : ''}>${v}+ ${S.long}</option>`).join('')}</select>`) +
        field('Ordenar por', `<select id="psort"><option value="pred" ${state.sort === 'pred' ? 'selected' : ''}>${S.name} ${S.prev}</option><option value="diff" ${state.sort === 'diff' ? 'selected' : ''}>Mayor subida vs su media</option><option value="date" ${state.sort === 'date' ? 'selected' : ''}>Fecha del partido</option></select>`) }) +
      `<div class="card"><div class="card-head"><div><h2>${S.icon} ${S.name} ${S.prev} en el próximo partido</h2><div class="sub">${list.length} jugadores · pasa el ratón para ver el rango y el rival</div></div>
        <div class="legend"><span><i style="background:var(--accent)"></i>Predicción</span></div></div>
        ${list.length ? hbars(list.slice(0, state.all ? list.length : PRED_TOP).map((r) => ({ label: r.p.name, sub: `${r.home ? 'vs' : '@'} ${r.opp.abbr}`, img: r.p.img, face: true, value: r.pred, display: fmt(r.pred, 1),
          href: `#/nba/jugador/${r.p.id}`, tip: `${r.p.name} · ${r.p.team}|Predicción: ${fmt(r.pred, 1)} ${S.unit} (rango ${fmt(r.low, 0)}–${fmt(r.high, 0)})|Media temporada: ${fmt(r.season, 1)} · ${r.home ? 'vs' : '@'} ${r.opp.name}|${dateTxt(r)}` }))) : '<div class="empty">Ningún jugador cumple ese mínimo.</div>'}
        ${moreButton(list.length, state.all)}
      </div>
      <div class="pred-grid">${list.map((r) => {
        const diff = r.pred - r.season;
        const maxV = Math.max(...r.recent.map((g) => g.v), r.high, 1);
        return `<article class="pred-card has-spot">${SPOT}
          <header>
            <img class="face" src="${esc(r.p.img || '')}" alt="" ${imgFallback}>
            <div><a href="#/nba/jugador/${r.p.id}"><b>${esc(r.p.name)}</b></a><small>${esc(r.p.team)} · ${fmt(r.season, 1)} ${S.unit}/partido</small></div>
            <span class="conf conf-${r.conf}" data-tip="Confianza ${r.conf}|Según lo regular que es en ${S.long} (desviación ±${fmt(r.sigma, 1)}) y los partidos disponibles (${r.gamesUsed})">${r.conf}</span>
          </header>
          <div class="matchup"><span>${r.home ? 'vs' : '@'}</span><img src="${esc(r.opp.logo)}" alt="" ${imgFallback}><b>${esc(r.opp.name || '')}</b><small>${esc(r.opp.record || '')}</small><em class="${r.live ? 'live' : ''}">${esc(dateTxt(r))}</em></div>
          <div class="pred-main">
            <div><span class="pred-num">${cu(r.pred, 1)}</span><span class="pred-unit">${S.unit}</span></div>
            <div class="pred-side">
              <div class="delta ${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '▲' : '▼'} ${fmt(Math.abs(diff), 1)} vs su media</div>
              <div class="sub">Rango probable <b>${fmt(r.low, 0)}–${fmt(r.high, 0)}</b></div>
              <div class="sub">Prob. de superar su media <b>${fmt(r.pOverAvg * 100, 0)}%</b></div>
            </div>
          </div>
          <div class="spark-wrap">
            <div class="spark-title"><span>Últimos ${r.recent.length} partidos · ${S.long}</span><span>— — predicción</span></div>
            <div class="spark">
              ${r.recent.map((g) => `<i class="${g.v >= r.pred ? 'hi' : ''}" style="height:${(g.v / maxV) * 100}%" data-tip="${esc(g.tip)}"><b>${fmt(g.v, 0)}</b></i>`).join('')}
              <div class="spark-band" style="bottom:${(r.low / maxV) * 100}%;height:${((r.high - r.low) / maxV) * 100}%"></div>
              <div class="spark-line" style="bottom:${(r.pred / maxV) * 100}%"></div>
            </div>
          </div>
          <div class="factors">
            <span class="factor neutral" data-tip="Base ponderada|40% temporada (${fmt(r.season, 1)}) + 35% últimos 10 (${fmt(r.l10, 1)}) + 25% últimos 5 (${fmt(r.l5, 1)})">Base ${fmt(r.base, 1)}</span>
            ${r.factors.map((f) => `<span class="factor ${Math.abs(f.f - 1) < 0.005 ? 'neutral' : f.f > 1 ? 'up' : 'down'}" data-tip="${esc(f.name)} ${pct(f.f)}|${esc(f.tip)}">${esc(f.name)} ${pct(f.f)}</span>`).join('')}
          </div>
        </article>`;
      }).join('')}</div>
      <div class="card method">
        <h2>¿Cómo funciona el algoritmo?</h2>
        <ol>
          <li><b>Base:</b> 40% media de la temporada + 35% últimos 10 partidos + 25% últimos 5 (pesa más la forma reciente).</li>
          <li><b>Rival:</b> se compara lo que encaja el rival con la media de la liga (${fmt(leaguePA, 1)} pts). Afecta sobre todo a los puntos (60%) y algo a las asistencias (35%: si el rival encaja más, hay más canastas que asistir). En rebotes no se aplica, porque ESPN no da los rebotes que concede cada equipo.</li>
          <li><b>Casa o fuera:</b> usa la diferencia real del jugador en esa estadística jugando en casa y fuera, reducida a la mitad.</li>
          <li><b>Minutos:</b> si en los últimos 5 partidos juega más (o menos) minutos que su media, la predicción se ajusta.</li>
          <li><b>Descanso:</b> jugar dos días seguidos (back-to-back) resta un 3%; tres o más días de descanso suman un 1%.</li>
          <li><b>Historial contra el rival:</b> si ya se han enfrentado esta temporada, ese promedio pesa un 15%.</li>
        </ol>
        <p class="note">ⓘ El rango probable cubre ~60% de los escenarios según la variabilidad de sus últimos 15 partidos. Solo cuentan partidos de temporada regular con 10+ minutos. No tiene en cuenta lesiones ni rotaciones de última hora: es una estimación estadística, no una garantía.${skipped.length ? ` Sin predicción (sin partido próximo o pocos datos): ${skipped.map(esc).join(', ')}.` : ''}</p>
      </div>`;
    document.querySelectorAll('#pstat button').forEach((b) => { b.onclick = () => {
      if (b.dataset.k === state.stat) return;
      state.stat = b.dataset.k; state.min = NBA_PRED_STATS[state.stat].mins[0]; state.all = false; draw();
    }; });
    document.getElementById('pmin').onchange = (e) => { state.min = +e.target.value; draw(); };
    document.getElementById('psort').onchange = (e) => { state.sort = e.target.value; draw(); };
    bindMoreButton(() => { state.all = !state.all; draw(); });
  };
  draw();
}
