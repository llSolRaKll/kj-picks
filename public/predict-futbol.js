/* KJ Picks – Fútbol: predicción de TIROS A PUERTA, TIROS, GOLES y ASISTENCIAS
 * para los máximos goleadores y asistentes de cada liga en su próximo partido.
 *
 *   1. Base ponderada:        40% media temporada + 35% últimos 10 + 25% últimos 5
 *   2. Defensa del rival:     goles que encaja por partido / media de la liga
 *                             (goles 70% · tiros a puerta y asistencias 50% · tiros 40%)
 *   3. Casa / fuera:          su propia media en casa o fuera vs su media (amortiguado al 50%)
 *   4. Tendencia de tiro:     tiros (o tiros a puerta, para los goles) de los últimos 5 vs su media
 *   5. Descanso:              ≤3 días (semana con partido entre semana) −3% · ≥7 días +2%
 *   6. Historial vs. rival:   si ya se han enfrentado esta temporada, pesa un 15%
 *
 * Las probabilidades (1+, 2+, 3+…) salen de una distribución de Poisson con λ = predicción.
 * Usa las utilidades de predict.js (mean, stdev, clamp, pool) y de app.js (api, parseGamelog…).
 */
const poissonAtLeast = (lambda, k) => {
  let p = 0, term = Math.exp(-lambda);
  for (let i = 0; i < k; i++) { p += term; term *= lambda / (i + 1); }
  return 1 - p;
};

const SOC_PRED_STATS = {
  SOG: { name: 'Tiros a puerta', icon: '🎯', unit: 'tiros a puerta', short: 'TaP', prev: 'previstos', rivalW: 0.5, lines: [1, 2, 3], trend: 'SHOT' },
  SHOT: { name: 'Tiros', icon: '💥', unit: 'tiros', short: 'tiros', prev: 'previstos', rivalW: 0.4, lines: [2, 3, 4], trend: null },
  G: { name: 'Goles', icon: '⚽', unit: 'goles', short: 'goles', prev: 'previstos', rivalW: 0.7, lines: [1, 2, 3], trend: 'SOG' },
  A: { name: 'Asistencias', icon: '🅰️', unit: 'asistencias', short: 'asist.', prev: 'previstas', rivalW: 0.5, lines: [1, 2, 3], trend: null },
};
const LINE_NAME = { G: { 1: 'Marca gol', 2: 'Doblete', 3: 'Hat-trick' } };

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

