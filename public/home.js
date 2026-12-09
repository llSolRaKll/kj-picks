/* KJ Picks – Portada: panel con datos en directo
 *  · Cabecera con llamadas a la acción y el máximo anotador de la NBA destacado
 *  · Partidos de la NBA de hoy (marcador en vivo)
 *  · Líderes NBA (puntos, rebotes, asistencias) y máximo goleador de cada liga
 *  · Competiciones con su líder y el top 3
 *  · Accesos a las secciones
 * Cada bloque se carga por separado: si uno falla, el resto se muestra igual.
 */

function renderHome() {
  document.body.className = '';
  const n = Object.keys(LEAGUES).length;
  const sk = (h, count = 1) => `<div class="sk" style="height:${h}px"></div>`.repeat(count);
  app.innerHTML = `
    <section class="home-hero">
      <div class="hero-grid">
        <div class="hero-content">
          <h1>Lo que hará cada jugador en su próximo partido</h1>
          <p>Puntos, rebotes y asistencias previstos para cada estrella de la NBA, y tiros y goles para las grandes ligas de fútbol, calculados con el registro partido a partido de cada jugador.</p>
          <div class="hero-cta">
            <a class="btn btn-primary" href="#/nba/predicciones">Ver predicciones NBA</a>
            <a class="btn btn-ghost" href="#/nba/partidos">Partidos de hoy</a>
          </div>
          <div class="home-meta"><span>Temporada <b>2026-27</b></span><span><b>${n}</b> competiciones</span><span>Datos de ESPN, actualizados cada ~5 min</span></div>
        </div>
        <aside class="hero-side" id="heroFeature">${sk(330)}</aside>
      </div>
    </section>

    <section class="home-sec">
      <div class="sec-head"><div><h2>Partidos NBA de hoy</h2><span class="sub" id="todayDate"></span></div><a class="sec-link" href="#/nba/clasificacion">Clasificación NBA</a></div>
      <div class="games-row" id="todayGames">${sk(118, 5)}</div>
    </section>

    <section class="home-sec">
      <div class="sec-head"><div><h2>Pronósticos de fútbol</h2><span class="sub">Próximos partidos de las grandes ligas · algoritmo KJ Picks</span></div><a class="sec-link" href="#/esp.1/partidos">Todos los partidos</a></div>
      <div class="md-grid" id="homeSoccerPicks">${sk(150, 4)}</div>
      <div id="homeFp"></div>
    </section>

    <div class="home-grid">
      <section class="card home-card" id="nbaLeadersBox">
        <div class="card-head"><div><h2>Líderes NBA</h2><div class="sub">Top 3 por partido</div></div><a class="sec-link" href="#/nba/lideres">Ver todos</a></div>
        <div class="mini-leaders" id="nbaLeaders">${sk(210, 3)}</div>
      </section>
      <section class="card home-card">
        <div class="card-head"><div><h2>Máximos goleadores</h2><div class="sub">El pichichi de cada competición</div></div></div>
        <div class="scorers" id="topScorers">${sk(52, 6)}</div>
      </section>
    </div>

    <section class="home-sec">
      <div class="sec-head"><div><h2>Competiciones</h2><span class="sub">Líder actual y top 3 de cada una</span></div></div>
      <div class="comp-grid">${Object.entries(LEAGUES).map(([k, l]) => `
        <a class="comp-card has-spot" href="#/${k}/clasificacion">${SPOT}
          <div class="comp-top"><img class="comp-logo" src="${esc(l.logo)}" alt="" ${imgFallback}>
            <div><b>${esc(l.name)}</b><span>${esc(l.country || 'Estados Unidos')}</span></div><span class="arrow">${ico('chevron')}</span></div>
          <div class="comp-body" data-comp="${k}">${sk(96)}</div>
        </a>`).join('')}</div>
    </section>

    <section class="home-sec">
      <div class="sec-head"><div><h2>Qué puedes hacer en KJ Picks</h2></div></div>
      <div class="feature-grid">
        ${[
          ['target', 'Picks 90%', 'Líneas de jugador de la NBA y mercados de fútbol que el modelo y el historial dan como 90% o más, con backtest y seguimiento de aciertos', '#/nba/seguros'],
          ['chart', 'Predicciones', 'Puntos, rebotes y asistencias de cada estrella NBA; tiros a puerta, tiros, goles y asistencias de los goleadores', '#/nba/predicciones'],
          ['calendar', 'Partidos', 'Probabilidad de victoria, marcador más probable, hándicap y total de cada partido de la NBA y del fútbol', '#/nba/partidos'],
          ['trophy', 'Líderes', 'Anotadores, asistentes, reboteadores, tapones, robos y pérdidas, siempre actualizados', '#/nba/lideres'],
          ['user', 'Fichas de jugador', 'Medias, porcentajes y gráfico partido a partido de cada jugador, con filtros por temporada', '#/nba/equipos'],
          ['activity', 'Forma y calendario', 'Los últimos 5 resultados de cada equipo y cuándo y contra quién juega su próximo partido', '#/esp.1/equipos'],
        ].map(([icon, t, d, href]) => `<a class="feature has-spot" href="${href}">${SPOT}<span class="f-icon">${ico(icon)}</span><b>${t}</b><p>${d}</p></a>`).join('')}
      </div>
    </section>`;

  const page = location.hash;
  const alive = () => location.hash === page;
  const safe = (fn, boxId, msg = 'No se pudieron cargar los datos') => fn().catch((e) => {
    console.error(e);
    const box = document.getElementById(boxId);
    if (box && alive()) box.innerHTML = `<div class="empty">${msg}</div>`;
  });
  safe(() => homeFeatureAndLeaders(alive), 'nbaLeaders');
  safe(() => homeTodayGames(alive), 'todayGames', 'No se pudieron cargar los partidos');
  safe(() => homeTopScorers(alive), 'topScorers');
  safe(() => homeSoccerPicks(alive), 'homeSoccerPicks', 'No se pudieron cargar los pronósticos');
  Object.keys(LEAGUES).forEach((k) => homeCompetition(k, alive).catch(() => {
    const el = document.querySelector(`[data-comp="${k}"]`);
    if (el) el.innerHTML = '<span class="sub">Clasificación no disponible</span>';
  }));
}

