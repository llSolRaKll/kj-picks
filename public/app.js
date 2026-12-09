/* KJ Picks – estadísticas NBA y fútbol (datos: API pública de ESPN vía proxy local) */

const LL = (id) => `https://a.espncdn.com/i/leaguelogos/soccer/500/${id}.png`;
const LEAGUES = {
  nba:              { sport: 'basketball', slug: 'nba', name: 'NBA', group: 'basket', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nba.png', color: '#1d428a', zones: 'nba' },
  'esp.1':          { sport: 'soccer', slug: 'esp.1', name: 'LaLiga', country: 'España', group: 'futbol', logo: LL(15), color: '#ff4b44', zones: 'liga' },
  'eng.1':          { sport: 'soccer', slug: 'eng.1', name: 'Premier League', country: 'Inglaterra', group: 'futbol', logo: LL(23), color: '#7b2fd0', zones: 'liga' },
  'ita.1':          { sport: 'soccer', slug: 'ita.1', name: 'Serie A', country: 'Italia', group: 'futbol', logo: LL(12), color: '#1f6fe0', zones: 'liga' },
  'ger.1':          { sport: 'soccer', slug: 'ger.1', name: 'Bundesliga', country: 'Alemania', group: 'futbol', logo: LL(10), color: '#e2231a', zones: 'liga' },
  'fra.1':          { sport: 'soccer', slug: 'fra.1', name: 'Ligue 1', country: 'Francia', group: 'futbol', logo: LL(9), color: '#2fbfe0', zones: 'liga' },
  'uefa.champions': { sport: 'soccer', slug: 'uefa.champions', name: 'Champions League', country: 'Europa', group: 'futbol', logo: LL(2), color: '#2a5bd7', zones: 'ucl' },
};
const GROUPS = { basket: { name: 'Baloncesto', icon: '' }, futbol: { name: 'Fútbol', icon: '' } };
const VIEWS = [
  { id: 'clasificacion', name: 'Clasificación' },
  { id: 'lideres', name: 'Líderes' },
  { id: 'equipos', name: 'Equipos' },
  { id: 'partidos', name: 'Partidos' },
  { id: 'comparar', name: 'Comparar' },
  { id: 'predicciones', name: 'Predicciones' },
  { id: 'seguros', name: 'Picks 90%' },
];
const viewsFor = (league) => VIEWS.filter((v) => !(v.noUcl && league.zones === 'ucl') && !(v.soccerOnly && league.sport !== 'soccer') && !(v.nbaOnly && league.sport !== 'basketball'));

// Nombres en español de las estadísticas
const STAT_ES = {
  MIN: 'Minutos', PTS: 'Puntos', REB: 'Rebotes', AST: 'Asistencias', STL: 'Robos', BLK: 'Tapones',
  TO: 'Pérdidas', PF: 'Faltas personales', FGM: 'Tiros de campo anotados', FGA: 'Tiros de campo intentados',
  '3PTM': 'Triples anotados', '3PTA': 'Triples intentados', FTM: 'Tiros libres anotados', FTA: 'Tiros libres intentados',
  'FG%': '% Tiros de campo', '3P%': '% Triples', 'FT%': '% Tiros libres', OREB: 'Rebotes ofensivos', DREB: 'Rebotes defensivos',
  G: 'Goles', A: 'Asistencias', SHOT: 'Tiros', SOG: 'Tiros a puerta', FC: 'Faltas cometidas', FA: 'Faltas recibidas',
  OFF: 'Fueras de juego', YC: 'Tarjetas amarillas', RC: 'Tarjetas rojas', SV: 'Paradas', GA: 'Goles encajados',
  SHF: 'Tiros recibidos', CS: 'Porterías a cero', APP: 'Partidos', SUB: 'Suplente',
};
const SHORT_ES = { '3PTM': '3PM', '3PTA': '3PA', FGM: 'TCM', FGA: 'TCI', FTM: 'TLM', FTA: 'TLI' };
const PCT_BASE = { 'FG%': 'FG', '3P%': '3PT', 'FT%': 'FT' };
const NBA_ORDER = ['PTS', 'REB', 'AST', 'STL', 'BLK', 'TO', 'MIN', 'FGM', 'FGA', '3PTM', '3PTA', 'FTM', 'FTA', 'PF'];
const POS_ES = {
  basketball: { Guard: 'Bases y escoltas', Forward: 'Aleros y ala-pívots', Center: 'Pívots' },
  soccer: { Goalkeeper: 'Porteros', Defender: 'Defensas', Midfielder: 'Centrocampistas', Forward: 'Delanteros' },
};
const POS_ONE = { Guard: 'Base/Escolta', Forward: '', Center: 'Pívot', Goalkeeper: 'Portero', Defender: 'Defensa', Midfielder: 'Centrocampista' };

const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 1) => (n == null || isNaN(n) ? '–' : Number(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }));
// Cifras: formato fijo, sin animación de cuenta
const cu = (n, d = 1, suffix = '', prefix = '') => (n == null || isNaN(n) ? '–' : `${prefix}${fmt(n, d)}${suffix}`);
const SPOT = '';
// Iconos de línea (trazos de lucide), 16 px y trazo 1,5, con el color del texto que acompañan
const ICONS = {
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m7 14 4-4 4 4 5-5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.5 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
};
const ico = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const statName = (k, fallback) => STAT_ES[k] || fallback || k;
const shortName = (k) => SHORT_ES[k] || k;
const posName = (sport, p) => (sport === 'basketball' && p === 'Forward' ? 'Alero' : sport === 'soccer' && p === 'Forward' ? 'Delantero' : POS_ONE[p] || p || '');
const imgFallback = `onerror="this.style.visibility='hidden'"`;

async function api(path) {
  const r = await fetch('/api/' + path);
  if (!r.ok) throw new Error('Error ' + r.status + ' al cargar datos');
  return r.json();
}
const loading = (layout = 'default') => {
  const blocks = layout === 'player'
    ? '<div class="sk" style="height:170px"></div><div class="sk" style="height:64px"></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px">' + '<div class="sk" style="height:90px"></div>'.repeat(6) + '</div><div class="sk" style="height:320px"></div>'
    : '<div class="sk" style="height:56px;width:40%"></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:18px"><div class="sk" style="height:520px"></div><div class="sk" style="height:520px"></div></div>';
  app.innerHTML = `<div class="skeleton">${blocks}</div>`;
};
const fail = (e) => { app.innerHTML = `<div class="error-box"><b>No se han podido cargar los datos</b>${esc(e.message || e)}<br><br><a class="chip" href="javascript:location.reload()">Reintentar</a></div>`; };

