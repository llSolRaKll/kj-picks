/* KJ Picks – Líderes de fútbol por secciones (como los de la NBA):
 * goleadores, asistentes, goles + asistencias, medias por partido y ranking de equipos. */

async function renderSoccerLeaders(league) {
  loading();
  const [d, st] = await Promise.all([
    api(`site/site/v2/sports/soccer/${league.slug}/statistics`),
    api(`site/v2/sports/soccer/${league.slug}/standings`).catch(() => null),
  ]);
  const season = d.season?.displayName || '';

  // Une goleadores y asistentes en una sola tabla de jugadores (ESPN da "M: 12, G: 15: A: 3")
  const players = new Map();
  for (const name of ['goalsLeaders', 'assistsLeaders']) {
    for (const l of d.stats.find((s) => s.name === name)?.leaders || []) {
      const a = l.athlete; if (!a) continue;
      const txt = (l.shortDisplayValue || '') + ' ' + (l.displayValue || '');
      const num = (re) => { const m = re.exec(txt); return m ? +m[1] : null; };
      const prev = players.get(a.id) || {};
      players.set(a.id, {
        id: a.id, name: a.displayName, team: a.team?.abbreviation || a.team?.shortDisplayName || '', teamName: a.team?.displayName || '',
        img: teamLogo(a.team || {}),
        matches: num(/M(?:atches)?:\s*(\d+)/i) ?? prev.matches ?? null,
        goals: (name === 'goalsLeaders' ? l.value : num(/G(?:oals)?:\s*(\d+)/i)) ?? prev.goals ?? 0,
        assists: (name === 'assistsLeaders' ? l.value : num(/A(?:ssists)?:\s*(\d+)/i)) ?? prev.assists ?? 0,
      });
    }
  }
  const all = [...players.values()].map((p) => ({ ...p, ga: p.goals + p.assists }));
  const maxM = Math.max(...all.map((p) => p.matches || 0), 1);
  const minM = Math.max(3, Math.round(maxM / 3));
  const pg = (p, v) => (p.matches ? v / p.matches : null);

  const SECTIONS = [
    { id: 'goleadores', title: 'Máximos goleadores', icon: '⚽', unit: 'goles', short: 'goles', dec: 0, val: (p) => p.goals },
    { id: 'asistentes', title: 'Máximos asistentes', icon: '🅰️', unit: 'asistencias', short: 'asist.', dec: 0, val: (p) => p.assists },
    { id: 'contribucion', title: 'Goles + asistencias', icon: '🔥', unit: 'goles + asistencias', short: 'G+A', dec: 0, val: (p) => p.ga },
    { id: 'golespp', title: 'Goles por partido', icon: '🎯', unit: 'goles por partido', short: 'goles/p', dec: 2, val: (p) => (p.matches >= minM ? pg(p, p.goals) : null), perGame: true },
    { id: 'asistpp', title: 'Asistencias por partido', icon: '🧠', unit: 'asistencias por partido', short: 'asist./p', dec: 2, val: (p) => (p.matches >= minM ? pg(p, p.assists) : null), perGame: true },
    { id: 'gapp', title: 'G+A por partido', icon: '📈', unit: 'goles + asistencias por partido', short: 'G+A/p', dec: 2, val: (p) => (p.matches >= minM ? pg(p, p.ga) : null), perGame: true },
  ].map((s) => ({ ...s, rows: all.map((p) => ({ ...p, v: s.val(p) })).filter((p) => p.v != null && p.v > 0).sort((a, b) => b.v - a.v || (a.matches ?? 99) - (b.matches ?? 99)) }));
  const expanded = new Set();

  const sectionHtml = (s) => {
    const top = s.rows[0];
    if (!top) return `<section class="card lsec" id="sec-${s.id}"><div class="card-head"><div><h2>${s.icon} ${esc(s.title)}</h2></div></div><div class="empty">Sin datos todavía.</div></section>`;
    const n = expanded.has(s.id) ? 25 : 10;
    const tip = (r) => `${r.name} · ${r.teamName || r.team}|${fmt(r.v, s.dec)} ${s.unit}|${r.goals} goles · ${r.assists} asistencias${r.matches ? ' · ' + r.matches + ' partidos' : ''}`;
    const items = s.rows.slice(1, n).map((r) => ({ label: r.name, sub: r.team, img: r.img, value: r.v, display: fmt(r.v, s.dec), href: `#/${league.slug}/jugador/${r.id}`, tip: tip(r) }));
    return `<section class="card lsec" id="sec-${s.id}">
      <div class="card-head"><div><h2>${s.icon} ${esc(s.title)}</h2><div class="sub">${s.perGame ? `Mínimo ${minM} partidos · ` : ''}${esc(season)}</div></div>
        ${s.rows.length > 10 ? `<button class="more-btn" data-sec="${s.id}" type="button">${expanded.has(s.id) ? 'Ver top 10' : 'Ver top 25'}</button>` : ''}</div>
      <a class="leader-top has-spot" href="#/${league.slug}/jugador/${top.id}">${SPOT}
        <span class="crown">1</span>
        <img src="${esc(top.img || '')}" alt="" ${imgFallback}>
        <div><b>${esc(top.name)}</b><small>${esc(top.teamName || top.team)}${top.matches ? ` · ${top.matches} partidos` : ''} · ${top.goals} G · ${top.assists} A</small></div>
        <div class="leader-val"><b>${cu(top.v, s.dec)}</b><small>${esc(s.short)}</small></div>
      </a>
      ${hbars(items, { start: 2, max: top.v, decimals: s.dec })}
    </section>`;
  };

  // Ranking de equipos a partir de la clasificación
  const teams = [];
  for (const g of (st?.children?.length ? st.children : st ? [st] : [])) {
    for (const e of g.standings?.entries || []) {
      const gp = getStat(e, 'gamesPlayed').v || 0;
      if (!gp) continue;
      const gf = getStat(e, 'pointsFor').v, gaC = getStat(e, 'pointsAgainst').v, w = getStat(e, 'wins').v, t = getStat(e, 'ties').v;
      teams.push({ id: e.team.id, name: e.team.displayName, abbr: e.team.abbreviation, logo: teamLogo(e.team), gp,
        gfpg: gf / gp, gapg: gaC / gp, gdpg: (gf - gaC) / gp, ppg: getStat(e, 'points').v / gp, winPct: w / gp, drawPct: t / gp, gf, gaC });
    }
  }
  const TEAM_STATS = [
    ['gfpg', 'Goles a favor por partido', 2, false], ['gapg', 'Goles en contra por partido (mejor defensa)', 2, true],
    ['gdpg', 'Diferencia de goles por partido', 2, false], ['ppg', 'Puntos por partido', 2, false],
    ['winPct', '% de victorias', 0, false], ['drawPct', '% de empates', 0, false],
  ];
  const tstate = { k: 'gfpg' };
  const teamHtml = () => {
    const [k, label, dec, asc] = TEAM_STATS.find((x) => x[0] === tstate.k);
    const pct = k.endsWith('Pct');
    const rows = [...teams].sort((a, b) => (asc ? a[k] - b[k] : b[k] - a[k]));
    // En "goles en contra" la barra más larga es la mejor defensa: se representa la inversa respecto al peor
    const worst = Math.max(...rows.map((r) => r[k]));
    const items = rows.map((r) => {
      const shown = pct ? r[k] * 100 : r[k];
      return { label: r.name, img: r.logo, value: asc ? Math.max(worst - r[k], 0.001) : shown, display: fmt(shown, dec) + (pct ? '%' : ''),
        href: `#/${league.slug}/equipo/${r.id}`, tip: `${r.name}|${label}: ${fmt(shown, dec)}${pct ? '%' : ''}|${r.gf} GF · ${r.gaC} GC · ${r.gp} partidos` };
    });
    return `<div class="card-head"><div><h2>🏟️ Ranking de equipos</h2><div class="sub">${esc(label)} · ${teams.length} equipos</div></div>
      ${field('Estadística', `<select id="tsort">${TEAM_STATS.map(([kk, n]) => `<option value="${kk}" ${kk === tstate.k ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}</div>
      ${hbars(items)}`;
  };

  const draw = () => {
    clickHandlers = [];
    app.innerHTML = pageHead({ eyebrow: season, title: 'Líderes', sub: `${league.name} · goleadores, asistentes y equipos · pulsa un jugador para ver sus partidos`, logo: league.logo }) +
      `<nav class="sec-nav">${SECTIONS.map((s) => `<a href="javascript:void(0)" data-goto="sec-${s.id}">${s.icon} ${esc(s.title)}</a>`).join('')}${teams.length ? '<a href="javascript:void(0)" data-goto="sec-equipos">🏟️ Equipos</a>' : ''}</nav>
      <div class="lgrid">${SECTIONS.map(sectionHtml).join('')}</div>
      ${teams.length ? `<section class="card" id="sec-equipos">${teamHtml()}</section>` : ''}`;
    document.querySelectorAll('[data-goto]').forEach((a) => { a.onclick = () => document.getElementById(a.dataset.goto)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    bindTeam();
    rebind();
  };
  const bindTeam = () => {
    const sel = document.getElementById('tsort');
    if (sel) sel.onchange = (e) => { tstate.k = e.target.value; document.getElementById('sec-equipos').innerHTML = teamHtml(); bindTeam(); };
  };
  const rebind = () => {
    document.querySelectorAll('.more-btn').forEach((b) => { b.onclick = () => {
      const id = b.dataset.sec; expanded.has(id) ? expanded.delete(id) : expanded.add(id);
      document.getElementById('sec-' + id).outerHTML = sectionHtml(SECTIONS.find((s) => s.id === id));
      rebind();
    }; });
  };
  draw();
}
