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
      <div class="hero-waves" id="heroWaves" aria-hidden="true"></div>
      <div class="hero-grid">
        <div class="hero-content">
          <div class="hero-brand"><span class="emblem"><img src="img/kj-emblem.png" alt="KJ Picks"></span><div><b data-fx="gradient" data-text="KJ Picks">KJ Picks</b><small>NBA Data &amp; Predictions</small></div></div>
          <div class="eyebrow"><span data-fx="shiny">Temporada 2026-27 · datos en directo</span></div>
          <h1><span data-fx="blur" data-text="Datos, líderes y predicciones para cada partido">Datos, líderes y predicciones para cada partido</span></h1>
          <p>Estadísticas de la NBA y de las grandes ligas de fútbol, con el registro partido a partido de cada jugador y un algoritmo que estima su próximo partido.</p>
          <div class="hero-cta">
            <a class="btn btn-primary" href="#/nba/predicciones">🔮 Ver predicciones NBA</a>
            <a class="btn btn-ghost" href="#/nba/lideres">🏆 Líderes NBA</a>
            <a class="btn btn-ghost" href="#/esp.1/clasificacion">⚽ Fútbol</a>
          </div>
          <div class="home-stats"><div><b>${cu(n, 0)}</b><span>Competiciones</span></div><div><b>${cu(2, 0)}</b><span>Deportes</span></div><div><b>${cu(1000, 0, '', '+')}</b><span>Jugadores</span></div></div>
        </div>
        <aside class="hero-side" id="heroFeature">${sk(330)}</aside>
      </div>
    </section>

    <section class="home-sec">
      <div class="sec-head"><div><h2>🏀 Partidos NBA de hoy</h2><span class="sub" id="todayDate"></span></div><a class="sec-link" href="#/nba/clasificacion">Clasificación NBA →</a></div>
      <div class="games-row" id="todayGames">${sk(118, 5)}</div>
    </section>

    <div class="home-grid">
      <section class="card home-card" id="nbaLeadersBox">
        <div class="card-head"><div><h2>🏆 Líderes NBA</h2><div class="sub">Top 3 por partido</div></div><a class="sec-link" href="#/nba/lideres">Ver todos →</a></div>
        <div class="mini-leaders" id="nbaLeaders">${sk(210, 3)}</div>
      </section>
      <section class="card home-card">
        <div class="card-head"><div><h2>⚽ Máximos goleadores</h2><div class="sub">El pichichi de cada competición</div></div></div>
        <div class="scorers" id="topScorers">${sk(52, 6)}</div>
      </section>
    </div>

    <section class="home-sec">
      <div class="sec-head"><div><h2>Competiciones</h2><span class="sub">Líder actual y top 3 de cada una</span></div></div>
      <div class="comp-grid">${Object.entries(LEAGUES).map(([k, l]) => `
        <a class="comp-card has-spot" href="#/${k}/clasificacion">${SPOT}
          <div class="comp-top"><img class="comp-logo" src="${esc(l.logo)}" alt="" ${imgFallback}>
            <div><b>${esc(l.name)}</b><span>${l.group === 'basket' ? '🏀' : '⚽'} ${esc(l.country || 'Estados Unidos')}</span></div><span class="arrow">→</span></div>
          <div class="comp-body" data-comp="${k}">${sk(96)}</div>
        </a>`).join('')}</div>
    </section>

    <section class="home-sec">
      <div class="sec-head"><div><h2>Qué puedes hacer en KJ Picks</h2></div></div>
      <div class="feature-grid">
        ${[
          ['🔮', 'Predicciones', 'Puntos, rebotes y asistencias previstos para el próximo partido de cada estrella NBA, y tiros a puerta de los goleadores.', '#/nba/predicciones'],
          ['🏆', 'Líderes', 'Anotadores, asistentes, reboteadores, tapones, robos y pérdidas, siempre actualizados.', '#/nba/lideres'],
          ['📈', 'Fichas de jugador', 'Medias, porcentajes y gráfico partido a partido de cada jugador, con filtros por temporada.', '#/nba/equipos'],
          ['📅', 'Forma y calendario', 'Los últimos 5 resultados de cada equipo y cuándo y contra quién juega su próximo partido.', '#/esp.1/equipos'],
        ].map(([icon, t, d, href]) => `<a class="feature has-spot" href="${href}">${SPOT}<span class="f-icon">${icon}</span><b>${t}</b><p>${d}</p><span class="f-more">Abrir →</span></a>`).join('')}
      </div>
    </section>`;
  mountHeroWaves();

  const page = location.hash;
  const alive = () => location.hash === page;
  const safe = (fn, boxId, msg = 'No se pudieron cargar los datos.') => fn().catch((e) => {
    console.error(e);
    const box = document.getElementById(boxId);
    if (box && alive()) box.innerHTML = `<div class="empty">${msg}</div>`;
  });
  safe(() => homeFeatureAndLeaders(alive), 'nbaLeaders');
  safe(() => homeTodayGames(alive), 'todayGames', 'No se pudieron cargar los partidos.');
  safe(() => homeTopScorers(alive), 'topScorers');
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
      <div class="feat-badge">🔥 Máximo anotador NBA</div>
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
  if (!events.length) { box.innerHTML = '<div class="empty">Hoy no hay partidos de la NBA.</div>'; return; }
  box.innerHTML = events.map((e) => {
    const c = e.competitions[0];
    const st = e.status?.type?.state;
    const away = c.competitors.find((x) => x.homeAway === 'away'), home = c.competitors.find((x) => x.homeAway === 'home');
    const winner = st === 'post' ? (+away.score > +home.score ? away : home) : null;
    const row = (t) => `<div class="g-team ${winner && winner !== t ? 'lost' : ''}">
      <img src="${esc(t.team.logo || teamLogo(t.team))}" alt="" ${imgFallback}><span class="g-abbr">${esc(t.team.abbreviation)}</span>
      <small>${esc(t.records?.[0]?.summary || '')}</small>${st === 'pre' ? '' : `<b>${esc(t.score ?? '')}</b>`}</div>`;
    const status = st === 'in' ? `<span class="g-live">● ${esc(e.status.type.shortDetail || 'En juego')}</span>`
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
    <a class="scorer" href="#/${k}/jugador/${top.athlete.id}">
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