/* ---------- Máximo anotador destacado + líderes NBA ---------- */
async function homeFeatureAndLeaders(alive) {
  const defs = [
    ['offensive.avgPoints', 'Puntos', 'PTS'], ['general.avgRebounds', 'Rebotes', 'REB'], ['offensive.avgAssists', 'Asistencias', 'AST'],
  ];
  const lists = await Promise.all(defs.map(([sort]) => api(`web/common/v3/sports/basketball/nba/statistics/byathlete?limit=3&sort=${sort}:desc`)));
  if (!alive()) return;

  // Destacado: máximo anotador
  const d0 = lists[0], top = d0.athletes[0];
  const ppg = statOf(d0, top, 'offensive.avgPoints'), rpg = statOf(d0, top, 'general.avgRebounds'), apg = statOf(d0, top, 'offensive.avgAssists');
  const gp = statOf(d0, top, 'general.gamesPlayed');
  const feat = document.getElementById('heroFeature');
  if (feat) feat.innerHTML = `
    <div class="feat-card">
      <div class="feat-badge">Máximo anotador de la NBA</div>
      <div class="feat-photo"><img src="${esc(top.athlete.headshot?.href || '')}" alt="" ${imgFallback}>
        ${top.athlete.teamLogos?.[0]?.href ? `<img class="feat-team" src="${esc(top.athlete.teamLogos[0].href)}" alt="" ${imgFallback}>` : ''}</div>
      <b class="feat-name">${esc(top.athlete.displayName)}</b>
      <span class="sub">${esc(top.athlete.teamName || top.athlete.teamShortName || '')} · ${gp ?? '–'} partidos</span>
      <div class="feat-main"><span class="feat-num">${cu(ppg, 1)}</span><span class="feat-unit">puntos por partido</span></div>
      <div class="feat-mini"><div><b>${cu(rpg, 1)}</b><span>REB</span></div><div><b>${cu(apg, 1)}</b><span>AST</span></div><div><b>${cu(statOf(d0, top, 'offensive.fieldGoalPct'), 1, '%')}</b><span>TC%</span></div></div>
      <div class="feat-actions"><a class="btn btn-primary" href="#/nba/jugador/${top.athlete.id}">Ver ficha</a><a class="btn btn-ghost" href="#/nba/predicciones">Su predicción</a></div>
    </div>`;

  // Líderes: top 3 de cada estadística
  const box = document.getElementById('nbaLeaders');
  if (box) box.innerHTML = defs.map(([sort, name, short], i) => {
    const d = lists[i];
    return `<div class="ml-col"><div class="ml-title">${name}</div>${d.athletes.map((a, n) => `
      <a class="ml-row ${n === 0 ? 'first' : ''}" href="#/nba/jugador/${a.athlete.id}">
        <span class="ml-rank">${n + 1}</span><img src="${esc(a.athlete.headshot?.href || '')}" alt="" ${imgFallback}>
        <span class="ml-name" title="${esc(a.athlete.displayName)}">${esc(a.athlete.lastName || a.athlete.shortName || a.athlete.displayName)}<small>${esc(a.athlete.teamShortName || '')}</small></span>
        <b>${fmt(statOf(d, a, sort), 1)}</b></a>`).join('')}<span class="ml-unit">${short} / partido</span></div>`;
  }).join('');
}

