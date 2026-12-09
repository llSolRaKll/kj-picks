/* KJ Picks – Fútbol: PICKS DE ALTA PROBABILIDAD por partido
 *
 * Igual que los Picks 90% de la NBA, un mercado solo entra si lo respaldan dos fuentes a la vez:
 *   · Modelo: la tabla de marcadores de Poisson (team-futbol.js) da la probabilidad del mercado.
 *   · Historial: con qué frecuencia se cumplió en los últimos 10 partidos de cada equipo
 *     (últimos 15; suavizado de Laplace: un 15 de 15 cuenta como ~94%, no como 100%).
 *   Las dos tienen que pasar del 85% y su media llegar al nivel de exigencia elegido.
 * Backtest: se repite la selección en los partidos de los últimos 60 días usando solo los partidos anteriores.
 * Calibración (5 grandes ligas, 415 partidos, dic. 2026): nivel 90% → 92% real en 125 picks.
 * «Marca el visitante» se descartó: con 90% previsto solo acertaba un 72–75%.
 * Seguimiento: los picks se guardan en este navegador y se resuelven con el marcador final.
 */

const FP_FLOOR = 0.85;
const FP_HIST = 15;
const FP_BT_DAYS = 60;
const FP_STORE = 'kjp-fpicks-v1';

// ev(golesLocal, golesVisitante) → se cumple · hist: [condición en partidos del local, condición en partidos del visitante]
const FP_MARKETS = {
  '1X': { name: 'Local o empate', ev: (h, a) => h >= a, hist: [(g) => g.res !== 'L', (g) => g.res !== 'W'], label: (H, A) => `${H} o empate` },
  X2: { name: 'Visitante o empate', ev: (h, a) => a >= h, hist: [(g) => g.res !== 'W', (g) => g.res !== 'L'], label: (H, A) => `${A} o empate` },
  12: { name: 'No hay empate', ev: (h, a) => h !== a, hist: [(g) => g.res !== 'D', (g) => g.res !== 'D'], label: () => 'Sin empate (gana alguno)' },
  O15: { name: 'Más de 1,5 goles', ev: (h, a) => h + a >= 2, hist: [(g) => g.gf + g.ga >= 2, (g) => g.gf + g.ga >= 2], label: () => 'Más de 1,5 goles' },
  U35: { name: 'Menos de 3,5 goles', ev: (h, a) => h + a <= 3, hist: [(g) => g.gf + g.ga <= 3, (g) => g.gf + g.ga <= 3], label: () => 'Menos de 3,5 goles' },
  U45: { name: 'Menos de 4,5 goles', ev: (h, a) => h + a <= 4, hist: [(g) => g.gf + g.ga <= 4, (g) => g.gf + g.ga <= 4], label: () => 'Menos de 4,5 goles' },
  HS: { name: 'Marca el local', ev: (h) => h > 0, hist: [(g) => g.gf > 0, (g) => g.ga > 0], label: (H) => `Marca ${H}` },
};

// Mercados de jugador (máximos goleadores y asistentes). Backtest (130 jugadores de las 5 grandes ligas, 10 partidos
// cada uno, dic. 2026): nivel 90% → 91,2% (136 picks) · 92% → 93,5% (107) · 94% → 94,6% (56). «2+ tiros» se descartó (82%).
const FP_PLAYER = {
  SHOT1: { key: 'SHOT', k: 1, label: 'Al menos 1 tiro' },
  SOG1: { key: 'SOG', k: 1, label: 'Al menos 1 tiro a puerta' },
  SHOT3: { key: 'SHOT', k: 3, label: '3 tiros o más' },
};
// pred: λ de tiros y tiros a puerta · recent: sus últimos partidos (el más reciente primero)
function fpPlayerMarkets(pred, recent, target) {
  const out = [];
  for (const [m, M] of Object.entries(FP_PLAYER)) {
    const pm = poissonAtLeast(pred[M.key] || 0, M.k);
    const hits = recent.filter((g) => (g.vals[M.key] ?? 0) >= M.k).length, n = recent.length;
    const pe = (hits + 1) / (n + 2), p = (pm + pe) / 2;
    if (n >= 5 && pm >= FP_FLOOR && pe >= FP_FLOOR && p >= target) out.push({ m, pm, pe, p, hits, n });
  }
  return out;
}
// Backtest de un jugador: rehace sus últimos 10 partidos usando solo los anteriores
function fpPlayerBacktest(games, target) {
  const out = [];
  for (let i = 0; i < Math.min(10, games.length - 8); i++) {
    const prior = games.slice(i + 1), cur = games[i];
    const ctx = { od: null, leagueGA: null, home: cur.atVs === 'vs', restDays: cur.date && prior[0]?.date ? Math.round((cur.date - prior[0].date) / 864e5) : 5, oppAbbr: cur.opp };
    const pred = { SHOT: predictSoccerStat('SHOT', prior, ctx).pred, SOG: predictSoccerStat('SOG', prior, ctx).pred };
    for (const x of fpPlayerMarkets(pred, prior.slice(0, 10), target)) out.push({ m: x.m, hit: (cur.vals[FP_PLAYER[x.m].key] ?? 0) >= FP_PLAYER[x.m].k });
  }
  return out;
}