/* ---------- Tooltip global (data-tip="Título|línea 2|línea 3") ---------- */
const tooltip = document.getElementById('tooltip');
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tip]');
  if (!el) return tooltip.classList.remove('on');
  const [title, ...rest] = el.dataset.tip.split('|');
  tooltip.innerHTML = `<b>${esc(title)}</b>${rest.map((l) => `<div class="t-muted">${esc(l)}</div>`).join('')}`;
  tooltip.classList.add('on');
});
document.addEventListener('mousemove', (e) => {
  if (!tooltip.classList.contains('on')) return;
  const w = tooltip.offsetWidth, h = tooltip.offsetHeight;
  let x = e.clientX + 14, y = e.clientY - h - 12;
  if (x + w > innerWidth - 8) x = e.clientX - w - 14;
  if (y < 8) y = e.clientY + 18;
  tooltip.style.left = x + 'px'; tooltip.style.top = y + 'px';
});

/* ---------- Gráficos de barras ---------- */
let clickHandlers = [];
function onClickId(fn) { clickHandlers.push(fn); return clickHandlers.length - 1; }
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-click]');
  if (el) clickHandlers[+el.dataset.click]?.();
});

// items: [{label, sub, img, face, value, display, href, tip}]
function hbars(items, { pct = false, decimals = 1, unit = '', start = 1, max: fixedMax = null } = {}) {
  if (!items.length) return '<div class="empty">Sin datos</div>';
  const max = fixedMax || Math.max(...items.map((i) => Math.abs(i.value || 0))) || 1;
  return `<div class="hbars">${items.map((it, n) => {
    const w = (Math.abs(it.value || 0) / max) * 100;
    const disp = it.display ?? (pct ? fmt(it.value * 100, 1) + '%' : fmt(it.value, decimals));
    const tip = it.tip || `${it.label}${it.sub ? ' · ' + it.sub : ''}|${disp}${unit ? ' ' + unit : ''}`;
    const tag = it.href ? 'a' : 'div';
    return `<${tag} class="hbar ${it.href ? 'click' : ''}" ${it.href ? `href="${esc(it.href)}"` : ''} data-tip="${esc(tip)}">
      <span class="rank">${n + start}</span>
      <span class="lbl">${it.img ? `<img class="${it.face ? 'face' : ''}" src="${esc(it.img)}" alt="" loading="lazy" ${imgFallback}>` : ''}<span>${esc(it.label)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
      <span class="track"><span class="fill ${it.value < 0 ? 'neg' : ''}" style="width:${w}%;animation-delay:${Math.min(n * 18, 400)}ms"></span></span>
      <span class="val">${esc(disp)}</span></${tag}>`;
  }).join('')}</div>`;
}

const niceMax = (v) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };

// Columnas partido a partido con eje, rejilla y línea de media
function vbars(items, avg) {
  if (!items.length) return '<div class="empty">Sin partidos</div>';
  const max = niceMax(Math.max(...items.map((i) => i.value), avg, 1));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  return `<div class="vchart">
    <div class="vgrid">${ticks.map((t) => `<div style="bottom:${(t / max) * 100}%"><span>${fmt(t, t % 1 ? 1 : 0)}</span></div>`).join('')}</div>
    <div class="vbars">${items.map((it, i) => `<div class="vbar" data-tip="${esc(it.tip)}">
      <div class="col ${it.value < avg ? 'below' : ''}" style="height:${(it.value / max) * 100}%;animation-delay:${Math.min(i * 15, 500)}ms"></div></div>`).join('')}</div>
    <div class="avgline" style="bottom:${(avg / max) * 100}%"><span>Media ${fmt(avg, 1)}</span></div>
  </div>
  <div class="vlabels">${items.map((it) => `<span>${esc(it.label)}</span>`).join('')}</div>`;
}

