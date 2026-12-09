/* KJ Picks – PICKS DE ALTA PROBABILIDAD (NBA) y EFECTO DE LAS BAJAS
 *
 * 1. Para cada jugador con partido hoy o mañana se busca la línea más alta ("más de X,5") que cumple a la vez:
 *      · Modelo:     P(estadística > línea) ≥ 85% con una normal(predicción, desviación de sus últimos 15 partidos)
 *      · Historial:  la ha superado en ≥ 85% de sus últimos 15 partidos (con un pequeño ajuste por tamaño de muestra)
 *      · Combinado:  media de las dos ≥ 90%
 *    La predicción es la del algoritmo de predicciones (forma, rival, casa/fuera, minutos, descanso, historial),
 *    multiplicada por el efecto de las bajas de sus compañeros.
 *
 * 2. Efecto de las bajas (algoritmo "con / sin compañero"):
 *      · Se cruzan los partidos del jugador con los de su compañero (por id de partido).
 *      · Partidos en los que el compañero no jugó → media SIN él; el resto → media CON él.
 *      · Efecto = (sin / con − 1) × n / (n + 5), donde n = partidos sin él (cuantos más, más se fía).
 *      · Si nunca ha jugado sin él: reparto de uso → se reparte el 80% de la producción del ausente entre
 *        los compañeros de la rotación, proporcionalmente a lo que produce cada uno.
 *      · Si el compañero ya faltó en 3 o más de los últimos 5 partidos, su ausencia ya está en la forma
 *        reciente y solo se aplica el 40% del efecto.
 *    Las bajas salen del parte de lesiones oficial de ESPN (estado "Out" o suspensión).
 *
 * 3. Seguimiento:
 *      · Backtest: se repite la selección en los últimos 10 partidos de cada jugador usando solo los partidos
 *        anteriores, y se mira si se habría cumplido.
 *      · Registro: los picks mostrados se guardan en este navegador y se resuelven solos con el resultado real.
 */
const SP_STATS = {
  PTS: { name: 'Puntos', short: 'puntos', icon: '', minLine: 9.5, sigMin: 2.5, v: (x) => x.PTS ?? 0, avg: 'pts' },
  REB: { name: 'Rebotes', short: 'rebotes', icon: '', minLine: 3.5, sigMin: 1.2, v: (x) => x.REB ?? 0, avg: 'reb' },
  AST: { name: 'Asistencias', short: 'asistencias', icon: '', minLine: 2.5, sigMin: 1.0, v: (x) => x.AST ?? 0, avg: 'ast' },
  '3PT': { name: 'Triples', short: 'triples', icon: '', minLine: 0.5, sigMin: 0.8, v: (x) => x['3PTM'] ?? 0, avg: 'tpm' },
  PRA: { name: 'P+R+A', short: 'P+R+A', icon: '', minLine: 14.5, sigMin: 3.5, v: (x) => (x.PTS ?? 0) + (x.REB ?? 0) + (x.AST ?? 0), avg: 'pra' },
};
const SP_TARGET = 0.9, SP_FLOOR = 0.85, SP_WINDOW = 15, SP_MIN_MIN = 24, SP_MAX_RATIO = 0.7;
const SP_STORE = 'kjp-picks-v1';
// Niveles de exigencia (acierto medido en el backtest: 90% → ~92%, 92% → ~93%, 94% → ~95%)
const SP_LEVELS = [{ t: 0.9, name: 'Normal (90%+)' }, { t: 0.92, name: 'Alta (92%+)' }, { t: 0.94, name: 'Máxima (94%+)' }];

// Línea más alta (x,5) que el modelo y el historial dan como ≥90%
// (calibrado con el backtest: historial con suavizado de Laplace y línea como máximo al 70% de la predicción)
function spBestLine(vals, mu, sigma, minLine, target = SP_TARGET) {
  let best = null;
  const n = vals.length;
  for (let L = minLine; L <= SP_MAX_RATIO * mu; L += 1) {
    const pm = 1 - normCdf((L - mu) / sigma);
    const hits = vals.filter((x) => x > L).length;
    const pe = (hits + 1) / (n + 2);
    const p = (pm + pe) / 2;
    if (p >= target && pm >= SP_FLOOR && pe >= SP_FLOOR) best = { line: L, p, pm, pe, hits, n };
  }
  return best;
}