// Probabilidad de cada mercado con la tabla de marcadores 0–8 de Poisson
function fpModel(lh, la) {
  const out = Object.fromEntries(Object.keys(FP_MARKETS).map((k) => [k, 0]));
  let t = 0;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const p = pois(lh, i) * pois(la, j); t += p;
    for (const k in FP_MARKETS) if (FP_MARKETS[k].ev(i, j)) out[k] += p;
  }
  for (const k in out) out[k] /= t;
  return out;
}

// Picks de un partido: gh/ga = partidos anteriores de local y visitante
// Calibración con la temporada 2025-26 completa (1.043 partidos de las 5 grandes ligas): la media de modelo
// e historial era optimista (prometía 92,7% y acertaba 85,8%). Regresión lineal del acierto real sobre esa media.
const FP_CAL = [0.102, 0.846];
const fpCal = (raw) => FP_CAL[0] + FP_CAL[1] * raw;

function fpPicks(gh, ga, mu, target) {
  if (gh.length < 5 || ga.length < 5 || !mu) return [];
  const [lh, la] = expectedGoals(gh, ga, mu, true);
  const pm = fpModel(lh, la);
  // En la Champions los partidos vienen de la liga de cada equipo: el historial usa el marcador real (raw)
  const rh = gh.slice(-FP_HIST).map((g) => g.raw || g), ra = ga.slice(-FP_HIST).map((g) => g.raw || g);
  const out = [];
  for (const [k, M] of Object.entries(FP_MARKETS)) {
    const hits = rh.filter(M.hist[0]).length + ra.filter(M.hist[1]).length, n = rh.length + ra.length;
    const pe = (hits + 1) / (n + 2);
    const raw = (pm[k] + pe) / 2, p = fpCal(raw);
    if (pm[k] >= FP_FLOOR && pe >= FP_FLOOR && p >= target) out.push({ key: k, pm: pm[k], pe, raw, p, hits, n, lh, la });
  }
  return out;
}

const fpLoad = () => { try { return JSON.parse(localStorage.getItem(FP_STORE)) || []; } catch { return []; } };
// Partidos terminados de los últimos FP_BT_DAYS días (más muestra que el backtest general de 3 semanas)
async function fpPast(league) {
  const today = new Date();
  const days = Array.from({ length: FP_BT_DAYS }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - 1 - i); return ymd(d); });
  const res = await pool(days, 10, (d) => api(`site/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${d}`).catch(() => ({ events: [] })));
  const seen = new Set();
  return res.flatMap((r) => r?.events || []).filter((e) => e.competitions?.[0]?.status?.type?.completed && !seen.has(e.id) && seen.add(e.id));
}

// Champions: pocos partidos por equipo, así que se usa su liga (de las 5 grandes) con los goles
// reescalados a la media de la Champions. Backtest (dic. 2026): 12 picks, 91,7% de acierto.
const FP_DOMESTIC = ['esp.1', 'eng.1', 'ita.1', 'ger.1', 'fra.1'];
async function fpUclHistory(teamIds, muU) {
  const muD = Object.fromEntries(await Promise.all(FP_DOMESTIC.map(async (k) => [k, (await soccerContext(LEAGUES[k]).catch(() => null))?.leagueGA])));
  return new Map(await pool(teamIds, 6, async (id) => {
    let best = [], bk = null;
    for (const k of FP_DOMESTIC) { const g = await teamMatches(LEAGUES[k], id).catch(() => []); if (g.length > best.length) { best = g; bk = k; } }
    if (!bk || !muD[bk] || !muU) return [id, []];
    const r = muU / muD[bk];
    return [id, best.map((g) => ({ ...g, gf: g.gf * r, ga: g.ga * r, raw: g, dom: bk }))];
  }));
}