/* ---------- Navegación ---------- */
function renderNav(leagueKey, view, crumbs = []) {
  const league = LEAGUES[leagueKey];
  document.body.className = league?.group === 'futbol' ? 'futbol' : leagueKey === 'nba' ? 'nba' : '';
  document.getElementById('sideNav').innerHTML = `<a class="side-link ${!league ? 'active' : ''}" href="#/"${!league ? ' aria-current="page"' : ''}><span class="dot">${ico('home')}</span>Inicio</a>` +
    Object.entries(GROUPS).map(([g, info]) => `<div class="side-title">${info.name}</div>` +
      Object.entries(LEAGUES).filter(([, l]) => l.group === g).map(([k, l]) =>
        `<a class="side-link ${k === leagueKey ? 'active' : ''}"${k === leagueKey ? ' aria-current="true"' : ''} href="#/${k}/${viewsFor(l).some((v) => v.id === view) ? view : 'clasificacion'}">
          <img src="${esc(l.logo)}" alt="" ${imgFallback}>${esc(l.name)}</a>`).join('')).join('');
  const viewActive = ['equipo', 'jugador'].includes(view) ? 'equipos' : view;
  document.getElementById('viewNav').innerHTML = league ? viewsFor(league).map((v) =>
    `<a href="#/${leagueKey}/${v.id}" class="${v.id === viewActive ? 'active' : ''}"${v.id === viewActive ? ' aria-current="page"' : ''}>${v.name}</a>`).join('') : '';
  document.getElementById('viewNav').style.display = league ? '' : 'none';
  fitTabs();
  // Título de la pestaña del navegador con la sección actual
  const vName = VIEWS.find((v) => v.id === viewActive)?.name;
  document.title = league ? `${vName ? vName + ' · ' : ''}${league.name} · KJ Picks` : 'KJ Picks · Estadísticas y predicciones de NBA y fútbol';
  setCrumbs(league ? [[GROUPS[league.group].name], [league.name, `#/${leagueKey}/clasificacion`], ...crumbs] : [['Inicio']]);
  document.getElementById('sidebar').classList.remove('open');
}
function setCrumbs(list) {
  document.getElementById('crumbs').innerHTML = list.map(([t, href], i) => i === list.length - 1
    ? `<b>${esc(t)}</b>` : href ? `<a href="${esc(href)}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join('<span>/</span>');
}

async function router() {
  clickHandlers = [];
  tooltip.classList.remove('on');
  const [leagueKey, view = 'clasificacion', id] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!leagueKey || !LEAGUES[leagueKey]) { renderNav(null); return renderHome(); }
  const league = LEAGUES[leagueKey];
  renderNav(leagueKey, view, [[VIEWS.find((v) => v.id === view)?.name || (view === 'equipo' ? 'Equipo' : 'Jugador')]]);
  window.scrollTo(0, 0);
  try {
    if (view === 'clasificacion') await renderStandings(league);
    else if (view === 'lideres') await renderLeaders(league);
    else if (view === 'equipos') await renderTeams(league);
    else if (view === 'equipo') await renderRoster(league, id);
    else if (view === 'jugador') await renderPlayer(league, id);
    else if (view === 'comparar') await renderCompare(league, id);
    else if (view === 'partidos') await (league.sport === 'basketball' ? renderNbaMatchday(league) : renderMatchday(league));
    else if (view === 'predicciones') await (league.sport === 'basketball' ? renderPredictions(league) : renderSoccerPredictions(league));
    else if (view === 'seguros') await (league.sport === 'basketball' ? renderSafePicks(league) : renderSoccerSafePicks(league));
    else await renderStandings(league);
  } catch (e) { console.error(e); fail(e); }
}
window.addEventListener('hashchange', router);

// Tema claro/oscuro y menú móvil
const themeBtn = document.getElementById('themeBtn');
const paintThemeBtn = () => { themeBtn.innerHTML = document.documentElement.dataset.theme === 'dark' ? `${ico('sun')}Modo claro` : `${ico('moon')}Modo oscuro`; };
themeBtn.onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; localStorage.setItem('sz-theme', t); paintThemeBtn();
};
paintThemeBtn();
document.getElementById('menuBtn').onclick = () => document.getElementById('sidebar').classList.toggle('open');

// Pestañas que no caben: la activa siempre a la vista y un desvanecido en el borde que queda oculto
function fitTabs() {
  const nav = document.getElementById('viewNav');
  const mark = () => {
    const over = nav.scrollWidth > nav.clientWidth + 1;
    nav.classList.toggle('fade-r', over && nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
    nav.classList.toggle('fade-l', over && nav.scrollLeft > 2);
  };
  const center = () => {
    const act = nav.querySelector('.active');
    if (act) nav.scrollLeft = Math.max(0, act.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft - (nav.clientWidth - act.offsetWidth) / 2);
    mark();
  };
  center();
  // Al cargar, la fuente y el ancho final de la barra llegan después: se vuelve a centrar
  requestAnimationFrame(center);
  document.fonts?.ready.then(center);
  if (!nav.dataset.fit) { nav.dataset.fit = '1'; nav.addEventListener('scroll', mark, { passive: true }); addEventListener('resize', center); }
}

function pageHead({ eyebrow, title, sub, logo, controls = '' }) {
  // Sin etiqueta sobre el título: la temporada (si la hay) pasa a la línea de debajo
  const season = String(eyebrow || '').match(/^\d{4}(-\d{2,4})?/)?.[0] || '';
  const line = [season, sub].filter(Boolean).join(' · ');
  return `<div class="page-head"><div class="title">${logo ? `<img src="${esc(logo)}" alt="" ${imgFallback}>` : ''}<div>
    <h1>${esc(title)}</h1>${line ? `<div class="sub">${esc(line)}</div>` : ''}</div></div>
    ${controls ? `<div class="controls">${controls}</div>` : ''}</div>`;
}
const field = (label, html) => `<div class="field"><label>${esc(label)}</label>${html}</div>`;

// renderHome (portada) está en home.js

/* ---------- Clasificación ---------- */
const getStat = (entry, name) => {
  const s = entry.stats.find((x) => x.name === name || x.type === name);
  return s ? { v: s.value, d: s.displayValue } : { v: null, d: '–' };
};
const teamLogo = (t) => t.logos?.[0]?.href || t.logo || '';

/* ---------- Forma: últimos 5 partidos de un equipo ---------- */
const formCache = new Map();
const scheduleCache = new Map();
function getSchedule(league, teamId) {
  const key = league.slug + ':' + teamId;
  if (!scheduleCache.has(key)) {
    scheduleCache.set(key, api(`site/site/v2/sports/${league.sport}/${league.slug}/teams/${teamId}/schedule`)
      .catch((err) => { scheduleCache.delete(key); throw err; }));
  }
  return scheduleCache.get(key);
}
function teamForm(league, teamId, n = 5) {
  const key = league.slug + ':' + teamId;
  if (!formCache.has(key)) {
    formCache.set(key, getSchedule(league, teamId).then((d) => {
      const done = (d.events || []).filter((e) => e.competitions?.[0]?.status?.type?.completed)
        .sort((a, b) => new Date(a.date) - new Date(b.date));
      return done.slice(-n).map((e) => {
        const c = e.competitions[0];
        const me = c.competitors.find((x) => String(x.id) === String(teamId)) || c.competitors[0];
        const op = c.competitors.find((x) => x !== me) || {};
        const sc = (x) => (x.score && typeof x.score === 'object' ? x.score.displayValue : x.score) ?? '?';
        const res = me.winner ? 'W' : op.winner ? 'L' : 'D';
        return { res, date: new Date(e.date), home: me.homeAway === 'home', opp: op.team?.displayName || '?', oppAbbr: op.team?.abbreviation || '',
          oppLogo: teamLogo(op.team || {}), score: `${sc(me)}-${sc(op)}` };
      });
    }).catch((err) => { formCache.delete(key); throw err; }));
  }
  return formCache.get(key);
}
const RES_ES = { W: ['V', 'Victoria'], L: ['D', 'Derrota'], D: ['E', 'Empate'] };
const fDate = (d) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
function formBadges(list) {
  if (!list.length) return '<span class="sub">Sin partidos</span>';
  return `<span class="form">${list.map((g) => `<span class="badge ${g.res}" data-tip="${esc(`${RES_ES[g.res][1]} ${g.score}|${g.home ? 'vs' : '@'} ${g.opp}|${fDate(g.date)}`)}">${RES_ES[g.res][0]}</span>`).join('')}</span>`;
}
/* ---------- Próximo partido de un equipo ---------- */
// NBA: el calendario normal ya trae los partidos futuros. Fútbol: hacen falta los "fixtures" (getFixtures, en predict-futbol.js)
async function nextGame(league, teamId) {
  const d = await (league.sport === 'soccer' ? getFixtures(league, teamId) : getSchedule(league, teamId));
  const e = (d.events || [])
    .filter((x) => !x.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
  if (!e) return null;
  const c = e.competitions[0];
  const me = c.competitors.find((x) => String(x.id) === String(teamId)) || c.competitors[0];
  const op = c.competitors.find((x) => x !== me) || {};
  return { date: new Date(e.date), home: me.homeAway === 'home', live: c.status?.type?.state === 'in',
    oppId: op.id || op.team?.id, opp: op.team?.displayName || '?', oppAbbr: op.team?.abbreviation || '', oppLogo: teamLogo(op.team || {}), venue: c.venue?.fullName || '' };
}
// "Hoy · 21:00", "Mañana · 20:30", "sáb 29 nov · 18:30"
function whenText(date) {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(date) - day(new Date())) / 86400000);
  const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const label = diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${label} · ${time}`;
}
function nextHtml(g) {
  if (!g) return '<span class="next-game none">Sin partidos programados</span>';
  const tip = `Próximo partido|${g.home ? 'En casa contra' : 'Fuera, en casa de'} ${g.opp}|${g.date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })} · ${g.date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}${g.venue ? '|' + g.venue : ''}`;
  return `<span class="next-game${g.live ? ' live' : ''}" data-tip="${esc(tip)}"><span class="ng-label">${g.live ? '<i class="live-dot"></i>En juego' : 'Próximo'}</span>
    <span class="ng-vs">${g.home ? 'vs' : '@'}</span>${g.oppLogo ? `<img src="${esc(g.oppLogo)}" alt="" ${imgFallback}>` : ''}<b>${esc(g.oppAbbr || g.opp)}</b>
    ${g.live ? '' : `<span class="ng-when">${esc(whenText(g.date))}</span>`}</span>`;
}

// Rellena todos los [data-form] y [data-next] de la página, con un máximo de 6 peticiones a la vez
async function fillForms(league) {
  const els = [...document.querySelectorAll('[data-form], [data-next]')];
  const page = location.hash;
  let i = 0;
  const worker = async () => {
    while (i < els.length) {
      const el = els[i++];
      if (location.hash !== page) return;
      try {
        el.innerHTML = el.dataset.form != null
          ? formBadges(await teamForm(league, el.dataset.form))
          : nextHtml(await nextGame(league, el.dataset.next));
      } catch { el.innerHTML = '<span class="sub">–</span>'; }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}
const formSlot = (id) => `<span data-form="${esc(id)}"><span class="form">${'<span class="badge sk-badge"></span>'.repeat(5)}</span></span>`;
const nextSlot = (id) => `<span data-next="${esc(id)}"><span class="next-game sk-next"></span></span>`;

function zoneOf(league, pos, total) {
  if (league.zones === 'nba') return pos <= 6 ? 1 : pos <= 10 ? 2 : 0;
  if (league.zones === 'ucl') return pos <= 8 ? 1 : pos <= 24 ? 2 : 3;
  return pos <= 4 ? 1 : pos <= 6 ? 2 : pos > total - 3 ? 3 : 0;
}
const ZONE_LEGEND = {
  nba: [['var(--zone-1)', 'Playoffs'], ['var(--zone-2)', 'Play-in']],
  ucl: [['var(--zone-1)', 'Octavos directos'], ['var(--zone-2)', 'Play-off'], ['var(--bad)', 'Eliminado']],
  liga: [['var(--zone-1)', 'Champions'], ['var(--zone-2)', 'Europa League'], ['var(--bad)', 'Descenso']],
};

async function renderStandings(league) {
  loading();
  const d = await api(`site/v2/sports/${league.sport}/${league.slug}/standings`);
  const groups = d.children?.length ? d.children : [{ name: d.name, standings: d.standings }];
  const isNba = league.sport === 'basketball';
  const metrics = isNba
    ? [['winPercent', '% de victorias', true], ['wins', 'Victorias'], ['avgPointsFor', 'Puntos a favor por partido'], ['avgPointsAgainst', 'Puntos en contra por partido'], ['differential', 'Diferencia media de puntos']]
    : [['points', 'Puntos'], ['pointsFor', 'Goles a favor'], ['pointsAgainst', 'Goles en contra'], ['pointDifferential', 'Diferencia de goles'], ['wins', 'Victorias']];
  const state = { metric: metrics[0][0] };
  const season = d.seasons?.[0]?.displayName || groups[0].standings?.seasonDisplayName || '';

  const sortEntries = (entries) => [...entries].sort((a, b) => isNba
    ? (getStat(b, 'winPercent').v - getStat(a, 'winPercent').v)
    : ((getStat(a, 'rank').v ?? 99) - (getStat(b, 'rank').v ?? 99) || getStat(b, 'points').v - getStat(a, 'points').v));
  const go = (e) => onClickId(() => (location.hash = `#/${league.slug}/equipo/${e.team.id}`));
  const projCache = new Map(); // la simulación se hace una sola vez por grupo
  const fixtureProj = new Map();

  const draw = () => {
    clickHandlers = [];
    const m = metrics.find((x) => x[0] === state.metric);
    const legend = `<div class="legend">${ZONE_LEGEND[league.zones].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;
    app.innerHTML = pageHead({ eyebrow: season, title: `Clasificación`, sub: league.name, logo: league.logo,
      controls: field('Métrica del gráfico', `<select id="metric">${metrics.map(([k, n]) => `<option value="${k}" ${k === state.metric ? 'selected' : ''}>${n}</option>`).join('')}</select>`) }) +
      groups.map((g) => {
        const entries = sortEntries(g.standings?.entries || []);
        const total = entries.length;
        const chartItems = entries.map((e) => {
          const v = getStat(e, m[0]).v ?? 0;
          return { label: e.team.shortDisplayName || e.team.displayName, img: teamLogo(e.team), value: v, href: `#/${league.slug}/equipo/${e.team.id}`,
            display: m[2] ? fmt(v * 100, 1) + '%' : fmt(v, isNba && m[0] !== 'wins' ? 1 : 0) };
        }).sort((a, b) => b.value - a.value);
        const row = (e, i, cells) => `<tr class="click zone-${zoneOf(league, i + 1, total)}" data-click="${go(e)}"><td><span class="pos">${i + 1}</span></td>
          <td class="l"><span class="team-cell"><img src="${esc(teamLogo(e.team))}" alt="" ${imgFallback}>${esc(e.team.displayName)}</span></td>${cells}</tr>`;
        const table = isNba
          ? `<table><thead><tr><th>#</th><th class="l">Equipo</th><th>V</th><th>D</th><th>%</th><th>DIF</th><th>PF/P</th><th>PC/P</th><th>Racha</th><th class="l">Últimos 5</th></tr></thead><tbody>
            ${entries.map((e, i) => { const st = getStat(e, 'streak').d; return row(e, i, `<td>${getStat(e, 'wins').d}</td><td>${getStat(e, 'losses').d}</td><td class="pts-cell">${getStat(e, 'winPercent').d}</td><td>${getStat(e, 'gamesBehind').d}</td>
              <td>${getStat(e, 'avgPointsFor').d}</td><td>${getStat(e, 'avgPointsAgainst').d}</td><td class="streak ${esc(st[0])}">${esc(st)}</td><td class="l">${formSlot(e.team.id)}</td>`); }).join('')}</tbody></table>`
          : `<table><thead><tr><th>#</th><th class="l">Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>DG</th><th>Pts</th><th class="l">Últimos 5</th></tr></thead><tbody>
            ${entries.map((e, i) => row(e, i, `<td>${getStat(e, 'gamesPlayed').d}</td><td>${getStat(e, 'wins').d}</td><td>${getStat(e, 'ties').d}</td><td>${getStat(e, 'losses').d}</td>
              <td>${getStat(e, 'pointsFor').d}</td><td>${getStat(e, 'pointsAgainst').d}</td><td>${getStat(e, 'pointDifferential').d}</td><td class="pts-cell">${getStat(e, 'points').d}</td><td class="l">${formSlot(e.team.id)}</td>`)).join('')}</tbody></table>`;
        if (typeof projectStandings === 'function' && !projCache.has(g)) {
          try { projCache.set(g, projectStandings(league, entries)); } catch (err) { console.error(err); projCache.set(g, null); }
        }
        return `<div class="grid2 wide-left">
          <div class="card"><div class="card-head"><h2>${esc(g.name || league.name)}</h2>${legend}</div><div class="table-wrap">${table}</div></div>
          <div class="card"><div class="card-head"><div><h2>${esc(m[1])}</h2><div class="sub">${groups.length > 1 ? esc(g.name) + ' · ' : ''}ordenado de mayor a menor</div></div></div>${hbars(chartItems)}</div>
        </div><div class="proj-slot" data-group="${groups.indexOf(g)}">${projCache.get(g) ? projectionCard(league, entries, projCache.get(g), groups.length > 1 ? g.name : '') : ''}</div>`;
      }).join('');
    document.getElementById('metric').onchange = (e) => { state.metric = e.target.value; draw(); };
    fillForms(league);
    // Fútbol: al terminar, se sustituye la proyección rápida por la del calendario real (una sola vez por grupo)
    if (typeof projectWithFixtures === 'function') groups.forEach((g, gi) => {
      if (fixtureProj.has(g)) return;
      fixtureProj.set(g, true);
      const entries = sortEntries(g.standings?.entries || []);
      const page = location.hash;
      projectWithFixtures(league, entries).then((p) => {
        if (!p) return;
        projCache.set(g, p);
        const slot = location.hash === page && document.querySelector(`.proj-slot[data-group="${gi}"]`);
        if (slot) slot.innerHTML = projectionCard(league, entries, p, groups.length > 1 ? g.name : '');
      }).catch((e) => console.error(e));
    });
  };
  draw();
}