/* ---------- Partidos NBA de hoy ---------- */
async function homeTodayGames(alive) {
  const d = await api('site/site/v2/sports/basketball/nba/scoreboard');
  if (!alive()) return;
  const box = document.getElementById('todayGames');
  const dateEl = document.getElementById('todayDate');
  if (dateEl && d.day?.date) dateEl.textContent = new Date(d.day.date + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  if (!box) return;
  const events = (d.events || []).sort((a, b) => {
    const order = { in: 0, pre: 1, post: 2 };
    return (order[a.status?.type?.state] ?? 3) - (order[b.status?.type?.state] ?? 3) || new Date(a.date) - new Date(b.date);
  });
  if (!events.length) { box.innerHTML = '<div class="empty">Hoy no hay partidos de la NBA</div>'; return; }
  box.innerHTML = events.map((e) => {
    const c = e.competitions[0];
    const st = e.status?.type?.state;
    const away = c.competitors.find((x) => x.homeAway === 'away'), home = c.competitors.find((x) => x.homeAway === 'home');
    const winner = st === 'post' ? (+away.score > +home.score ? away : home) : null;
    const row = (t) => `<div class="g-team ${winner && winner !== t ? 'lost' : ''}">
      <img src="${esc(t.team.logo || teamLogo(t.team))}" alt="" ${imgFallback}><span class="g-abbr">${esc(t.team.abbreviation)}</span>
      <small>${esc(t.records?.[0]?.summary || '')}</small>${st === 'pre' ? '' : `<b>${esc(t.score ?? '')}</b>`}</div>`;
    const status = st === 'in' ? `<span class="g-live"><i class="live-dot"></i>${esc(e.status.type.shortDetail || 'En juego')}</span>`
      : st === 'post' ? '<span class="g-final">Final</span>'
      : `<span class="g-time">${new Date(e.date).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>`;
    return `<a class="game ${st === 'in' ? 'is-live' : ''}" href="#/nba/equipo/${home.team.id}">${status}${row(away)}${row(home)}</a>`;
  }).join('');
}

/* ---------- Máximo goleador de cada liga ---------- */
async function homeTopScorers(alive) {
  const soccer = Object.entries(LEAGUES).filter(([, l]) => l.sport === 'soccer');
  const res = await Promise.all(soccer.map(([k, l]) => api(`site/site/v2/sports/soccer/${l.slug}/statistics`).then((d) => [k, l, d]).catch(() => [k, l, null])));
  if (!alive()) return;
  const box = document.getElementById('topScorers');
  if (!box) return;
  const rows = res.map(([k, l, d]) => {
    const top = d?.stats?.find((s) => s.name === 'goalsLeaders')?.leaders?.[0];
    if (!top) return '';
    const mm = /Matches:\s*(\d+)/i.exec(top.displayValue || '');
    return { k, l, top, matches: mm ? +mm[1] : null };
  }).filter(Boolean);
  const max = Math.max(...rows.map((r) => r.top.value), 1);
  box.innerHTML = rows.map(({ k, l, top, matches }) => `
    <a class="scorer ${top.value === max ? 'top' : ''}" href="#/${k}/jugador/${top.athlete.id}">
      <img class="sc-league" src="${esc(l.logo)}" alt="" ${imgFallback}>
      <span class="sc-name"><b>${esc(top.athlete.displayName)}</b><small>${esc(top.athlete.team?.displayName || '')} · ${esc(l.name)}</small></span>
      <span class="sc-bar"><i style="width:${(top.value / max) * 100}%"></i></span>
      <span class="sc-goals"><b>${top.value}</b><small>${matches ? `${matches} PJ` : 'goles'}</small></span>
    </a>`).join('');
}

/* ---------- Líder y top 3 de cada competición ---------- */
async function homeCompetition(key, alive) {
  const l = LEAGUES[key];
  const d = await api(`site/v2/sports/${l.sport}/${l.slug}/standings`);
  if (!alive()) return;
  const el = document.querySelector(`[data-comp="${key}"]`);
  if (!el) return;
  const entries = (d.children?.length ? d.children : [d]).flatMap((g) => g.standings?.entries || []);
  const isNba = l.sport === 'basketball';
  entries.sort((a, b) => isNba ? getStat(b, 'winPercent').v - getStat(a, 'winPercent').v
    : (getStat(a, 'rank').v ?? 99) - (getStat(b, 'rank').v ?? 99) || getStat(b, 'points').v - getStat(a, 'points').v);
  const top3 = entries.slice(0, 3);
  if (!top3.length) { el.innerHTML = '<span class="sub">Clasificación no disponible</span>'; return; }
  const val = (e) => (isNba ? `${getStat(e, 'wins').d}-${getStat(e, 'losses').d}` : `${getStat(e, 'points').d} pts`);
  el.innerHTML = top3.map((e, i) => `<div class="ct-row ${i === 0 ? 'leader' : ''}">
    <span class="ct-pos">${i + 1}</span><img src="${esc(teamLogo(e.team))}" alt="" ${imgFallback}>
    <span class="ct-name">${esc(e.team.shortDisplayName || e.team.displayName)}</span><b>${esc(val(e))}</b></div>`).join('');
}

/* ---------- Pronósticos de fútbol: próximos partidos de las 5 grandes ligas ----------
 * Versión ligera del modelo de Poisson (solo datos de la clasificación) para no hacer
 * decenas de peticiones en la portada. En la sección Partidos de cada liga se usa además la forma reciente. */
async function homeSoccerPicks(alive) {
  const leagues = Object.entries(LEAGUES).filter(([, l]) => l.sport === 'soccer' && l.zones !== 'ucl');
  const today = new Date();
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = new Date(today); d.setDate(d.getDate() + i); return ymd(d); });
  const per = await Promise.all(leagues.map(async ([k, l]) => {
    const [ctx, ...boards] = await Promise.all([soccerContext(l), ...days.map((d) => api(`site/site/v2/sports/soccer/${l.slug}/scoreboard?dates=${d}`).catch(() => ({ events: [] })))]);
    const ev = boards.flatMap((b) => b.events || []).filter((e) => e.competitions?.[0]?.status?.type?.state === 'pre');
    return ev.map((e) => {
      const c = e.competitions[0];
      const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
      const dh = ctx.defense[H.id], da = ctx.defense[A.id], mu = ctx.leagueGA;
      if (!dh?.gf || !da?.gf || !mu || dh.gp < 3 || da.gp < 3) return null;
      const lh = clamp(mu * (dh.gf / mu) * (da.ga / mu) * 1.1, 0.15, 4.5), la = clamp(mu * (da.gf / mu) * (dh.ga / mu) * 0.9, 0.15, 4.5);
      return { k, l, e, H, A, date: new Date(e.date), lh, la, m: matchModel(lh, la) };
    }).filter(Boolean);
  }));
  if (!alive()) return;
  const box = document.getElementById('homeSoccerPicks');
  if (!box) return;
  // Los 2 primeros partidos de cada liga, ordenados por fecha
  const list = per.flatMap((arr) => arr.sort((a, b) => a.date - b.date).slice(0, 2)).sort((a, b) => a.date - b.date).slice(0, 8);
  if (!list.length) { box.innerHTML = '<div class="empty">No hay partidos de liga en los próximos días</div>'; return; }
  const pct = (x) => fmt(x * 100, 0) + '%';
  const nm = (c) => c.team?.shortDisplayName || c.team?.displayName || '?';
  box.innerHTML = list.map((x) => `<a class="card md-card has-spot home-pick" href="#/${x.k}/partidos">${SPOT}
    <div class="hp-top"><img src="${esc(x.l.logo)}" alt="" ${imgFallback}><span>${esc(x.l.name)}</span><em>${esc(whenText(x.date))}</em></div>
    <div class="md-row">
      <span class="md-team"><img src="${esc(teamLogo(x.H.team || {}))}" alt="" ${imgFallback}><b>${esc(nm(x.H))}</b></span>
      <span class="md-mid"><span class="md-time">${x.m.best.i}–${x.m.best.j}</span><small>más probable</small></span>
      <span class="md-team"><img src="${esc(teamLogo(x.A.team || {}))}" alt="" ${imgFallback}><b>${esc(nm(x.A))}</b></span></div>
    <div class="mp-bar sm">
      <i class="w" style="width:${x.m.w * 100}%">${x.m.w > 0.12 ? pct(x.m.w) : ''}</i>
      <i class="d" style="width:${x.m.d * 100}%">${x.m.d > 0.12 ? pct(x.m.d) : ''}</i>
      <i class="l" style="width:${x.m.l * 100}%">${x.m.l > 0.12 ? pct(x.m.l) : ''}</i></div>
    <div class="md-chips"><span>+2,5: <b>${pct(x.m.over)}</b></span><span>Ambos marcan: <b>${pct(x.m.btts)}</b></span></div>
    <div class="hp-pick" data-ev="${esc(x.e.id)}"></div>
  </a>`).join('');

  // Después, sin bloquear: picks 90% (modelo + historial de los dos equipos, como en Picks 90%) de los partidos de los próximos 7 días
  const all = per.flat().sort((a, b) => a.date - b.date).slice(0, 40);
  const found = (await pool(all, 6, async (x) => {
    const [gh, ga, ctx] = await Promise.all([teamMatches(x.l, x.H.id).catch(() => []), teamMatches(x.l, x.A.id).catch(() => []), soccerContext(x.l).catch(() => null)]);
    const best = fpPicks(gh, ga, ctx?.leagueGA, SP_TARGET).sort((a, b) => b.p - a.p)[0];
    return best ? { x, best, label: FP_MARKETS[best.key].label(nm(x.H), nm(x.A)) } : null;
  })).filter((r) => r && r.best);
  if (!alive()) return;
  for (const r of found) {
    const el = document.querySelector(`.hp-pick[data-ev="${CSS.escape(String(r.x.e.id))}"]`);
    if (el) el.innerHTML = `<span class="hp-pick-k">Pick 90%</span><b>${esc(r.label)}</b><span class="hp-pick-p">${pct(r.best.p)}</span>`;
  }
  const fpBox = document.getElementById('homeFp');
  if (fpBox && found.length) fpBox.innerHTML = `<div class="hp-fp"><div class="hp-fp-head"><b>Picks 90% de fútbol</b><span class="sub">Mercados que el modelo y el historial de los dos equipos dan como 90% o más · próximos 7 días</span></div>
    <div class="sp-combo">${found.sort((a, b) => b.best.p - a.best.p).slice(0, 6).map((r) => `<a class="sp-leg" href="#/${r.x.k}/seguros"><img class="face fp-crest" src="${esc(r.x.l.logo)}" alt="" ${imgFallback}><div><b>${esc(r.label)}</b><small>${esc(nm(r.x.H))} – ${esc(nm(r.x.A))} · ${esc(whenText(r.x.date))}</small></div><span class="sp-prob">${pct(r.best.p)}</span></a>`).join('')}</div></div>`;
}