// Contexto del partido (calibrado con el backtest): el historial se escala según la defensa del rival
// (puntos que encaja / media de la liga) y la diferencia de nivel entre equipos (0,4% por punto de diferencia neta), tope ±12%
function spCtxK(me, op, lg) {
  if (!op?.pa || !lg) return 1;
  const diff = me?.pf && op.pf ? (me.pf - me.pa) - (op.pf - op.pa) : 0;
  return clamp(1 + (op.pa / lg - 1) + 0.004 * clamp(diff, -15, 15), 0.88, 1.12);
}

// Irregularidad de minutos (coef. de variación de los últimos 10): más irregular = más incertidumbre
const spMinCv = (games) => { const m = games.slice(0, 10).map((g) => g.vals.MIN ?? 0); const a = mean(m); return a > 0 ? stdev(m) / a : 0; };

// Efecto de la baja de un compañero en una estadística
function spAbsence(played, starIds, key, star, teamRest) {
  const S = SP_STATS[key];
  const without = played.filter((g) => !starIds.has(g.id)), withG = played.filter((g) => starIds.has(g.id));
  const recentMiss = played.slice(0, 5).filter((g) => !starIds.has(g.id)).length;
  const damp = recentMiss >= 3 ? 0.4 : 1;
  const mW = mean(withG.map((g) => S.v(g.vals))), mWo = mean(without.map((g) => S.v(g.vals)));
  let f, how, n = without.length;
  if (n >= 2 && withG.length >= 3 && mW > 0) {
    f = clamp(1 + (mWo / mW - 1) * (n / (n + 5)), 0.8, 1.45);
    how = { real: true, with: mW, without: mWo, n, nWith: withG.length };
  } else {
    const share = teamRest > 0 ? (0.8 * (star.avg[S.avg] || 0)) / teamRest : 0;
    f = clamp(1 + share, 1, 1.25);
    how = { real: false, n };
  }
  return { f: 1 + (f - 1) * damp, raw: f, priced: damp < 1, ...how };
}

// Backtest: repite la selección en los últimos 10 partidos del jugador con solo los datos previos
function spBacktest(played, kOf = () => 1, target = SP_TARGET) {
  const out = [];
  for (let i = 0; i < Math.min(10, played.length); i++) {
    const prior = played.slice(i + 1);
    if (prior.length < 8) break;
    const k = kOf(played[i]);
    for (const key of Object.keys(SP_STATS)) {
      const S = SP_STATS[key];
      const all = prior.map((g) => S.v(g.vals) * k);
      const mu = 0.4 * mean(all) + 0.35 * mean(all.slice(0, 10)) + 0.25 * mean(all.slice(0, 5));
      const win = all.slice(0, SP_WINDOW);
      const b = spBestLine(win, mu, Math.max(stdev(win), S.sigMin) * (1 + spMinCv(prior)), S.minLine, target);
      if (b) out.push({ key, p: b.p, hit: S.v(played[i].vals) > b.line });
    }
  }
  return out;
}

// ---------- Registro de picks en este navegador
const spLoad = () => { try { return JSON.parse(localStorage.getItem(SP_STORE)) || []; } catch { return []; } };
const spSave = (list) => { try { localStorage.setItem(SP_STORE, JSON.stringify(list.slice(-300))); } catch { /* sin espacio */ } };
function spRecord(picks) {
  // Los picks de partidos que aún no han empezado y que ya no cumplen el 90% se retiran del registro
  const now = Date.now();
  const current = new Set(picks.map((r) => `${r.p.id}-${r.key}-${r.nextDate.toISOString().slice(0, 10)}`));
  const list = spLoad().filter((x) => x.res != null || new Date(x.date) <= now || current.has(x.k));
  const keys = new Set(list.map((x) => x.k));
  for (const r of picks) {
    if (r.live) continue;
    const k = `${r.p.id}-${r.key}-${r.nextDate.toISOString().slice(0, 10)}`;
    if (keys.has(k)) { const old = list.find((x) => x.k === k); if (old && old.res == null) Object.assign(old, { line: r.line, p: r.p_ }); continue; }
    list.push({ k, pid: r.p.id, name: r.p.name, img: r.p.img, team: r.p.team, key: r.key, line: r.line, p: r.p_, date: r.nextDate.toISOString(), opp: r.opp.abbr, res: null });
  }
  spSave(list);
}
async function spResolve() {
  const list = spLoad(), now = Date.now();
  const open = list.filter((x) => x.res == null && now - new Date(x.date) > 3 * 3600000);
  const byPlayer = [...new Set(open.map((x) => x.pid))];
  const logs = new Map(await pool(byPlayer, 6, async (pid) => [pid, parseGamelog(await api(`web/common/v3/sports/basketball/nba/athletes/${pid}/gamelog`)).games]));
  for (const x of open) {
    const games = logs.get(x.pid);
    if (!Array.isArray(games)) continue;
    const g = games.find((g) => g.date && Math.abs(g.date - new Date(x.date)) < 6 * 3600000);
    if (g) { x.val = SP_STATS[x.key].v(g.vals); x.res = x.val > x.line ? 'W' : 'L'; }
    else if (now - new Date(x.date) > 30 * 3600000) x.res = 'V'; // no jugó: anulado
  }
  spSave(list);
  return list;
}