/* ---------- Líderes ---------- */
const NBA_LEADER_STATS = [
  ['offensive.avgPoints', 'Puntos por partido'], ['general.avgRebounds', 'Rebotes por partido'], ['offensive.avgAssists', 'Asistencias por partido'],
  ['defensive.avgSteals', 'Robos por partido'], ['defensive.avgBlocks', 'Tapones por partido'], ['offensive.avgThreePointFieldGoalsMade', 'Triples anotados por partido'],
  ['offensive.avgFieldGoalsAttempted', 'Tiros de campo intentados por partido'], ['offensive.fieldGoalPct', '% Tiros de campo'], ['offensive.threePointFieldGoalPct', '% Triples'],
  ['offensive.freeThrowPct', '% Tiros libres'], ['general.avgMinutes', 'Minutos por partido'], ['offensive.avgTurnovers', 'Pérdidas por partido'],
];

async function renderLeaders(league) {
  if (league.sport === 'basketball') return renderNbaLeaders(league);
  if (typeof renderSoccerLeaders === 'function') return renderSoccerLeaders(league);
  loading();
  const d = await api(`site/site/v2/sports/soccer/${league.slug}/statistics`);
  const parse = (l) => {
    const mm = /Matches:\s*(\d+)/i.exec(l.displayValue || '');
    return { id: l.athlete.id, name: l.athlete.displayName, team: l.athlete.team?.abbreviation || l.athlete.team?.shortDisplayName || '', value: l.value, matches: mm ? +mm[1] : null };
  };
  const goals = (d.stats.find((s) => s.name === 'goalsLeaders')?.leaders || []).map(parse);
  const assists = (d.stats.find((s) => s.name === 'assistsLeaders')?.leaders || []).map(parse);
  const item = (p, value, display, what) => ({ label: p.name, sub: p.team, value, display, href: `#/${league.slug}/jugador/${p.id}`,
    tip: `${p.name}${p.team ? ' · ' + p.team : ''}|${display} ${what}${p.matches ? '|' + p.matches + ' partidos jugados' : ''}` });
  const perGame = (list) => list.filter((p) => p.matches >= 3).map((p) => ({ ...p, pg: p.value / p.matches })).sort((a, b) => b.pg - a.pg).slice(0, 15);
  const card = (title, sub, body) => `<div class="card"><div class="card-head"><div><h2>${title}</h2><div class="sub">${sub}</div></div></div>${body}</div>`;
  app.innerHTML = pageHead({ eyebrow: d.season?.displayName || '', title: 'Líderes', sub: `${league.name} · pulsa un jugador para ver sus partidos y medias`, logo: league.logo }) +
    `<div class="grid2">
      ${card('Máximos goleadores', 'Goles totales', hbars(goals.slice(0, 15).map((p) => item(p, p.value, String(p.value), 'goles'))))}
      ${card('Máximos asistentes', 'Asistencias totales', hbars(assists.slice(0, 15).map((p) => item(p, p.value, String(p.value), 'asistencias'))))}
      ${card('Goles por partido', 'Mínimo 3 partidos', hbars(perGame(goals).map((p) => item(p, p.pg, fmt(p.pg, 2), 'goles por partido'))))}
      ${card('Asistencias por partido', 'Mínimo 3 partidos', hbars(perGame(assists).map((p) => item(p, p.pg, fmt(p.pg, 2), 'asistencias por partido'))))}
    </div>`;
}