const fpSave = (l) => { try { localStorage.setItem(FP_STORE, JSON.stringify(l.slice(-400))); } catch { /* sin espacio */ } };

// Guarda los picks nuevos; quita los pendientes de partidos futuros que ya no cumplen
function fpRecord(league, picks) {
  const list = fpLoad();
  const now = Date.now();
  const ids = new Set(picks.map((x) => x.id));
  const kept = list.filter((x) => x.res != null || x.league !== league.slug || new Date(x.date) < now || ids.has(x.id));
  const have = new Set(kept.map((x) => x.id));
  // Completa el partido de los picks guardados con versiones anteriores
  const byId = new Map(picks.map((x) => [x.id, x]));
  for (const x of kept) if (x.res == null && !x.ev && byId.get(x.id)?.ev) x.ev = byId.get(x.id).ev;
  for (const x of picks) if (!have.has(x.id)) kept.push({ id: x.id, league: league.slug, pid: x.pid, ev: x.ev, ymd: x.ymd, key: x.key, label: x.label, match: x.match, p: x.p, date: x.date.toISOString(), res: null });
  fpSave(kept);
}

// Marca con el resultado real los picks de partidos ya terminados
async function fpResolve(league) {
  const list = fpLoad();
  const due = list.filter((x) => x.res == null && !x.pid && x.league === league.slug && Date.now() - new Date(x.date) > 2.5 * 3600e3);
  const days = [...new Set(due.map((x) => x.ymd))];
  const boards = await Promise.all(days.map((d) => api(`site/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${d}`).catch(() => ({ events: [] }))));
  const evs = new Map(boards.flatMap((b) => b.events || []).map((e) => [String(e.id), e]));
  for (const x of due) {
    const e = evs.get(String(x.ev));
    const c = e?.competitions?.[0];
    if (!c) { if (Date.now() - new Date(x.date) > 4 * 864e5) x.res = 'V'; continue; }
    if (/postponed|canceled|suspended/i.test(c.status?.type?.name || '')) { x.res = 'V'; continue; }
    if (!c.status?.type?.completed) continue;
    const H = c.competitors.find((t) => t.homeAway === 'home'), A = c.competitors.find((t) => t.homeAway === 'away');
    const h = scoreOf(H), a = scoreOf(A);
    if (isNaN(h) || isNaN(a)) continue;
    x.score = `${h}–${a}`;
    x.res = FP_MARKETS[x.key]?.ev(h, a) ? 'W' : 'L';
  }
  // Picks de jugador: con las estadísticas del jugador en el resumen del partido (en la Champions,
  // su registro partido a partido solo trae la liga, así que no sirve para resolverlos)
  const pdue = list.filter((x) => x.res == null && x.pid && x.league === league.slug && Date.now() - new Date(x.date) > 2.5 * 3600e3);
  for (const ev of new Set(pdue.map((x) => x.ev).filter(Boolean))) {
    const s = await api(`site/site/v2/sports/soccer/${league.slug}/summary?event=${ev}`).catch(() => null);
    const c = s?.header?.competitions?.[0];
    if (!c) continue;
    const post = /postponed|canceled|suspended/i.test(c.status?.type?.name || '');
    if (!post && !c.status?.type?.completed) continue;
    const players = (s.rosters || []).flatMap((r) => r.roster || []);
    for (const x of pdue.filter((y) => String(y.ev) === String(ev))) {
      const M = FP_PLAYER[x.key];
      const pl = players.find((y) => String(y.athlete?.id) === String(x.pid));
      const stat = (k) => +(pl?.stats?.find((y) => y.abbreviation === k)?.value ?? 0);
      if (post || !pl || !M || !stat('APP')) { x.res = 'V'; continue; }
      x.val = stat(M.key); x.res = x.val >= M.k ? 'W' : 'L';
    }
  }
  // Picks antiguos sin partido guardado: se anulan pasados 4 días
  for (const x of pdue) if (!x.ev && Date.now() - new Date(x.date) > 4 * 864e5) x.res = 'V';
  fpSave(list);
  return list;
}