// Predicción de una estadística concreta a partir de sus partidos (más reciente primero)
function predictSoccerStat(key, games, ctx) {
  const S = SOC_PRED_STATS[key];
  const vals = games.map((g) => g.vals[key] ?? 0);
  const season = mean(vals), l10 = mean(vals.slice(0, 10)), l5 = mean(vals.slice(0, 5));
  const base = 0.4 * season + 0.35 * l10 + 0.25 * l5;
  const factors = [];
  const { od, leagueGA, home, restDays, oppAbbr } = ctx;

  let oppF = 1;
  if (od?.ga != null && leagueGA) {
    oppF = clamp(1 + S.rivalW * (od.ga / leagueGA - 1), 0.82, 1.2);
    factors.push({ name: 'Defensa rival', f: oppF, tip: `${od.name} encaja ${fmt(od.ga, 2)} goles/partido (media liga ${fmt(leagueGA, 2)}) · ${od.rank}º en la tabla` });
  }
  const side = games.filter((g) => (g.atVs === 'vs') === home).map((g) => g.vals[key] ?? 0);
  let haF = home ? 1.04 : 0.96;
  let haTip = `Ventaja genérica de jugar ${home ? 'en casa' : 'fuera'}`;
  if (side.length >= 3 && season > 0) {
    haF = clamp(1 + 0.5 * (mean(side) / season - 1), 0.88, 1.12);
    haTip = `Promedia ${fmt(mean(side), 2)} ${S.unit} ${home ? 'en casa' : 'fuera'} (${side.length} partidos)`;
  }
  factors.push({ name: home ? 'En casa' : 'Fuera', f: haF, tip: haTip });

  let volF = 1;
  if (S.trend) {
    const t = games.map((g) => g.vals[S.trend] ?? 0);
    const T = SOC_PRED_STATS[S.trend];
    if (mean(t) > 0) volF = clamp(1 + 0.3 * (mean(t.slice(0, 5)) / mean(t) - 1), 0.9, 1.1);
    factors.push({ name: `Tendencia ${T.short}`, f: volF, tip: `${T.name} últimos 5: ${fmt(mean(t.slice(0, 5)), 1)}/partido · temporada: ${fmt(mean(t), 1)}` });
  }
  const restF = restDays <= 3 ? 0.97 : restDays >= 7 ? 1.02 : 1;
  factors.push({ name: restDays <= 3 ? 'Poco descanso' : 'Descanso', f: restF, tip: `${restDays} día(s) desde su último partido de liga` });

  let pred = base * oppF * haF * volF * restF;
  const h2h = games.filter((g) => g.opp === oppAbbr).map((g) => g.vals[key] ?? 0);
  if (h2h.length) {
    const before = pred;
    pred = 0.85 * pred + 0.15 * mean(h2h);
    factors.push({ name: 'Vs. este rival', f: before ? pred / before : 1, tip: `${h2h.length} partido(s) esta temporada: ${fmt(mean(h2h), 2)} ${S.unit} de media` });
  }
  // Confianza: dispersión (varianza / media). En una Poisson pura vale 1; cuanto más alta, más irregular.
  const disp = season > 0 ? stdev(vals) ** 2 / season : 9;
  const conf = games.length < 6 || season === 0 ? 'Baja' : disp < 1.15 ? 'Alta' : disp < 1.7 ? 'Media' : 'Baja';
  const last5 = games.slice(0, 5).map((g) => g.vals[key] ?? 0);
  return {
    pred, season, l5, l10, base, factors, conf, disp,
    probs: S.lines.map((k) => ({ k, p: poissonAtLeast(pred, k), hits: last5.filter((v) => v >= k).length })),
    pAvg: poissonAtLeast(pred, Math.max(1, Math.ceil(season))),
  };
}

// Defensa de cada equipo (goles encajados por partido) y media de la liga, a partir de la clasificación
const ctxCache = new Map();
function soccerContext(league) {
  if (!ctxCache.has(league.slug)) {
    ctxCache.set(league.slug, api(`site/v2/sports/soccer/${league.slug}/standings`).then((standings) => {
      const defense = {};
      for (const g of (standings.children?.length ? standings.children : [standings])) {
        for (const e of g.standings?.entries || []) {
          const gp = getStat(e, 'gamesPlayed').v;
          defense[e.team.id] = { ga: gp ? getStat(e, 'pointsAgainst').v / gp : null, gf: gp ? getStat(e, 'pointsFor').v / gp : null, gp, name: e.team.displayName, rank: getStat(e, 'rank').v };
        }
      }
      return { defense, leagueGA: mean(Object.values(defense).map((d) => d.ga).filter((x) => x != null)) };
    }).catch((e) => { ctxCache.delete(league.slug); throw e; }));
  }
  return ctxCache.get(league.slug);
}