// renderNbaLeaders está en leaders-nba.js

/* ---------- Equipos / plantilla ---------- */
async function renderTeams(league) {
  loading();
  const d = await api(`site/site/v2/sports/${league.sport}/${league.slug}/teams`);
  const teams = (d.sports?.[0]?.leagues?.[0]?.teams || []).map((t) => t.team).sort((a, b) => a.displayName.localeCompare(b.displayName));
  app.innerHTML = pageHead({ eyebrow: league.name, title: 'Equipos', sub: `${teams.length} equipos · elige uno para ver su plantilla`, logo: league.logo,
    controls: `<div class="search"><input id="q" placeholder="Buscar equipo…" autocomplete="off"></div>` }) +
    `<div class="teams" id="tlist">${teams.map((t) => `<a class="team" href="#/${league.slug}/equipo/${t.id}" data-name="${esc(t.displayName.toLowerCase())}">
      <img src="${esc(teamLogo(t))}" alt="" loading="lazy" ${imgFallback}><span class="team-info">${esc(t.displayName)}${formSlot(t.id)}${nextSlot(t.id)}</span></a>`).join('')}</div>`;
  fillForms(league);
  document.getElementById('q').oninput = (e) => {
    const q = e.target.value.toLowerCase().trim();
    document.querySelectorAll('#tlist .team').forEach((el) => { el.style.display = el.dataset.name.includes(q) ? '' : 'none'; });
  };
}