async function renderSoccerSafePicks(league) {
  loading();
  const page = location.hash;
  const [events, past, ctx] = await Promise.all([upcomingEvents(league), fpPast(league).catch(() => []), soccerContext(league).catch(() => null)]);
  if (location.hash !== page) return;
  await fpResolve(league).catch(() => {});
  const mu = ctx?.leagueGA;
  const name = (c) => c.team?.shortDisplayName || c.team?.displayName || '?';
  const sides = (c) => [c.competitors.find((x) => x.homeAway === 'home'), c.competitors.find((x) => x.homeAway === 'away')];

  // Historial de cada equipo (una sola petición por equipo, compartida por próximos y pasados)
  const teamIds = new Set();
  for (const e of [...events, ...past]) for (const c of e.competitions[0].competitors) teamIds.add(String(c.id));
  const isUcl = league.zones === 'ucl';
  const hist = isUcl ? await fpUclHistory([...teamIds], mu)
    : new Map(await pool([...teamIds], 6, async (id) => [id, await teamMatches(league, id).catch(() => [])]));
  if (location.hash !== page) return;

  const upcoming = events.filter((e) => e.competitions[0].status?.type?.state === 'pre').map((e) => {
    const [H, A] = sides(e.competitions[0]);
    return { e, H, A, date: new Date(e.date), gh: hist.get(String(H.id)) || [], ga: hist.get(String(A.id)) || [] };
  });
  const played = past.map((e) => {
    const [H, A] = sides(e.competitions[0]);
    const date = new Date(e.date), before = (l) => l.filter((g) => g.date < date - 3600e3);
    return { e, H, A, date, h: scoreOf(H), a: scoreOf(A), gh: before(hist.get(String(H.id)) || []), ga: before(hist.get(String(A.id)) || []) };
  }).filter((x) => !isNaN(x.h) && !isNaN(x.a));

  // Jugadores: máximos goleadores y asistentes con partido en los próximos días
  const lstats = await api(`site/site/v2/sports/soccer/${league.slug}/statistics`).catch(() => null);
  const byId = new Map();
  for (const n of ['goalsLeaders', 'assistsLeaders']) for (const l of (lstats?.stats?.find((x) => x.name === n)?.leaders || []).slice(0, 15)) {
    if (l.athlete?.team?.id && !byId.has(l.athlete.id)) byId.set(l.athlete.id, { id: l.athlete.id, name: l.athlete.displayName, team: l.athlete.team.displayName || '', teamId: l.athlete.team.id, teamLogo: teamLogo(l.athlete.team) });
  }
  const horizon = Date.now() + DAYS_AHEAD * 864e5;
  const preds = (await pool([...byId.values()], 6, (p) => predictScorer(league, p, ctx?.defense || {}, mu)))
    .filter((r) => r && r.stats && r.games && r.nextDate > Date.now() && r.nextDate < horizon);
  if (location.hash !== page) return;

  const compute = (target) => {
    const picks = [];
    for (const m of upcoming) for (const x of fpPicks(m.gh, m.ga, mu, SP_TARGET)) {
      picks.push({ ...x, m, id: `${m.e.id}:${x.key}`, ev: m.e.id, ymd: ymd(m.date), date: m.date,
        label: FP_MARKETS[x.key].label(name(m.H), name(m.A)), match: `${name(m.H)} – ${name(m.A)}` });
    }
    const backtest = [];
    for (const m of played) for (const x of fpPicks(m.gh, m.ga, mu, SP_TARGET)) backtest.push({ key: x.key, p: x.p, hit: FP_MARKETS[x.key].ev(m.h, m.a) });
    const ppicks = [], pback = [];
    for (const r of preds) {
      const pred = { SHOT: r.stats.SHOT.pred, SOG: r.stats.SOG.pred };
      for (const x of fpPlayerMarkets(pred, r.games.slice(0, 10), target)) {
        ppicks.push({ ...x, r, pid: r.p.id, ev: r.ev, key: x.m, id: `${r.p.id}:${ymd(r.nextDate)}:${x.m}`, ymd: ymd(r.nextDate), date: r.nextDate,
          label: `${r.p.name}: ${FP_PLAYER[x.m].label.toLowerCase()}`, match: `${r.p.team} ${r.home ? 'vs' : '@'} ${r.opp.name || ''}` });
      }
      pback.push(...fpPlayerBacktest(r.games, target));
    }
    return { picks, backtest, ppicks, pback };
  };
  const levels = {};
  const atLevel = (t) => (levels[t] ||= compute(t));
  fpRecord(league, [...atLevel(SP_TARGET).picks, ...atLevel(SP_TARGET).ppicks]);
  const trackAll = fpLoad().filter((x) => x.league === league.slug);

  const state = { mk: 'ALL', sort: 'p', one: true, level: SP_TARGET };
  const pct = (x) => fmt(x * 100, 0) + '%';
  const odds = (p) => fmt(1 / p, 2);
  const when = (d) => d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

  const draw = () => {
    clickHandlers = [];
    const { picks, backtest, ppicks, pback } = atLevel(state.level);
    // Jugadores: el pick más probable de cada uno (sus mercados van muy ligados)
    const pBest = new Map();
    for (const x of [...ppicks].sort((a, b) => b.p - a.p)) if (!pBest.has(x.pid)) pBest.set(x.pid, x);
    const pshown = [...pBest.values()].sort((a, b) => (state.sort === 'date' ? a.date - b.date : b.p - a.p));
    const pbHit = pback.length ? pback.filter((x) => x.hit).length / pback.length : null;
    const list = picks.filter((x) => state.mk === 'ALL' || x.key === state.mk)
      .sort((a, b) => (state.sort === 'date' ? a.date - b.date || b.p - a.p : state.sort === 'odds' ? a.p - b.p : b.p - a.p));
    // Un pick por partido: los mercados de un mismo partido se cumplen o fallan juntos
    const perMatch = new Map();
    for (const x of [...list].sort((a, b) => b.p - a.p)) { if (!perMatch.has(x.ev)) perMatch.set(x.ev, { best: x, n: 0 }); perMatch.get(x.ev).n++; }
    const shown = state.one ? list.filter((x) => perMatch.get(x.ev).best === x) : list;
    const legs = [...perMatch.values()].map((v) => v.best).sort((a, b) => b.p - a.p).slice(0, 4);
    const bt = state.mk === 'ALL' ? backtest : backtest.filter((x) => x.key === state.mk);
    const btHit = bt.length ? bt.filter((x) => x.hit).length / bt.length : null;
    const res = trackAll.filter((x) => x.res === 'W' || x.res === 'L');
    const trHit = res.length ? res.filter((x) => x.res === 'W').length / res.length : null;
    // Acierto del backtest por mercado
    const byMk = Object.keys(FP_MARKETS).map((k) => { const b = backtest.filter((x) => x.key === k); return { k, n: b.length, hit: b.length ? b.filter((x) => x.hit).length / b.length : null }; }).filter((x) => x.n);

    app.innerHTML = pageHead({ title: 'Picks de alta probabilidad', logo: league.logo,
      sub: `Mercados con un 90% o más de probabilidad calibrada · ${league.name} · próximos ${DAYS_AHEAD} días`,
      controls: field('Mercado', `<select id="fpmk"><option value="ALL">Todos</option>${Object.entries(FP_MARKETS).map(([k, M]) => `<option value="${k}" ${k === state.mk ? 'selected' : ''}>${M.name}</option>`).join('')}</select>`) +
        field('Exigencia (jugadores)', `<select id="fplevel">${SP_LEVELS.map((l) => `<option value="${l.t}" ${l.t === state.level ? 'selected' : ''}>${l.name}</option>`).join('')}</select>`) +
        field('Ordenar por', `<select id="fpsort"><option value="p" ${state.sort === 'p' ? 'selected' : ''}>Probabilidad</option><option value="odds" ${state.sort === 'odds' ? 'selected' : ''}>Mejor cuota</option><option value="date" ${state.sort === 'date' ? 'selected' : ''}>Fecha del partido</option></select>`) }) +
      `<div class="kpis">
        <div class="kpi"><span>Picks de 90%+</span><b>${list.length}</b><small>${perMatch.size} partidos distintos de ${upcoming.length}</small></div>
        <div class="kpi" data-tip="Backtest|Se repite la selección en los partidos de los últimos 60 días usando solo los partidos de antes"><span>Acierto en el backtest</span><b>${btHit == null ? '–' : cu(btHit * 100, 0, '%')}</b><small>${bt.filter((x) => x.hit).length} de ${bt.length} picks pasados${bt.length && bt.length < 30 ? ' · muestra pequeña' : ''}</small></div>
        <div class="kpi" data-tip="Seguimiento real|Picks guardados en este navegador y resueltos con el marcador final"><span>Seguimiento real</span><b>${trHit == null ? '–' : cu(trHit * 100, 0, '%')}</b><small>${res.filter((x) => x.res === 'W').length}-${res.filter((x) => x.res === 'L').length} · ${trackAll.filter((x) => x.res == null).length} pendientes</small></div>
        <div class="kpi" data-tip="Picks de jugadores|Backtest: se rehacen los últimos 10 partidos de cada goleador y asistente con los datos de antes"><span>Picks de jugadores</span><b>${pshown.length}</b><small>backtest ${pbHit == null ? '–' : pct(pbHit)} · ${pback.length} picks pasados${pback.length && pback.length < 30 ? ' · muestra pequeña' : ''}</small></div>
      </div>
      <div class="card"><div class="card-head"><div><h2>Picks de partido con 90% o más</h2><div class="sub">La cuota justa es 1 ÷ probabilidad: solo merece la pena si la casa paga más que eso</div></div>
        <label class="sp-toggle"><input type="checkbox" id="fpone" ${state.one ? 'checked' : ''}> Solo el mejor pick de cada partido</label></div>
        ${shown.length ? `<div class="sp-grid">${shown.map((x) => `<article class="sp-card">
            <header><img class="face fp-crest" src="${esc(teamLogo(x.m.H.team || {}))}" alt="" ${imgFallback}>
              <div><a href="#/${league.slug}/comparar/${x.m.H.id}-${x.m.A.id}"><b>${esc(x.match)}</b></a><small>${esc(when(x.date))}</small></div>
              <span class="sp-prob" data-tip="Probabilidad calibrada|Modelo ${pct(x.pm)} · historial ${pct(x.pe)} · media ${pct(x.raw)}, ajustada con la temporada pasada">${pct(x.p)}</span></header>
            <div class="sp-line"><b class="fp-mk">${esc(x.label)}</b></div>
            <div class="sp-meter"><i style="width:${x.p * 100}%"></i></div>
            <div class="factors">
              ${state.one && perMatch.get(x.ev).n > 1 ? `<span class="factor neutral" data-tip="Más picks de este partido|Desmarca «Solo el mejor pick» para verlos. Los mercados de un mismo partido suelen fallar a la vez.">+${perMatch.get(x.ev).n - 1} pick${perMatch.get(x.ev).n > 2 ? 's' : ''}</span>` : ''}
              <span class="factor neutral" data-tip="Historial|Se cumplió en ${x.hits} de los últimos ${x.n} partidos de los dos equipos">Últimos ${x.n}: ${x.hits}/${x.n}</span>
              <span class="factor neutral" data-tip="Goles esperados|${esc(name(x.m.H))} ${fmt(x.lh, 2)} – ${fmt(x.la, 2)} ${esc(name(x.m.A))}">xG ${fmt(x.lh, 1)}–${fmt(x.la, 1)}</span>
              <span class="factor neutral" data-tip="Cuota justa|1 ÷ ${pct(x.p)}. Por debajo de esta cuota la apuesta pierde valor a la larga.">Cuota justa ${odds(x.p)}</span>
            </div></article>`).join('')}</div>`
          : `<div class="empty">${upcoming.length ? ((() => { const cov = upcoming.filter((m) => m.gh.length >= 5 && m.ga.length >= 5).length;
            return `Ningún mercado llega al 90% en los próximos partidos. De ${upcoming.length}, ${cov} tienen datos suficientes de los dos equipos${isUcl ? ' en su liga' : ''} y en ninguno coinciden el modelo y el historial.${cov < upcoming.length ? (isUcl ? ' El resto tiene algún equipo de fuera de las 5 grandes ligas.' : ' El resto tiene algún equipo con menos de 5 partidos.') : ''}`; })()) : `No hay partidos de ${esc(league.name)} en los próximos ${DAYS_AHEAD} días.`}</div>`}
      </div>
      <div class="card"><div class="card-head"><div><h2>Picks de jugadores</h2><div class="sub">Máximos goleadores y asistentes con partido en los próximos ${DAYS_AHEAD} días · el pick más probable de cada uno</div></div></div>
        ${pshown.length ? `<div class="sp-grid">${pshown.map((x) => { const M = FP_PLAYER[x.m], st = x.r.stats[M.key]; return `<article class="sp-card">
            <header><img class="face fp-crest" src="${esc(x.r.p.teamLogo || '')}" alt="" ${imgFallback}>
              <div><a href="#/${league.slug}/jugador/${esc(x.pid)}"><b>${esc(x.r.p.name)}</b></a><small>${esc(x.match)} · ${esc(when(x.date))}</small></div>
              <span class="sp-prob" data-tip="Probabilidad combinada|Modelo ${pct(x.pm)} · historial ${pct(x.pe)}">${pct(x.p)}</span></header>
            <div class="sp-line"><b class="fp-mk">${esc(M.label)}</b></div>
            <div class="sp-meter"><i style="width:${x.p * 100}%"></i></div>
            <div class="factors">
              <span class="factor neutral" data-tip="Historial|Lo consiguió en ${x.hits} de sus últimos ${x.n} partidos">Últimos ${x.n}: ${x.hits}/${x.n}</span>
              <span class="factor neutral" data-tip="Predicción del modelo|${fmt(st.pred, 2)} ${esc(SOC_PRED_STATS[M.key].unit)} · media de la temporada ${fmt(st.season, 2)}">Previsto ${fmt(st.pred, 1)} ${esc(SOC_PRED_STATS[M.key].short)}</span>
              <span class="factor neutral" data-tip="Cuota justa|1 ÷ ${pct(x.p)}">Cuota justa ${odds(x.p)}</span>
            </div></article>`; }).join('')}</div>`
          : `<div class="empty">Ningún goleador o asistente llega a este nivel en su próximo partido.</div>`}
        <p class="note">ⓘ Si el jugador no sale de titular, la apuesta puede perderse o anularse según la casa: mira las alineaciones antes del partido.</p></div>
      ${legs.length >= 2 ? `<div class="card"><div class="card-head"><div><h2>Combinada sugerida</h2><div class="sub">El pick más fiable de partidos distintos</div></div></div>
        <div class="sp-combo">${legs.map((x, i) => `<div class="sp-leg"><span class="sp-n">${i + 1}</span><img class="face fp-crest" src="${esc(teamLogo(x.m.H.team || {}))}" alt="" ${imgFallback}><div><b>${esc(x.label)}</b><small>${esc(x.match)}</small></div><span class="sp-prob">${pct(x.p)}</span></div>`).join('')}</div>
        <div class="sp-combo-p">${[2, 3, 4].filter((n) => n <= legs.length).map((n) => { const p = legs.slice(0, n).reduce((m, x) => m * x.p, 1); return `<div><span>${n} picks (1–${n}) · cuota justa ${odds(p)}</span><b>${pct(p)}</b></div>`; }).join('')}</div>
        <p class="note">ⓘ La probabilidad de una combinada es el producto de cada pick: cuantos más metas, más baja.</p></div>` : ''}
      ${byMk.length ? `<div class="card"><div class="card-head"><div><h2>Acierto por mercado</h2><div class="sub">Backtest de los últimos 60 días en ${esc(league.name)}</div></div></div>
        ${hbars(byMk.map((x) => ({ label: FP_MARKETS[x.k].name, value: x.hit * 100, display: `${pct(x.hit)} · ${x.n}`, tip: `${FP_MARKETS[x.k].name}|${Math.round(x.hit * x.n)} de ${x.n} picks acertados` })), { max: 100 })}</div>` : ''}
      <div class="card"><div class="card-head"><div><h2>Seguimiento de los picks</h2><div class="sub">Se guardan solos en este navegador y se marcan con el marcador final</div></div>
        ${trackAll.length ? '<button type="button" class="more-btn" id="fpclear">Borrar historial</button>' : ''}</div>
        ${trackAll.length ? `<div class="sp-track">${trackAll.slice().reverse().slice(0, 30).map((x) => {
          const st = x.res === 'W' ? ['ok', '✓'] : x.res === 'L' ? ['ko', '✗'] : x.res === 'V' ? ['vd', '–'] : ['pd', '·'];
          return `<div class="sp-tr ${st[0]}"><span class="bt-ico">${st[1]}</span><b>${esc(x.label)}</b><span></span>
            <small>${esc(x.match)}${x.score ? ` · ${esc(x.score)}` : ''}${x.val != null ? ` · hizo ${x.val}` : ''}${x.res === 'V' ? (x.pid ? ' · no jugó' : ' · aplazado') : ''} · ${fmt(x.p * 100, 0)}% · ${new Date(x.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</small></div>`;
        }).join('')}</div>` : '<div class="empty">Aún no hay picks guardados. Vuelve después de los partidos para ver cuántos se cumplieron</div>'}
      </div>
      <div class="card method"><h2>¿Cómo se eligen?</h2>
        <ol>
          <li><b>Modelo:</b> goles esperados de cada equipo con su ataque, la defensa del rival y el factor casa/fuera${mu ? ` (media de la liga: ${fmt(mu, 2)} goles por equipo)` : ''}; con ellos, un modelo de Poisson da la probabilidad de cada marcador y de cada mercado.</li>
          <li><b>Historial:</b> en cuántos de los últimos ${FP_HIST} partidos de cada equipo se habría cumplido ese mercado, suavizado para que un 10 de 10 no cuente como seguro.</li>
          <li><b>Selección:</b> el modelo y el historial tienen que pasar del ${fmt(FP_FLOOR * 100, 0)}% y su media, calibrada, llegar al 90%. Hacen falta al menos 5 partidos de cada equipo${league.zones === 'ucl' ? ' en su liga' : ' en esta competición'}.</li>${league.zones === 'ucl' ? `
          <li><b>Champions:</b> como cada equipo juega pocos partidos de Champions, se usa su liga (solo LaLiga, Premier, Serie A, Bundesliga y Ligue 1) con los goles ajustados a la media de la Champions. Los partidos con un equipo de otra liga no tienen picks. No mide la diferencia de nivel entre ligas.</li>` : ''}
          <li><b>Calibración:</b> con la temporada 2025-26 entera (1.043 partidos de las 5 grandes ligas) la media de modelo e historial resultó optimista: prometía un 92,7% y acertaba un 85,8%. La probabilidad mostrada está corregida con esos datos; con la corrección, los picks de 90%+ acertaron un 94% (85 picks). En los mercados de partido subir la exigencia no mejoraba el acierto, así que solo cambia los picks de jugador.</li>
          <li><b>Jugadores:</b> los máximos goleadores y asistentes con su predicción de tiros (forma, defensa rival, casa/fuera, descanso) y sus últimos 10 partidos, con el mismo doble filtro. Backtest en las 5 grandes ligas: 91% (nivel normal), 93,5% (alta) y 94,6% (máxima). «2 tiros o más» se quitó porque solo acertaba un 82%.</li>
          <li><b>Mercados quitados:</b> «Marca el visitante» se quitó porque fallaba demasiado (72–75% real cuando se esperaba 90%).</li>
          <li><b>Cuota justa:</b> 1 ÷ probabilidad. Si la casa de apuestas paga menos, a la larga se pierde aunque se acierte mucho.</li>
        </ol>
        <p class="note">ⓘ No tiene en cuenta lesiones, rotaciones ni alineaciones. 90% no es 100%: de cada 10 picks, ~1 puede fallar.</p>
      </div>`;
    document.getElementById('fpmk').onchange = (e) => { state.mk = e.target.value; draw(); };
    document.getElementById('fplevel').onchange = (e) => { state.level = +e.target.value; draw(); };
    document.getElementById('fpsort').onchange = (e) => { state.sort = e.target.value; draw(); };
    document.getElementById('fpone').onchange = (e) => { state.one = e.target.checked; draw(); };
    const clr = document.getElementById('fpclear');
    if (clr) clr.onclick = () => { if (confirm('¿Borrar el historial de seguimiento de fútbol de esta competición?')) { fpSave(fpLoad().filter((x) => x.league !== league.slug)); trackAll.length = 0; draw(); } };
  };
  draw();
}