// Tarjeta de predicción del próximo partido para la ficha de un jugador de fútbol
async function playerSoccerPrediction(league, a) {
  const { defense, leagueGA } = await soccerContext(league);
  const r = await predictScorer(league, { id: a.id, name: a.displayName, team: a.team.displayName, teamId: a.team.id, teamLogo: teamLogo(a.team) }, defense, leagueGA);
  if (!r.stats) return '';
  const pctTxt = (x) => fmt(x * 100, 0) + '%';
  const when = r.nextDate.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }) + ' · ' + r.nextDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const tiles = Object.entries(SOC_PRED_STATS).map(([k, S]) => {
    const s = r.stats[k];
    const ln = (x) => LINE_NAME[k]?.[x] || `${x}+`;
    const diff = s.pred - s.season;
    return `<div class="kpi has-spot">${SPOT}<span>${S.icon} ${esc(S.name)} ${S.prev}</span><b>${cu(s.pred, 2)}</b>
      <small><span class="${diff >= 0 ? 'up-t' : 'down-t'}">${diff >= 0 ? '▲' : '▼'} ${fmt(Math.abs(diff), 2)}</span> vs media ${fmt(s.season, 2)} · confianza ${s.conf.toLowerCase()}</small>
      <small>${s.probs.slice(0, 2).map((x) => `${esc(ln(x.k))}: <span class="pp-p">${pctTxt(x.p)}</span>`).join(' · ')}</small></div>`;
  }).join('');
  return `<div class="card pp-card"><div class="card-head"><div><h2>🔮 Predicción para el próximo partido</h2>
      <div class="sub">${r.home ? 'vs' : '@'} <b>${esc(r.opp.name || '')}</b>${r.opp.rank ? ` (${r.opp.rank}º)` : ''} · ${esc(when)}</div></div>
      <a class="more-btn" href="#/${league.slug}/predicciones">Ver todas las predicciones</a></div>
    <div class="kpis">${tiles}</div>
    <p class="note">ⓘ Algoritmo KJ Picks: media ponderada de la temporada y la forma reciente, ajustada por la defensa del rival, casa/fuera, descanso e historial contra el rival. Probabilidades con un modelo de Poisson.${league.zones === 'ucl' ? ' En la Champions, la forma es la de su liga nacional (ESPN no da sus partidos de Champions uno a uno).' : ''}</p></div>`;
}