async function renderRoster(league, teamId) {
  loading();
  const d = await api(`site/site/v2/sports/${league.sport}/${league.slug}/teams/${teamId}/roster`);
  let athletes = d.athletes || [];
  if (athletes[0]?.items) athletes = athletes.flatMap((g) => g.items);
  const team = d.team || {};
  setCrumbs([[GROUPS[league.group].name], [league.name, `#/${league.slug}/clasificacion`], ['Equipos', `#/${league.slug}/equipos`], [team.displayName || 'Equipo']]);
  const order = Object.keys(POS_ES[league.sport]);
  const groups = {};
  athletes.forEach((a) => { const p = a.position?.displayName || 'Otros'; (groups[p] ||= []).push(a); });
  const keys = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const card = (a) => `<a class="player" href="#/${league.slug}/jugador/${a.id}" data-name="${esc((a.displayName || '').toLowerCase())}">
      ${a.headshot?.href ? `<img src="${esc(a.headshot.href)}" alt="" loading="lazy">` : `<span class="avatar">${esc((a.firstName || a.displayName || '?')[0])}${esc((a.lastName || '')[0] || '')}</span>`}
      <span><b>${esc(a.displayName)}</b><small>${esc([posName(league.sport, a.position?.displayName), a.age ? a.age + ' años' : ''].filter(Boolean).join(' · '))}</small></span>
      ${a.jersey ? `<span class="jersey">${esc(a.jersey)}</span>` : ''}</a>`;
  app.innerHTML = pageHead({ eyebrow: league.name, title: team.displayName || 'Equipo', sub: `${athletes.length} jugadores en plantilla`, logo: teamLogo(team),
    controls: `<div class="search"><input id="q" placeholder="Buscar jugador…" autocomplete="off"></div>` }) +
    `<div class="team-top">
      <div class="card next-card"><div class="card-head"><div><h2>Próximo partido</h2><div class="sub">${esc(league.name)}</div></div></div>
        <div id="nextMatch"><div class="sk" style="height:96px"></div></div></div>
      <div class="card"><div class="card-head"><div><h2>Últimos 5 partidos</h2><div class="sub">Del más antiguo al más reciente</div></div><div id="formSummary"></div></div>
        <div class="last-games" id="lastGames">${'<div class="sk" style="height:96px"></div>'.repeat(5)}</div></div>
    </div>` + (league.sport === 'soccer' ? '<div id="teamStats"><div class="sk" style="height:260px"></div></div>' : '') +
    keys.map((k) => `<section class="pgroup"><div class="group-title">${esc(POS_ES[league.sport][k] || k)} · ${groups[k].length}</div>
      <div class="players">${groups[k].map(card).join('')}</div></section>`).join('');
  if (league.sport === 'soccer' && typeof renderSoccerTeamExtras === 'function') {
    renderSoccerTeamExtras(league, team, teamId).catch(() => { const b = document.getElementById('teamStats'); if (b) b.innerHTML = ''; });
  }
  nextGame(league, teamId).then((g) => {
    const box = document.getElementById('nextMatch');
    if (!box) return;
    if (!g) { box.innerHTML = '<div class="empty">No hay partidos programados</div>'; return; }
    box.innerHTML = `<div class="nm">
      <div class="nm-team"><img src="${esc(g.home ? teamLogo(team) : g.oppLogo)}" alt="" ${imgFallback}><b>${esc(g.home ? team.abbreviation || team.displayName : g.oppAbbr || g.opp)}</b></div>
      <div class="nm-mid">${g.live ? '<span class="nm-live"><i class="live-dot"></i>En juego</span>' : `<span class="nm-day">${esc(whenText(g.date).split(' · ')[0])}</span><span class="nm-time">${esc(g.date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))}</span>`}
        <small>${g.home ? 'En casa' : 'Fuera'}</small></div>
      <div class="nm-team"><img src="${esc(g.home ? g.oppLogo : teamLogo(team))}" alt="" ${imgFallback}><b>${esc(g.home ? g.oppAbbr || g.opp : team.abbreviation || team.displayName)}</b></div>
    </div>${g.venue ? `<div class="sub nm-venue">${esc(g.venue)}</div>` : ''}
    ${g.oppId ? `<a class="cmp-chip nm-cmp" href="#/${league.slug}/comparar/${g.home ? teamId : g.oppId}-${g.home ? g.oppId : teamId}">Comparar con ${esc(g.oppAbbr || g.opp)}</a>` : ''}`;
  }).catch(() => { const box = document.getElementById('nextMatch'); if (box) box.innerHTML = '<div class="empty">No se pudo cargar</div>'; });
  teamForm(league, teamId).then((list) => {
    const box = document.getElementById('lastGames');
    if (!box) return;
    if (!list.length) { box.innerHTML = '<div class="empty">Todavía no ha jugado partidos esta temporada</div>'; return; }
    const w = list.filter((g) => g.res === 'W').length, l = list.filter((g) => g.res === 'L').length, dr = list.length - w - l;
    document.getElementById('formSummary').innerHTML = `<span class="chip">${w} V · ${dr ? dr + ' E · ' : ''}${l} D</span>`;
    box.innerHTML = list.map((g) => `<div class="lg ${g.res}">
      <span class="badge ${g.res}">${RES_ES[g.res][0]}</span>
      <img src="${esc(g.oppLogo)}" alt="" ${imgFallback}>
      <b>${esc(g.score)}</b>
      <span>${g.home ? 'vs' : '@'} ${esc(g.oppAbbr || g.opp)}</span>
      <small>${fDate(g.date)}</small></div>`).join('');
  }).catch(() => { const box = document.getElementById('lastGames'); if (box) box.innerHTML = '<div class="empty">No se pudieron cargar los partidos</div>'; });
  document.getElementById('q').oninput = (e) => {
    const q = e.target.value.toLowerCase().trim();
    document.querySelectorAll('.pgroup').forEach((sec) => {
      let any = false;
      sec.querySelectorAll('.player').forEach((el) => { const ok = el.dataset.name.includes(q); el.style.display = ok ? '' : 'none'; any ||= ok; });
      sec.style.display = any ? '' : 'none';
    });
  };
}

/* ---------- Ficha de jugador ---------- */
function parseGamelog(d) {
  const labels = d.labels || [];
  const displayNames = d.displayNames || [];
  const rows = []; const seen = new Set();
  for (const st of d.seasonTypes || []) {
    for (const cat of st.categories || []) {
      for (const ev of cat.events || []) {
        if (seen.has(ev.eventId) || !ev.stats) continue;
        seen.add(ev.eventId);
        rows.push({ id: ev.eventId, stats: ev.stats, phase: st.displayName || '' });
      }
    }
  }
  const splitIdx = new Set(labels.map((l, i) => (rows.some((r) => /^\d+-\d+$/.test(r.stats[i])) ? i : -1)).filter((i) => i >= 0));
  const metrics = [];
  labels.forEach((l, i) => {
    if (l.endsWith('%')) return; // se recalculan a partir de los totales
    if (splitIdx.has(i)) {
      const k = l === 'FG' ? ['FGM', 'FGA'] : l === 'FT' ? ['FTM', 'FTA'] : [l + 'M', l + 'A'];
      metrics.push({ key: k[0], idx: i, part: 0 }, { key: k[1], idx: i, part: 1 });
    } else metrics.push({ key: l, idx: i, name: displayNames[i] });
  });
  const pcts = labels.filter((l) => PCT_BASE[l] && splitIdx.has(labels.indexOf(PCT_BASE[l])))
    .map((l) => { const b = PCT_BASE[l]; const k = b === 'FG' ? ['FGM', 'FGA'] : b === 'FT' ? ['FTM', 'FTA'] : [b + 'M', b + 'A']; return { key: l, made: k[0], att: k[1] }; });

  const games = rows.map((r) => {
    const ev = d.events?.[r.id] || {};
    const vals = {};
    for (const m of metrics) {
      const raw = r.stats[m.idx];
      vals[m.key] = m.part != null ? +(String(raw).split('-')[m.part]) || 0 : parseFloat(raw) || 0;
    }
    return {
      id: r.id, phase: r.phase, date: ev.gameDate ? new Date(ev.gameDate) : null,
      opp: ev.opponent?.abbreviation || ev.opponent?.displayName || '?', oppName: ev.opponent?.displayName || '',
      oppLogo: ev.opponent?.logo || '', atVs: ev.atVs || '', result: ev.gameResult || '', score: ev.score || '', vals,
    };
  }).sort((a, b) => (b.date || 0) - (a.date || 0));
  return { metrics, pcts, games };
}

