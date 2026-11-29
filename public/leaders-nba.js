/* KJ Picks – Líderes NBA por secciones (anotadores, asistentes, reboteadores, tapones, robos, pérdidas) */

const NBA_SECTIONS = [
  { id: 'anotadores', sort: 'offensive.avgPoints', total: 'offensive.points', title: 'Máximos anotadores', icon: '🏀', unit: 'puntos', short: 'PTS' },
  { id: 'asistentes', sort: 'offensive.avgAssists', total: 'offensive.assists', title: 'Máximos asistentes', icon: '🎯', unit: 'asistencias', short: 'AST' },
  { id: 'reboteadores', sort: 'general.avgRebounds', total: 'general.rebounds', title: 'Máximos reboteadores', icon: '💪', unit: 'rebotes', short: 'REB' },
  { id: 'tapones', sort: 'defensive.avgBlocks', total: 'defensive.blocks', title: 'Más tapones', icon: '🛡️', unit: 'tapones', short: 'BLK' },
  { id: 'robos', sort: 'defensive.avgSteals', total: 'defensive.steals', title: 'Más robos', icon: '🧤', unit: 'robos', short: 'STL' },
  { id: 'perdidas', sort: 'offensive.avgTurnovers', total: 'offensive.turnovers', title: 'Más pérdidas de balón', icon: '⚠️', unit: 'pérdidas', short: 'TO', negative: true },
];

// Lee un valor "categoria.nombre" de un atleta de la respuesta byathlete
function statOf(d, a, path) {
  const [cat, name] = path.split('.');
  const ci = d.categories.findIndex((c) => c.name === cat);
  const vi = d.categories[ci]?.names.indexOf(name);
  const c = a.categories.find((x) => x.name === cat) || a.categories[ci];
  return vi >= 0 && c ? +c.values[vi] : null;
}

async function renderNbaLeaders(league) {
  loading();
  const data = await Promise.all(NBA_SECTIONS.map((s) =>
    api(`web/common/v3/sports/basketball/nba/statistics/byathlete?limit=25&sort=${s.sort}:desc`)));
  const season = data[0].requestedSeason?.displayName || '';
  const expanded = new Set();

  const sectionHtml = (s, d) => {
    const rows = d.athletes.map((a) => ({
      id: a.athlete.id, name: a.athlete.displayName, team: a.athlete.teamShortName, img: a.athlete.headshot?.href,
      avg: statOf(d, a, s.sort), total: statOf(d, a, s.total), gp: statOf(d, a, 'general.gamesPlayed'),
    }));
    const top = rows[0];
    const n = expanded.has(s.id) ? 25 : 10;
    const items = rows.slice(1, n).map((r) => ({
      label: r.name, sub: r.team, img: r.img, face: true, value: r.avg, display: fmt(r.avg, 1), href: `#/nba/jugador/${r.id}`,
      tip: `${r.name} · ${r.team}|${fmt(r.avg, 1)} ${s.unit} por partido|${r.total != null ? fmt(r.total, 0) + ' ' + s.unit + ' en total · ' : ''}${r.gp ?? '–'} partidos`,
    }));
    // El 1º va destacado arriba; las barras empiezan en el puesto 2 con la escala del líder
    const bars = hbars(items, { start: 2, max: top.avg });
    return `<section class="card lsec ${s.negative ? 'neg-stat' : ''}" id="sec-${s.id}">
      <div class="card-head"><div><h2>${s.icon} ${esc(s.title)}</h2><div class="sub">${esc(s.unit[0].toUpperCase() + s.unit.slice(1))} por partido · ${esc(season)}</div></div>
        <button class="more-btn" data-sec="${s.id}" type="button">${expanded.has(s.id) ? 'Ver top 10' : 'Ver top 25'}</button></div>
      <a class="leader-top has-spot" href="#/nba/jugador/${top.id}">${SPOT}
        <span class="crown">1</span>
        <img src="${esc(top.img || '')}" alt="" ${imgFallback}>
        <div><b>${esc(top.name)}</b><small>${esc(top.team)} · ${top.gp ?? '–'} partidos${top.total != null ? ` · ${fmt(top.total, 0)} ${esc(s.unit)} en total` : ''}</small></div>
        <div class="leader-val"><b>${cu(top.avg, 1)}</b><small>${esc(s.short)} / partido</small></div>
      </a>
      ${bars}
    </section>`;
  };

  const draw = () => {
    clickHandlers = [];
    app.innerHTML = pageHead({ eyebrow: season, title: 'Líderes', sub: 'NBA · medias por partido de jugadores cualificados · pulsa un jugador para ver sus partidos', logo: league.logo }) +
      `<nav class="sec-nav">${NBA_SECTIONS.map((s) => `<a href="javascript:void(0)" data-goto="sec-${s.id}">${s.icon} ${esc(s.title)}</a>`).join('')}<a href="javascript:void(0)" data-goto="sec-otras">📋 Otras estadísticas</a></nav>
      <div class="lgrid">${NBA_SECTIONS.map((s, i) => sectionHtml(s, data[i])).join('')}</div>
      <section class="card" id="sec-otras"><div id="otherStats"></div></section>`;
    document.querySelectorAll('[data-goto]').forEach((a) => { a.onclick = () => document.getElementById(a.dataset.goto)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    drawOther();
  };
  const rebind = () => {
    document.querySelectorAll('.more-btn').forEach((b) => { b.onclick = () => {
      const id = b.dataset.sec; expanded.has(id) ? expanded.delete(id) : expanded.add(id);
      const i = NBA_SECTIONS.findIndex((s) => s.id === id);
      document.getElementById('sec-' + id).outerHTML = sectionHtml(NBA_SECTIONS[i], data[i]);
      rebind();
    }; });
  };

  // Ranking de cualquier otra estadística (porcentajes, triples, minutos…)
  const others = NBA_LEADER_STATS.filter(([k]) => !NBA_SECTIONS.some((s) => s.sort === k));
  const ostate = { sort: others[0][0] };
  const drawOther = async () => {
    const box = document.getElementById('otherStats');
    if (!box) return;
    const label = others.find((o) => o[0] === ostate.sort)[1];
    box.innerHTML = `<div class="card-head"><div><h2>📋 Otras estadísticas</h2><div class="sub">Top 25 · ${esc(label)}</div></div>
      ${field('Estadística', `<select id="osort">${others.map(([k, n]) => `<option value="${k}" ${k === ostate.sort ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}</div>
      <div class="sk" style="height:300px"></div>`;
    document.getElementById('osort').onchange = (e) => { ostate.sort = e.target.value; drawOther(); };
    try {
      const d = await api(`web/common/v3/sports/basketball/nba/statistics/byathlete?limit=25&sort=${ostate.sort}:desc`);
      const sk = box.querySelector('.sk');
      if (!sk) return;
      sk.outerHTML = hbars(d.athletes.map((a) => {
        const v = statOf(d, a, ostate.sort);
        return { label: a.athlete.displayName, sub: a.athlete.teamShortName, img: a.athlete.headshot?.href, face: true, value: v, display: fmt(v, 1), href: `#/nba/jugador/${a.athlete.id}`,
          tip: `${a.athlete.displayName} · ${a.athlete.teamShortName}|${label}: ${fmt(v, 1)}` };
      }));
    } catch (e) { box.querySelector('.sk')?.replaceWith(Object.assign(document.createElement('div'), { className: 'empty', textContent: 'No se pudieron cargar los datos.' })); }
  };

  draw();
  rebind();
}