async function predictScorer(league, p, defense, leagueGA) {
  const [gl, sched] = await Promise.all([
    api(`web/common/v3/sports/soccer/${league.slug}/athletes/${p.id}/gamelog`),
    getFixtures(league, p.teamId),
  ]);
  const { games } = parseGamelog(gl); // más reciente primero
  if (games.length < P_MIN_GAMES || !('SOG' in games[0].vals)) return { p, skip: true };

  const next = (sched.events || [])
    .filter((e) => !e.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
  if (!next) return { p, skip: true };
  const comp = next.competitions[0];
  const me = comp.competitors.find((x) => String(x.id) === String(p.teamId)) || comp.competitors[0];
  const op = comp.competitors.find((x) => x !== me);
  const home = me.homeAway === 'home';
  const nextDate = new Date(next.date);
  const od = defense[op.id];
  const restDays = games[0]?.date ? Math.round((nextDate - games[0].date) / 86400000) : 5;
  const ctx = { od, leagueGA, home, restDays, oppAbbr: op.team?.abbreviation };

  const stats = {};
  for (const k of Object.keys(SOC_PRED_STATS)) stats[k] = predictSoccerStat(k, games, ctx);
  const tot = (k) => games.reduce((s, g) => s + (g.vals[k] ?? 0), 0);

  return {
    p, stats, home, nextDate, gamesUsed: games.length,
    goals: tot('G'), assists: tot('A'),
    accuracy: tot('SHOT') ? tot('SOG') / tot('SHOT') : null, conversion: tot('SOG') ? tot('G') / tot('SOG') : null,
    opp: { name: op.team?.displayName, abbr: op.team?.abbreviation, logo: teamLogo(op.team || {}), rank: od?.rank },
    recent: games.slice(0, 10).reverse(), last5: games.slice(0, 5),
  };
}

async function renderSoccerPredictions(league) {
  const progress = (n, total) => {
    const el = document.getElementById('predProgress');
    if (el) el.innerHTML = `Analizando goleadores y asistentes… <b>${n}/${total}</b><div class="pbar"><i style="width:${(n / total) * 100}%"></i></div>`;
  };
  app.innerHTML = `<div class="skeleton"><div class="card pred-loading" id="predProgress">Cargando máximos goleadores y asistentes…</div>
    <div class="pred-grid">${'<div class="sk" style="height:340px"></div>'.repeat(6)}</div></div>`;

  const [stats, { defense, leagueGA }] = await Promise.all([
    api(`site/site/v2/sports/soccer/${league.slug}/statistics`),
    soccerContext(league),
  ]);
  const toP = (l) => ({ id: l.athlete.id, name: l.athlete.displayName, team: l.athlete.team?.displayName || '',
    teamId: l.athlete.team?.id, teamLogo: teamLogo(l.athlete.team || {}) });
  const byId = new Map();
  const leadersOf = (name, n) => (stats.stats.find((s) => s.name === name)?.leaders || []).slice(0, n);
  for (const l of [...leadersOf('goalsLeaders', 15), ...leadersOf('assistsLeaders', 10)]) {
    if (l.athlete?.team?.id && !byId.has(l.athlete.id)) byId.set(l.athlete.id, toP(l));
  }
  const players = [...byId.values()];

  const page = location.hash;
  const results = await pool(players, 6, (p) => predictScorer(league, p, defense, leagueGA), progress);
  if (location.hash !== page) return;
  const all = results.filter((r) => r && r.stats);
  const skipped = results.filter((r) => r && r.p && !r.stats).map((r) => r.p.name);
  const state = { stat: 'SOG', sort: 'pred', all: false };
  const pctTxt = (x) => fmt(x * 100, 0) + '%';
  const fpct = (f) => { const v = (f - 1) * 100; return (v >= 0 ? '+' : '') + fmt(v, 1) + '%'; };
  const RES_SHORT = { W: ['V', 'W'], L: ['D', 'L'], T: ['E', 'D'], D: ['E', 'D'] };
  const dateTxt = (r) => r.nextDate.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + r.nextDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const initials = (n) => n.split(' ').map((x) => x[0]).slice(0, 2).join('');

  const draw = () => {
    clickHandlers = [];
    const K = state.stat, S = SOC_PRED_STATS[K];
    const lineName = (k) => LINE_NAME[K]?.[k] || `${k}+ ${S.short}`;
    const st = (r) => r.stats[K];
    const list = [...all].sort((a, b) => (state.sort === 'pred' ? st(b).pred - st(a).pred
      : state.sort === 'p2' ? st(b).probs[1].p - st(a).probs[1].p
      : state.sort === 'diff' ? (st(b).pred - st(b).season) - (st(a).pred - st(a).season)
      : a.nextDate - b.nextDate));

    app.innerHTML = pageHead({ eyebrow: 'Algoritmo KJ Picks', title: `Predicción de ${S.unit}`, logo: league.logo,
      sub: `${league.name} · ${all.length} máximos goleadores y asistentes · estimación para su próximo partido ${league.zones === 'ucl' ? 'de Champions' : 'de liga'}`,
      controls: field('Estadística', `<div class="seg stat-seg" id="pstat">${Object.keys(SOC_PRED_STATS).map((k) => `<button type="button" data-k="${k}" class="${k === K ? 'on' : ''}">${SOC_PRED_STATS[k].icon} ${SOC_PRED_STATS[k].name}</button>`).join('')}</div>`) +
        field('Ordenar por', `<select id="psort">
        <option value="pred" ${state.sort === 'pred' ? 'selected' : ''}>${S.name} ${S.prev}</option>
        <option value="p2" ${state.sort === 'p2' ? 'selected' : ''}>Prob. de ${lineName(S.lines[1])}</option>
        <option value="diff" ${state.sort === 'diff' ? 'selected' : ''}>Mayor subida vs su media</option>
        <option value="date" ${state.sort === 'date' ? 'selected' : ''}>Fecha del partido</option></select>`) }) +
      `<div class="card"><div class="card-head"><div><h2>${S.icon} ${S.name} ${S.prev} en el próximo partido</h2><div class="sub">Pasa el ratón para ver las probabilidades y el rival</div></div></div>
        ${hbars(list.slice(0, state.all ? list.length : PRED_TOP).map((r) => ({ label: r.p.name, sub: `${r.home ? 'vs' : '@'} ${r.opp.abbr}`, img: r.p.teamLogo, value: st(r).pred, display: fmt(st(r).pred, 2),
          href: `#/${league.slug}/jugador/${r.p.id}`, tip: `${r.p.name} · ${r.p.team}|Previsión: ${fmt(st(r).pred, 2)} ${S.unit} (media ${fmt(st(r).season, 2)})|${st(r).probs.map((x) => `${lineName(x.k)}: ${pctTxt(x.p)}`).join(' · ')}|${r.home ? 'vs' : '@'} ${r.opp.name} · ${dateTxt(r)}` })))}
        ${moreButton(list.length, state.all)}
      </div>
      <div class="pred-grid">${list.map((r) => {
        const s = st(r);
        const diff = s.pred - s.season;
        const maxV = Math.max(...r.recent.map((g) => g.vals[K] ?? 0), s.pred, 1);
        const max5 = Math.max(...r.last5.map((g) => g.vals[K] ?? 0), 1);
        return `<article class="pred-card has-spot">${SPOT}
          <header>
            <span class="avatar face">${esc(initials(r.p.name))}</span>
            <div><a href="#/${league.slug}/jugador/${r.p.id}"><b>${esc(r.p.name)}</b></a><small>${esc(r.p.team)} · ${r.goals} goles · ${r.assists} asist. · ${fmt(s.season, 2)} ${S.short}/partido</small></div>
            <span class="conf conf-${s.conf}" data-tip="Confianza ${s.conf}|Según lo regular que es en ${S.unit} (dispersión ${fmt(s.disp, 2)}; 1 = regularidad de Poisson) y los partidos disponibles (${r.gamesUsed})">${s.conf}</span>
          </header>
          <div class="matchup"><span>${r.home ? 'vs' : '@'}</span><img src="${esc(r.opp.logo)}" alt="" ${imgFallback}><b>${esc(r.opp.name || '')}</b>${r.opp.rank ? `<small>${r.opp.rank}º</small>` : ''}<em>${esc(dateTxt(r))}</em></div>
          <div class="pred-main">
            <div><span class="pred-num">${cu(s.pred, 2)}</span><span class="pred-unit">${S.unit}</span></div>
            <div class="pred-side">
              <div class="delta ${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '▲' : '▼'} ${fmt(Math.abs(diff), 2)} vs su media</div>
              <div class="sub">Media temporada <b>${fmt(s.season, 2)}</b> · últimos 5 <b>${fmt(s.l5, 2)}</b></div>
            </div>
          </div>
          <div class="probs">
            ${s.probs.map((x) => `<div data-tip="Probabilidad: ${esc(lineName(x.k))}|${pctTxt(x.p)} (modelo de Poisson) · lo consiguió en ${x.hits} de sus últimos 5"><span>${esc(lineName(x.k)).toUpperCase()}</span><b>${pctTxt(x.p)}</b><div class="pbar"><i style="width:${x.p * 100}%"></i></div></div>`).join('')}
          </div>
          <div class="spark-wrap">
            <div class="spark-title"><span>Últimos ${r.recent.length} partidos · ${S.unit}</span><span>— — predicción</span></div>
            <div class="spark">
              ${r.recent.map((g) => { const v = g.vals[K] ?? 0; return `<i class="${v >= s.pred ? 'hi' : ''}" style="height:${(v / maxV) * 100}%" data-tip="${esc(`${g.atVs} ${g.oppName || g.opp}|${fmt(v, 0)} ${S.unit} · ${g.score}${g.date ? ' · ' + g.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : ''}`)}"><b>${fmt(v, 0)}</b></i>`; }).join('')}
              <div class="spark-line" style="bottom:${(s.pred / maxV) * 100}%"></div>
            </div>
          </div>
          <div class="l5">
            <div class="spark-title"><span>Últimos 5 partidos</span><span>${s.probs.slice(0, 2).map((x) => `${lineName(x.k)} en ${x.hits}/5`).join(' · ')}</span></div>
            <table class="l5-table"><thead><tr><th class="l">Rival</th><th>Res.</th>${['SOG', 'SHOT', 'G', 'A'].map((k) => `<th class="${k === K ? 'hl' : ''}">${k === 'SOG' ? 'TaP' : k === 'SHOT' ? 'Tiros' : k === 'G' ? 'Goles' : 'Asist.'}</th>`).join('')}</tr></thead><tbody>
              ${r.last5.map((g) => { const [rl, rc] = RES_SHORT[g.result] || ['', '']; return `<tr>
                <td class="l"><span class="team-cell">${g.oppLogo ? `<img src="${esc(g.oppLogo)}" alt="" ${imgFallback}>` : ''}<span class="muted-s">${esc(g.atVs)}</span>${esc(g.opp)}<span class="muted-s">${g.date ? g.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : ''}</span></span></td>
                <td>${rl ? `<span class="badge ${rc}" data-tip="${esc(g.score)}">${rl}</span>` : ''}</td>
                ${['SOG', 'SHOT', 'G', 'A'].map((k) => { const v = g.vals[k] ?? 0; return k === K
                  ? `<td class="hl"><span class="tap"><span class="tap-bar"><i style="width:${(v / max5) * 100}%"></i></span><b>${fmt(v, 0)}</b></span></td>`
                  : `<td>${fmt(v, 0)}</td>`; }).join('')}</tr>`; }).join('')}
            </tbody></table>
            <div class="sub" style="margin-top:8px">Precisión: <b>${r.accuracy == null ? '–' : pctTxt(r.accuracy)}</b> de sus tiros van a puerta · Conversión: <b>${r.conversion == null ? '–' : pctTxt(r.conversion)}</b> de sus tiros a puerta acaban en gol</div>
          </div>
          <div class="factors">
            <span class="factor neutral" data-tip="Base ponderada|40% temporada (${fmt(s.season, 2)}) + 35% últimos 10 (${fmt(s.l10, 2)}) + 25% últimos 5 (${fmt(s.l5, 2)})">Base ${fmt(s.base, 2)}</span>
            ${s.factors.map((f) => `<span class="factor ${Math.abs(f.f - 1) < 0.005 ? 'neutral' : f.f > 1 ? 'up' : 'down'}" data-tip="${esc(f.name)} ${fpct(f.f)}|${esc(f.tip)}">${esc(f.name)} ${fpct(f.f)}</span>`).join('')}
          </div>
        </article>`;
      }).join('')}</div>
      <div class="card method">
        <h2>¿Cómo funciona el algoritmo?</h2>
        <ol>
          <li><b>Base:</b> 40% media de la temporada + 35% últimos 10 partidos + 25% últimos 5.</li>
          <li><b>Defensa del rival:</b> goles que encaja por partido comparados con la media de la liga (${fmt(leagueGA, 2)}). Pesa un 70% en goles, un 50% en tiros a puerta y asistencias y un 40% en tiros.</li>
          <li><b>Casa o fuera:</b> usa su diferencia real jugando en casa y fuera, reducida a la mitad.</li>
          <li><b>Tendencia de tiro:</b> en tiros a puerta se mira si últimamente tira más o menos de lo habitual; en goles, si últimamente tira más o menos a puerta.</li>
          <li><b>Descanso:</b> 3 días o menos desde su último partido resta un 3%; una semana o más suma un 2%.</li>
          <li><b>Historial contra el rival:</b> si ya se han enfrentado esta temporada, ese dato pesa un 15%.</li>
          <li><b>Probabilidades:</b> la previsión se usa como media de una distribución de Poisson para calcular la probabilidad de cada línea (por ejemplo, marcar gol o hacer 2+ tiros a puerta).</li>
        </ol>
        ${league.zones === 'ucl' ? `<p class="note">ⓘ <b>Champions League:</b> ESPN solo ofrece el registro partido a partido de la liga nacional de cada jugador, así que la base es su forma en su liga; el rival, la defensa y la fecha son los de su próximo partido de Champions.</p>` : ''}
        <p class="note">ⓘ Solo usa partidos de liga. ESPN no da minutos jugados en fútbol, así que también cuentan los partidos en que salió desde el banquillo. No tiene en cuenta lesiones, rotaciones ni alineaciones: es una estimación estadística, no una garantía.${skipped.length ? ` Sin predicción (sin próximo partido o pocos datos): ${skipped.map(esc).join(', ')}.` : ''}</p>
      </div>`;
    document.querySelectorAll('#pstat button').forEach((b) => { b.onclick = () => {
      if (b.dataset.k === state.stat) return;
      state.stat = b.dataset.k; state.all = false; draw();
    }; });
    document.getElementById('psort').onchange = (e) => { state.sort = e.target.value; draw(); };
    bindMoreButton(() => { state.all = !state.all; draw(); });
  };
  draw();
}