function averages(games, metrics, pcts) {
  const n = games.length || 1;
  const tot = {}; const avg = {}; const max = {};
  for (const m of metrics) {
    tot[m.key] = games.reduce((s, g) => s + g.vals[m.key], 0);
    avg[m.key] = tot[m.key] / n;
    max[m.key] = games.reduce((s, g) => Math.max(s, g.vals[m.key]), 0);
  }
  for (const p of pcts) avg[p.key] = tot[p.att] ? tot[p.made] / tot[p.att] : null;
  return { tot, avg, max };
}

const RES = { W: ['V', 'W'], L: ['D', 'L'], T: ['E', 'D'], D: ['E', 'D'] };

async function renderPlayer(league, playerId) {
  loading('player');
  const isNba = league.sport === 'basketball';
  const [bio, first] = await Promise.all([
    api(`web/common/v3/sports/${league.sport}/${league.slug}/athletes/${playerId}`).catch(() => null),
    api(`web/common/v3/sports/${league.sport}/${league.slug}/athletes/${playerId}/gamelog`),
  ]);
  const a = bio?.athlete || {};
  const tc = a.team?.color && !/^(ffffff|000000)$/i.test(a.team.color) ? '#' + a.team.color : '';
  if (a.team) setCrumbs([[GROUPS[league.group].name], [league.name, `#/${league.slug}/clasificacion`], [a.team.displayName, `#/${league.slug}/equipo/${a.team.id}`], [a.displayName]]);
  const state = { data: first, season: first.filters?.find((f) => f.name === 'season')?.value, last: 'all', phase: 'all', stat: null };

  // Predicción del próximo partido (NBA y fútbol) (se calcula una vez y se pinta en cada redibujado)
  const predFn = isNba ? (typeof playerNbaPrediction === 'function' ? playerNbaPrediction : null)
    : typeof playerSoccerPrediction === 'function' ? playerSoccerPrediction : null;
  const predBox = !!(predFn && a.team?.id);
  let predHtml = predBox ? '<div class="card sk" style="height:150px"></div>' : '';
  if (predBox) {
    const page = location.hash;
    predFn(league, a).then((h) => { predHtml = h; if (location.hash === page) { const el = document.getElementById('playerPred'); if (el) el.innerHTML = h; } })
      .catch(() => { predHtml = ''; const el = document.getElementById('playerPred'); if (el) el.innerHTML = ''; });
  }

  const loadSeason = async (season) => {
    loading('player');
    state.data = await api(`web/common/v3/sports/${league.sport}/${league.slug}/athletes/${playerId}/gamelog?season=${season}`);
    state.season = season; state.phase = 'all';
    draw();
  };

  const draw = () => {
    clickHandlers = [];
    const d = state.data;
    const { metrics, pcts: pcts0, games: all } = parseGamelog(d);
    // En fútbol se calculan porcentajes de eficiencia de tiro a partir de los totales
    const has = (k) => metrics.some((m) => m.key === k);
    const pcts = isNba ? pcts0 : [['Precisión', 'SOG', 'SHOT'], ['Conversión', 'G', 'SOG'], ['Goles por tiro', 'G', 'SHOT']]
      .filter(([, m, t]) => has(m) && has(t)).map(([key, made, att]) => ({ key, made, att }));
    const phases = [...new Set(all.map((g) => g.phase))];
    let games = state.phase === 'all' ? all : all.filter((g) => g.phase === state.phase);
    if (state.last !== 'all') games = games.slice(0, +state.last);
    const { tot, avg, max } = averages(games, metrics, pcts);
    const order = isNba ? NBA_ORDER.filter((k) => metrics.some((m) => m.key === k)).concat(metrics.map((m) => m.key).filter((k) => !NBA_ORDER.includes(k))) : metrics.map((m) => m.key);
    const mName = (k) => statName(k, metrics.find((m) => m.key === k)?.name);
    if (!state.stat || !order.includes(state.stat)) state.stat = isNba ? 'PTS' : (order.includes('G') ? 'G' : order[0]);
    const seasons = d.filters?.find((f) => f.name === 'season')?.options || [];
    const wins = games.filter((g) => g.result === 'W').length;
    const losses = games.filter((g) => g.result === 'L').length;
    const draws = games.filter((g) => g.result === 'T' || g.result === 'D').length;
    const kpiKeys = isNba ? ['PTS', 'REB', 'AST', 'STL', 'BLK', 'MIN'] : order.filter((k) => !['RC'].includes(k)).slice(0, 6);
    const chartGames = [...games].reverse();
    const dateStr = (g, long) => (g.date ? g.date.toLocaleDateString('es-ES', long ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: '2-digit', month: '2-digit' }) : '');
    const resWord = (r) => ({ W: 'Victoria', L: 'Derrota', T: 'Empate', D: 'Empate' }[r] || r);

    app.innerHTML = `
      <section class="hero" style="${tc ? `--team:${tc}` : ''}">
        ${a.team?.logos?.[0]?.href ? `<img class="team-logo" src="${esc(a.team.logos[0].href)}" alt="">` : ''}
        ${a.headshot?.href ? `<img class="photo" src="${esc(a.headshot.href)}" alt="">` : `<span class="avatar photo">${esc((a.firstName || a.displayName || '?')[0])}${esc((a.lastName || '')[0] || '')}</span>`}
        <div>
          <h1>${esc(a.displayName || 'Jugador')}</h1>
          <div class="chips">
            ${a.jersey ? `<span class="chip num">#${esc(a.jersey)}</span>` : ''}
            ${a.team ? `<a class="chip" href="#/${league.slug}/equipo/${a.team.id}"><img src="${esc(a.team.logos?.[0]?.href || '')}" alt="" ${imgFallback}>${esc(a.team.displayName)}</a>` : ''}
            ${a.position?.displayName ? `<span class="chip">${esc(posName(league.sport, a.position.displayName))}</span>` : ''}
            ${a.age ? `<span class="chip">${a.age} años</span>` : ''}
            ${a.displayHeight ? `<span class="chip">${esc(a.displayHeight)}</span>` : ''}
            ${a.citizenship ? `<span class="chip">${a.flag?.href ? `<img src="${esc(a.flag.href)}" alt="">` : ''}${esc(a.citizenship)}</span>` : ''}
          </div>
        </div>
        <div class="hero-record"><div><b>${cu(games.length, 0)}</b><span>Partidos</span></div>${isNba ? `<div><b>${wins}-${losses}</b><span>V-D</span></div>` : `<div><b>${wins}-${draws}-${losses}</b><span>V-E-D</span></div>`}
          ${isNba ? `<div><b>${fmt(avg.PTS, 1)}</b><span>Puntos/p</span></div>` : `<div><b>${fmt(tot.G, 0)}</b><span>Goles</span></div>`}</div>
      </section>

      <div class="toolbar">
        ${seasons.length ? field('Temporada', `<select id="season">${seasons.map((o) => `<option value="${esc(o.value)}" ${o.value === state.season ? 'selected' : ''}>${esc(o.displayValue)}</option>`).join('')}</select>`) : ''}
        ${phases.length > 1 ? field('Fase', `<select id="phase"><option value="all">Todas</option>${phases.map((p) => `<option ${p === state.phase ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`) : ''}
        ${field('Partidos', `<div class="seg" id="last">${[['all', 'Todos'], ['5', 'Últ. 5'], ['10', 'Últ. 10'], ['20', 'Últ. 20']].map(([v, n]) => `<button type="button" data-v="${v}" class="${v === state.last ? 'on' : ''}">${n}</button>`).join('')}</div>`)}
      </div>

      ${predBox ? '<div id="playerPred"></div>' : ''}

      ${games.length ? `
      <div class="kpis">${kpiKeys.filter((k) => avg[k] != null).map((k) => `<div class="kpi has-spot">${SPOT}<span>${esc(mName(k))} / partido</span><b>${cu(avg[k], isNba ? 1 : 2)}</b><small>Total ${fmt(tot[k], 0)} · Máx. ${fmt(max[k], 0)}</small></div>`).join('')}
        ${pcts.map((p) => `<div class="kpi has-spot">${SPOT}<span>${esc(statName(p.key))}</span><b>${avg[p.key] == null ? '–' : cu(avg[p.key] * 100, 1, '%')}</b><small>${tot[p.made]} de ${tot[p.att]} intentos</small></div>`).join('')}</div>

      <div class="card"><div class="card-head"><div><h2>Partido a partido</h2><div class="sub">${esc(mName(state.stat))} en cada partido · pasa el ratón por una barra para ver el detalle</div></div>
        <div class="controls"><div class="legend"><span><i style="background:var(--accent)"></i>Por encima de la media</span><span><i style="background:var(--bar-dim)"></i>Por debajo</span></div>
        <select id="stat">${order.map((k) => `<option value="${k}" ${k === state.stat ? 'selected' : ''}>${esc(mName(k))}</option>`).join('')}</select></div></div>
        ${vbars(chartGames.map((g) => ({ value: g.vals[state.stat], label: dateStr(g),
          tip: `${g.atVs} ${g.oppName}|${dateStr(g, true)} · ${resWord(g.result)} ${g.score}|${mName(state.stat)}: ${fmt(g.vals[state.stat], 0)} (media ${fmt(avg[state.stat], 1)})` })), avg[state.stat])}
      </div>

      <div class="grid2">
        <div class="card"><div class="card-head"><div><h2>Medias por partido</h2><div class="sub">${games.length} partidos seleccionados</div></div></div>
          ${hbars(order.map((k) => ({ label: mName(k), sub: shortName(k), value: avg[k], display: fmt(avg[k], 2), tip: `${mName(k)}|Media: ${fmt(avg[k], 2)} por partido|Total: ${fmt(tot[k], 0)} · Máximo: ${fmt(max[k], 0)}` })))}</div>
        ${pcts.length ? `<div class="card"><div class="card-head"><div><h2>${isNba ? 'Porcentajes de tiro' : 'Eficiencia de tiro'}</h2><div class="sub">${isNba ? 'Anotados / intentados' : 'Precisión = a puerta / tiros · Conversión = goles / a puerta'}</div></div></div>
            ${hbars(pcts.map((p) => ({ label: statName(p.key), sub: `${tot[p.made]}/${tot[p.att]}`, value: avg[p.key] ?? 0 })), { pct: true })}
            <div class="card-head" style="margin-top:22px"><div><h2>Totales</h2><div class="sub">Suma de los partidos seleccionados</div></div></div>
            ${hbars(order.slice(0, 8).map((k) => ({ label: mName(k), value: tot[k], display: fmt(tot[k], 0) })))}</div>`
          : `<div class="card"><div class="card-head"><div><h2>Totales</h2><div class="sub">Suma de los partidos seleccionados</div></div></div>
            ${hbars(order.map((k) => ({ label: mName(k), sub: shortName(k), value: tot[k], display: fmt(tot[k], 0) })))}
            <p class="note">ⓘ La fuente gratuita (ESPN) no ofrece entradas ni pases por partido en fútbol.</p></div>`}
      </div>

      <div class="card"><div class="card-head"><div><h2>Registro de partidos</h2><div class="sub">La columna resaltada es la estadística del gráfico</div></div></div><div class="table-wrap"><table>
        <thead><tr><th>Fecha</th><th class="l">Rival</th><th class="l">Resultado</th>${order.map((k) => `<th class="${k === state.stat ? 'hl' : ''}" title="${esc(mName(k))}">${esc(shortName(k))}</th>`).join('')}${pcts.map((p) => `<th>${esc(p.key)}</th>`).join('')}</tr></thead>
        <tbody>${games.map((g) => { const [rl, rc] = RES[g.result] || [g.result, '']; return `<tr><td>${dateStr(g, true)}</td>
          <td class="l"><span class="team-cell">${g.oppLogo ? `<img src="${esc(g.oppLogo)}" alt="" ${imgFallback}>` : ''}<span class="sub" style="margin:0">${esc(g.atVs)}</span> ${esc(g.opp)}</span></td>
          <td class="l">${rl ? `<span class="badge ${rc}">${esc(rl)}</span>` : ''}${esc(g.score)}</td>
          ${order.map((k) => `<td class="${k === state.stat ? 'hl' : ''}">${fmt(g.vals[k], 0)}</td>`).join('')}
          ${pcts.map((p) => `<td>${g.vals[p.att] ? fmt((g.vals[p.made] / g.vals[p.att]) * 100, 1) : '–'}</td>`).join('')}</tr>`; }).join('')}</tbody>
        <tfoot><tr><td colspan="3">Media</td>${order.map((k) => `<td class="${k === state.stat ? 'hl' : ''}">${fmt(avg[k], 1)}</td>`).join('')}${pcts.map((p) => `<td>${avg[p.key] == null ? '–' : fmt(avg[p.key] * 100, 1)}</td>`).join('')}</tr></tfoot>
      </table></div></div>` : '<div class="card empty">No hay partidos registrados para esta selección. Prueba con otra temporada.</div>'}`;

    const pb = document.getElementById('playerPred'); if (pb) pb.innerHTML = predHtml;
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onchange = (e) => fn(e.target.value); };
    on('season', (v) => loadSeason(v).catch(fail));
    on('phase', (v) => { state.phase = v; draw(); });
    on('stat', (v) => { state.stat = v; draw(); });
    document.querySelectorAll('#last button').forEach((b) => { b.onclick = () => { state.last = b.dataset.v; draw(); }; });
  };
  draw();
}

router();