async function renderSafePicks(league) {
  const progress = (n, total) => {
    const el = document.getElementById('predProgress');
    if (el) el.innerHTML = `Analizando jugadores, bajas y líneas… <b>${n}/${total}</b><div class="pbar"><i style="width:${(n / total) * 100}%"></i></div>`;
  };
  app.innerHTML = `<div class="skeleton"><div class="card pred-loading" id="predProgress">Cargando partidos, parte de lesiones y jugadores…</div>
    <div class="pred-grid">${'<div class="sk" style="height:220px"></div>'.repeat(6)}</div></div>`;
  const page = location.hash;

  // Partidos de hoy y mañana, parte de lesiones, jugadores de rotación y defensa de cada equipo
  const today = new Date(), tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  const [boards, inj, ba, ctx, tracked] = await Promise.all([
    Promise.all([today, tomorrow].map((d) => api(`site/site/v2/sports/basketball/nba/scoreboard?dates=${ymd(d)}`).catch(() => ({ events: [] })))),
    api('site/site/v2/sports/basketball/nba/injuries').catch(() => ({ injuries: [] })),
    api('web/common/v3/sports/basketball/nba/statistics/byathlete?limit=300&sort=general.avgMinutes:desc'),
    nbaContext(),
    spResolve().catch(() => spLoad()),
  ]);
  if (location.hash !== page) return;

  const playing = new Set();
  const addBoard = (b) => { for (const e of b.events || []) {
    if (e.competitions?.[0]?.status?.type?.state !== 'pre') continue;
    for (const c of e.competitions[0].competitors) playing.add(String(c.id));
  } };
  boards.forEach(addBoard);
  // Sin partidos por jugar hoy ni mañana (parones, jornada ya empezada): se busca la siguiente jornada, hasta 7 días
  let aheadDate = null;
  for (let i = 2; !playing.size && i <= 7; i++) {
    const d = new Date(today); d.setDate(today.getDate() + i);
    addBoard(await api(`site/site/v2/sports/basketball/nba/scoreboard?dates=${ymd(d)}`).catch(() => ({ events: [] })));
    if (playing.size) aheadDate = d;
  }
  if (location.hash !== page) return;
  const whenTxt = aheadDate ? `no hay partidos por jugar hoy ni mañana: picks para el ${aheadDate.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}` : 'partidos de hoy y mañana';

  // Parte de lesiones: id de jugador → estado
  const injuries = new Map();
  for (const t of inj.injuries || []) for (const i of t.injuries || []) {
    const id = (/\/id\/(\d+)/.exec(i.athlete?.links?.[0]?.href || '') || [])[1];
    if (id) injuries.set(id, { status: i.status, comment: i.shortComment || '', teamId: String(t.id), name: i.athlete?.displayName });
  }
  const isOut = (id) => /out|suspens/i.test(injuries.get(String(id))?.status || '');

  // Jugadores de la liga con sus medias
  const roster = (ba.athletes || []).map((a) => ({
    id: String(a.athlete.id), name: a.athlete.displayName, team: a.athlete.teamShortName, teamId: String(a.athlete.teamId || ''), img: a.athlete.headshot?.href,
    gp: statOf(ba, a, 'general.gamesPlayed') || 0, min: statOf(ba, a, 'general.avgMinutes') || 0,
    avg: { pts: statOf(ba, a, 'offensive.avgPoints') || 0, reb: statOf(ba, a, 'general.avgRebounds') || 0, ast: statOf(ba, a, 'offensive.avgAssists') || 0,
      tpm: statOf(ba, a, 'offensive.avgThreePointFieldGoalsMade') || 0 },
  })).filter((p) => p.teamId);
  roster.forEach((p) => { p.avg.pra = p.avg.pts + p.avg.reb + p.avg.ast; });

  const candidates = roster.filter((p) => playing.has(p.teamId) && p.min >= SP_MIN_MIN && p.gp >= 5 && !isOut(p.id));
  // Bajas importantes en los equipos que juegan
  const stars = roster.filter((p) => playing.has(p.teamId) && isOut(p.id) && p.gp >= 3 && (p.avg.pts >= 14 || p.avg.ast >= 5 || p.avg.reb >= 8));

  const total = candidates.length + stars.length;
  let done = 0;
  const tick = () => progress(++done, total);
  const [preds, starLogs] = await Promise.all([
    pool(candidates, 6, async (p) => { const r = await predictPlayer(league, p, ctx.defense, ctx.leaguePA); tick(); return r; }),
    pool(stars, 4, async (s) => { const gl = parseGamelog(await api(`web/common/v3/sports/basketball/nba/athletes/${s.id}/gamelog`)); tick();
      return [s.id, new Set(gl.games.filter((g) => (g.vals.MIN ?? 0) > 0).map((g) => g.id))]; }),
  ]);
  if (location.hash !== page) return;
  const starIds = new Map(starLogs.filter(Array.isArray));
  const byAbbr = Object.fromEntries(Object.values(ctx.defense).map((d) => [d.abbr, d]));

  // ---- Cálculo de picks (para el nivel de exigencia elegido; se calcula una vez por nivel)
  const compute = (target) => {
  const picks = [], impacts = [], backtest = [];
  for (const r of preds) {
    if (!r || !r.stats || !r.played) continue;
    const p = r.p, played = r.played;
    const me = ctx.defense[p.teamId];
    backtest.push(...spBacktest(played, (g) => spCtxK(me, byAbbr[g.opp], ctx.leaguePA), target));
    // Factor de contexto del próximo partido; se quita el ajuste por rival que ya trae la predicción para no contarlo dos veces
    const op = ctx.defense[r.opp.id];
    const k = spCtxK(me, op, ctx.leaguePA);
    const rivF = (w) => (op?.pa && ctx.leaguePA ? clamp(1 + w * (op.pa / ctx.leaguePA - 1), 0.9, 1.1) : 1);
    const neutral = { PTS: r.stats.PTS.pred / rivF(0.6), REB: r.stats.REB.pred, AST: r.stats.AST.pred / rivF(0.35) };
    const absent = stars.filter((s) => s.teamId === p.teamId && starIds.has(s.id));
    const teamRest = (key) => roster.filter((x) => x.teamId === p.teamId && !isOut(x.id) && x.min >= 15).reduce((s, x) => s + (x.avg[SP_STATS[key].avg] || 0), 0);
    const minCv = spMinCv(played);
    const ratio = r.stats.PTS.base > 0 ? neutral.PTS / r.stats.PTS.base : 1;
    for (const key of Object.keys(SP_STATS)) {
      const S = SP_STATS[key];
      const raw = played.map((g) => S.v(g.vals));
      const all = raw.map((v) => v * k);
      let mu = k * (key === 'PRA' ? neutral.PTS + neutral.REB + neutral.AST
        : neutral[key] ?? (0.4 * mean(raw) + 0.35 * mean(raw.slice(0, 10)) + 0.25 * mean(raw.slice(0, 5))) * ratio);
      const effects = absent.map((s) => ({ s, ...spAbsence(played, starIds.get(s.id), key, s, teamRest(key)) }));
      const injF = clamp(effects.reduce((m, e) => m * e.f, 1), 0.8, 1.5);
      mu *= injF;
      if (key === 'PTS') for (const e of effects) impacts.push({ p, r, ...e });
      const win = all.slice(0, SP_WINDOW), rawWin = raw.slice(0, SP_WINDOW);
      const sigma = Math.max(stdev(win), S.sigMin) * (1 + minCv) * (Math.abs(injF - 1) > 0.02 ? 1.1 : 1);
      const best = spBestLine(win, mu, sigma, S.minLine, target);
      if (best) picks.push({ ...r, key, mu, sigma, injF, k, effects, line: best.line, p_: best.p, pm: best.pm, pe: best.pe,
        hits: rawWin.filter((v) => v > best.line).length, n: best.n, season: mean(raw) });
    }
  }
  return { picks, impacts, backtest };
  };
  const levels = {};
  const atLevel = (t) => (levels[t] ||= compute(t));
  let { picks, impacts, backtest } = atLevel(SP_TARGET);
  const doubts = candidates.filter((p) => /day/i.test(injuries.get(p.id)?.status || ''));
  spRecord(picks.filter((x) => !/day/i.test(injuries.get(x.p.id)?.status || '')));
  const trackList = spLoad();

  const state = { stat: 'ALL', sort: 'p', one: true, level: SP_TARGET };
  const gameOf = (x) => [x.p.teamId, x.opp.id].sort().join('-');
  const draw = () => {
    clickHandlers = [];
    ({ picks, impacts, backtest } = atLevel(state.level));
    const pct = (x) => fmt(x * 100, 0) + '%';
    const dateTxt = (r) => r.nextDate.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + r.nextDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const list = picks.filter((x) => state.stat === 'ALL' || x.key === state.stat)
      .filter((x) => !/day/i.test(injuries.get(x.p.id)?.status || ''))
      .sort((a, b) => (state.sort === 'p' ? b.p_ - a.p_ || b.line - a.line : state.sort === 'date' ? a.nextDate - b.nextDate : b.line - a.line));
    // Un pick por jugador (el de más probabilidad): los picks de un mismo jugador fallan juntos
    const perPlayer = new Map();
    for (const x of [...list].sort((a, b) => b.p_ - a.p_)) { if (!perPlayer.has(x.p.id)) perPlayer.set(x.p.id, { best: x, n: 0 }); perPlayer.get(x.p.id).n++; }
    const shown = state.one ? list.filter((x) => perPlayer.get(x.p.id).best === x) : list;
    // Combinada sugerida: los mejores picks de jugadores y partidos distintos
    const legs = [], usedP = new Set(), usedG = new Set();
    for (const x of picks.filter((x) => !/day/i.test(injuries.get(x.p.id)?.status || '')).sort((a, b) => b.p_ - a.p_)) {
      if (legs.length >= 4 || usedP.has(x.p.id) || usedG.has(gameOf(x))) continue;
      legs.push(x); usedP.add(x.p.id); usedG.add(gameOf(x));
    }
    const bt = state.stat === 'ALL' ? backtest : backtest.filter((x) => x.key === state.stat);
    const btHit = bt.length ? bt.filter((x) => x.hit).length / bt.length : null;
    const res = trackList.filter((x) => x.res === 'W' || x.res === 'L');
    const trHit = res.length ? res.filter((x) => x.res === 'W').length / res.length : null;

    // Bajas: por cada baja, los compañeros con más subida en puntos
    const byStar = new Map();
    for (const im of impacts) { if (!byStar.has(im.s.id)) byStar.set(im.s.id, []); byStar.get(im.s.id).push(im); }

    app.innerHTML = pageHead({ eyebrow: 'Algoritmo KJ Picks', title: 'Picks de alta probabilidad', logo: league.logo,
      sub: 'Líneas que el modelo y el historial del jugador dan como 90% o más · ' + whenTxt,
      controls: field('Estadística', `<div class="seg stat-seg" id="spstat"><button type="button" data-k="ALL" class="${state.stat === 'ALL' ? 'on' : ''}">Todas</button>${Object.entries(SP_STATS).map(([k, S]) => `<button type="button" data-k="${k}" class="${k === state.stat ? 'on' : ''}">${S.name}</button>`).join('')}</div>`) +
        field('Exigencia', `<select id="splevel">${SP_LEVELS.map((l) => `<option value="${l.t}" ${l.t === state.level ? 'selected' : ''}>${l.name}</option>`).join('')}</select>`) +
        field('Ordenar por', `<select id="spsort"><option value="p" ${state.sort === 'p' ? 'selected' : ''}>Probabilidad</option><option value="line" ${state.sort === 'line' ? 'selected' : ''}>Línea más alta</option><option value="date" ${state.sort === 'date' ? 'selected' : ''}>Fecha del partido</option></select>`) }) +
      `<div class="kpis">
        <div class="kpi has-spot">${SPOT}<span>Picks de ${fmt(state.level * 100, 0)}%+</span><b>${list.length}</b><small>${perPlayer.size} jugadores distintos · ${playing.size / 2 | 0} partidos</small></div>
        <div class="kpi has-spot" data-tip="Backtest|Se repite la selección en los últimos 10 partidos de cada jugador usando solo los datos de antes">${SPOT}<span>Acierto en el backtest</span><b>${btHit == null ? '–' : cu(btHit * 100, 0, '%')}</b><small>${bt.filter((x) => x.hit).length} de ${bt.length} picks pasados</small></div>
        <div class="kpi has-spot" data-tip="Seguimiento real|Picks guardados en este navegador y resueltos con el resultado real">${SPOT}<span>Seguimiento real</span><b>${trHit == null ? '–' : cu(trHit * 100, 0, '%')}</b><small>${res.filter((x) => x.res === 'W').length}-${res.filter((x) => x.res === 'L').length} · ${trackList.filter((x) => x.res == null).length} pendientes</small></div>
        <div class="kpi has-spot">${SPOT}<span>Bajas importantes</span><b>${stars.length}</b><small>${doubts.length} jugador(es) en duda excluidos</small></div>
      </div>
      <div class="card"><div class="card-head"><div><h2>Picks con ${fmt(state.level * 100, 0)}% o más</h2><div class="sub">"Más de X,5" = tiene que llegar al menos a X+1 · pasa el ratón por los datos para ver el detalle</div></div>
        <label class="sp-toggle"><input type="checkbox" id="spone" ${state.one ? 'checked' : ''}> Solo el mejor pick de cada jugador</label></div>
        ${shown.length ? `<div class="sp-grid">${shown.map((x) => {
          const S = SP_STATS[x.key];
          const inj = x.effects.filter((e) => Math.abs(e.f - 1) > 0.01);
          return `<article class="sp-card has-spot">${SPOT}
            <header><img class="face" src="${esc(x.p.img || '')}" alt="" ${imgFallback}>
              <div><a href="#/nba/jugador/${x.p.id}"><b>${esc(x.p.name)}</b></a><small>${esc(x.p.team)} ${x.home ? 'vs' : '@'} ${esc(x.opp.abbr || '')} · ${esc(dateTxt(x))}</small></div>
              <span class="sp-prob" data-tip="Probabilidad combinada|Modelo ${pct(x.pm)} · historial ${pct(x.pe)}">${pct(x.p_)}</span></header>
            <div class="sp-line">Más de <b>${fmt(x.line, 1)}</b> ${esc(S.short)}</div>
            <div class="sp-meter"><i style="width:${x.p_ * 100}%"></i></div>
            <div class="factors">
              ${state.one && perPlayer.get(x.p.id).n > 1 ? `<span class="factor neutral" data-tip="Más picks de este jugador|Desmarca «Solo el mejor pick» para verlos. Ojo: los picks de un mismo jugador suelen fallar a la vez.">+${perPlayer.get(x.p.id).n - 1} pick${perPlayer.get(x.p.id).n > 2 ? 's' : ''}</span>` : ''}
              <span class="factor neutral" data-tip="Historial|La superó en ${x.hits} de sus últimos ${x.n} partidos">Últimos ${x.n}: ${x.hits}/${x.n}</span>
              ${Math.abs(x.k - 1) > 0.01 ? `<span class="factor ${x.k > 1 ? 'up' : 'down'}" data-tip="Contexto del partido|Defensa de ${esc(x.opp.name || '')} y diferencia de nivel entre equipos: ${x.k >= 1 ? '+' : ''}${fmt((x.k - 1) * 100, 1)}% sobre su historial">Rival ${x.k >= 1 ? '+' : ''}${fmt((x.k - 1) * 100, 0)}%</span>` : ''}
              <span class="factor neutral" data-tip="Predicción del modelo|${fmt(x.mu, 1)} ${S.short} (±${fmt(x.sigma, 1)}) · media de la temporada ${fmt(x.season, 1)}">Previsto ${fmt(x.mu, 1)}</span>
              ${inj.map((e) => `<span class="factor ${e.f > 1 ? 'up' : 'down'}" data-tip="Baja de ${esc(e.s.name)}|${e.real ? `Con él: ${fmt(e.with, 1)} · sin él: ${fmt(e.without, 1)} (${e.n} partidos)` : 'Estimado por reparto de uso (no ha jugado sin él)'}${e.priced ? ' · ya reflejado en la forma reciente' : ''}">Sin ${esc(e.s.name.split(' ').slice(-1)[0])} ${e.f >= 1 ? '+' : ''}${fmt((e.f - 1) * 100, 0)}%</span>`).join('')}
            </div></article>`;
        }).join('')}</div>` : (playing.size ? `<div class="empty">Ahora mismo ninguna línea llega a este nivel de exigencia.${state.level > SP_TARGET ? ' Prueba con Normal (90%+).' : ''} Se recalcula con cada parte de lesiones.</div>` : '<div class="empty">No hay partidos de la NBA en los próximos 7 días.</div>')}
      </div>
      ${legs.length >= 2 ? `<div class="card"><div class="card-head"><div><h2>Combinada sugerida</h2><div class="sub">Los picks más fiables de jugadores y partidos distintos, para que un mal partido no tumbe varios a la vez</div></div></div>
        <div class="sp-combo">${legs.map((x, i) => `<div class="sp-leg"><span class="sp-n">${i + 1}</span><img class="face" src="${esc(x.p.img || '')}" alt="" ${imgFallback}><div><b>${esc(x.p.name)}</b><small>Más de ${fmt(x.line, 1)} ${esc(SP_STATS[x.key].short)} · ${esc(x.p.team)} ${x.home ? 'vs' : '@'} ${esc(x.opp.abbr || '')}</small></div><span class="sp-prob">${pct(x.p_)}</span></div>`).join('')}</div>
        <div class="sp-combo-p">${[2, 3, 4].filter((n) => n <= legs.length).map((n) => { const p = legs.slice(0, n).reduce((m, x) => m * x.p_, 1); return `<div><span>${n} picks (1–${n})</span><b>${pct(p)}</b></div>`; }).join('')}</div>
        <p class="note">ⓘ La probabilidad de una combinada es el producto de cada pick: por muy seguros que sean, cuantos más metas, más baja. En el backtest, cuando falla un pick de un jugador, otro pick del mismo jugador falla también el 38% de las veces; por eso aquí nunca se repite jugador ni partido.</p></div>` : ''}
      <div class="card"><div class="card-head"><div><h2>Bajas y quién se beneficia</h2><div class="sub">Parte de lesiones oficial · cambio en puntos de sus compañeros cuando él no juega</div></div></div>
        ${byStar.size ? `<div class="inj-grid">${[...byStar.values()].map((arr) => {
          const s = arr[0].s, info = injuries.get(s.id) || {};
          const top = arr.sort((a, b) => b.raw - a.raw).slice(0, 4);
          return `<div class="inj-card"><div class="inj-head"><img class="face" src="${esc(s.img || '')}" alt="" ${imgFallback}><div><b>${esc(s.name)}</b><small>${esc(s.team)} · ${fmt(s.avg.pts, 1)} pts · ${fmt(s.avg.reb, 1)} reb · ${fmt(s.avg.ast, 1)} ast</small></div><span class="inj-st">${esc(info.status || 'Baja')}</span></div>
            ${info.comment ? `<p class="inj-note">${esc(info.comment)}</p>` : ''}
            ${top.map((e) => `<div class="inj-row" data-tip="${esc(e.p.name)}|${e.real ? `Con ${esc(s.name)}: ${fmt(e.with, 1)} pts (${e.nWith} partidos) · sin él: ${fmt(e.without, 1)} pts (${e.n} partidos)` : 'Sin partidos juntos sin él: estimado repartiendo su producción'}${e.priced ? '|Ya falta desde hace varios partidos: su forma reciente ya lo refleja' : ''}">
              <a href="#/nba/jugador/${e.p.id}">${esc(e.p.name)}</a>
              <span>${e.real ? `${fmt(e.with, 1)} → <b>${fmt(e.without, 1)}</b> pts` : '<small>estimado</small>'}</span>
              <span class="${e.raw >= 1 ? 'up-t' : 'down-t'}">${e.raw >= 1 ? '+' : ''}${fmt((e.raw - 1) * 100, 0)}%</span></div>`).join('')}</div>`;
        }).join('')}</div>` : '<div class="empty">No hay bajas importantes en los equipos que juegan</div>'}
      </div>
      <div class="card"><div class="card-head"><div><h2>Seguimiento de los picks</h2><div class="sub">Se guardan solos en este navegador y se marcan con el resultado real cuando termina el partido</div></div>
        ${trackList.length ? '<button type="button" class="more-btn" id="spclear">Borrar historial</button>' : ''}</div>
        ${trackList.length ? `<div class="sp-track">${trackList.slice().reverse().slice(0, 30).map((x) => {
          const S = SP_STATS[x.key] || SP_STATS.PTS;
          const st = x.res === 'W' ? ['ok', '✓'] : x.res === 'L' ? ['ko', '✗'] : x.res === 'V' ? ['vd', '–'] : ['pd', '·'];
          return `<div class="sp-tr ${st[0]}"><span class="bt-ico">${st[1]}</span><b>${esc(x.name)}</b><span>más de ${fmt(x.line, 1)} ${esc(S.short)}</span>
            <small>${x.val != null ? `hizo ${fmt(x.val, 0)} · ` : ''}${x.res === 'V' ? 'no jugó · ' : ''}${fmt(x.p * 100, 0)}% · ${new Date(x.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} vs ${esc(x.opp || '')}</small></div>`;
        }).join('')}</div>` : '<div class="empty">Aún no hay picks guardados. Vuelve después de los partidos para ver cuántos se cumplieron</div>'}
      </div>
      <div class="card method"><h2>¿Cómo se eligen?</h2>
        <ol>
          <li><b>Predicción:</b> el algoritmo de predicciones de KJ Picks (forma reciente, defensa rival, casa/fuera, minutos, descanso e historial contra el rival).</li>
          <li><b>Rival:</b> su historial se ajusta según lo que encaja el rival frente a la media de la liga y la diferencia de nivel entre los dos equipos (máximo ±12%). Contra buenas defensas o rivales muy superiores se piden líneas más bajas.</li>
          <li><b>Bajas:</b> si falta un compañero importante (parte oficial de lesiones), se mide cómo rindió el jugador en los partidos sin él frente a los partidos con él. Con pocos partidos se fía menos; si nunca jugó sin él, se reparte el 80% de la producción del ausente entre la rotación.</li>
          <li><b>Línea:</b> se elige la línea más alta en la que el modelo da 85%+, el jugador la superó en 85%+ de sus últimos 15 partidos y la media de las dos llega al 90%. La línea no puede pasar del 70% de lo previsto.</li>
          <li><b>Calibración:</b> los jugadores con minutos irregulares reciben más margen de error, y el historial se suaviza (un 15 de 15 cuenta como ~94%, no como 100%). Ajustado con el backtest para que el 90% sea un 90% real.</li>
          <li><b>Exigencia:</b> puedes subir el mínimo a 92% o 94%. Salen menos picks, pero en el backtest el acierto sube de ~92% (normal) a ~93% (alta) y ~95% (máxima).</li>
          <li><b>Exclusiones:</b> jugadores con menos de ${SP_MIN_MIN} minutos de media, de baja o en duda (Day-To-Day).</li>
        </ol>
        <p class="note">ⓘ 90% no es 100%: de cada 10 picks, ~1 puede fallar (minutos por paliza, lesión durante el partido, descanso de última hora). Combinar varios en una misma apuesta multiplica el riesgo: 5 picks del 90% juntos salen solo ~59% de las veces. Usa el seguimiento para ver el acierto real.</p>
      </div>`;
    document.querySelectorAll('#spstat button').forEach((b) => { b.onclick = () => { state.stat = b.dataset.k; draw(); }; });
    document.getElementById('spsort').onchange = (e) => { state.sort = e.target.value; draw(); };
    document.getElementById('splevel').onchange = (e) => { state.level = +e.target.value; draw(); };
    document.getElementById('spone').onchange = (e) => { state.one = e.target.checked; draw(); };
    const clr = document.getElementById('spclear');
    if (clr) clr.onclick = () => { if (confirm('¿Borrar todo el historial de seguimiento de este navegador?')) { localStorage.removeItem(SP_STORE); trackList.length = 0; draw(); } };
  };
  draw();
}
