/* KJ Picks – Buscador global de jugadores y equipos (NBA y las ligas de fútbol de la web)
 * Usa el buscador de ESPN y se queda solo con lo que existe en KJ Picks.
 * Los jugadores de fútbol se asignan a su liga por el equipo en el que juegan. Atajo: tecla "/".
 */
let soccerTeamLeague = null; // id de equipo → liga
function soccerTeamMap() {
  soccerTeamLeague ||= Promise.all(Object.entries(LEAGUES).filter(([, l]) => l.sport === 'soccer' && l.zones !== 'ucl').map(([k, l]) =>
    api(`site/site/v2/sports/soccer/${l.slug}/teams`).then((d) => (d.sports?.[0]?.leagues?.[0]?.teams || []).map((t) => [t.team.id, k])).catch(() => [])))
    .then((lists) => new Map(lists.flat()));
  return soccerTeamLeague;
}

async function searchAll(q) {
  const [d, map] = await Promise.all([api(`web/search/v2?query=${encodeURIComponent(q)}&limit=8&type=player,team`), soccerTeamMap()]);
  const items = (d.results || []).filter((r) => r.type === 'player' || r.type === 'team').flatMap((r) => r.contents || []);
  const idOf = (uid) => (/[at]:(\d+)$/.exec(uid || '') || [])[1];
  const out = await Promise.all(items.map(async (c) => {
    const id = idOf(c.uid);
    if (!id) return null;
    if (c.type === 'team') {
      const lk = LEAGUES[c.defaultLeagueSlug] ? c.defaultLeagueSlug : c.sport === 'soccer' ? map.get(id) : null;
      if (!lk) return null;
      return { type: 'team', name: c.displayName, sub: LEAGUES[lk].name, img: `https://a.espncdn.com/i/teamlogos/${c.sport === 'soccer' ? 'soccer' : 'nba'}/500/${id}.png`, href: `#/${lk}/equipo/${id}` };
    }
    if (c.defaultLeagueSlug === 'nba') {
      return { type: 'player', name: c.displayName, sub: 'NBA', img: c.image?.default, href: `#/nba/jugador/${id}` };
    }
    if (c.sport !== 'soccer') return null;
    // Fútbol: averigua su equipo actual para saber en qué liga está
    const a = await api(`web/common/v3/sports/soccer/athletes/${id}`).then((x) => x.athlete).catch(() => null);
    const tid = a?.team?.id || (/\/id\/(\d+)/.exec(a?.team?.links?.[0]?.href || '') || [])[1];
    const lk = tid && map.get(String(tid));
    if (!lk) return null;
    return { type: 'player', name: c.displayName, sub: `${a.team?.displayName || ''} · ${LEAGUES[lk].name}`, img: '', initials: c.displayName.split(' ').map((x) => x[0]).slice(0, 2).join(''), href: `#/${lk}/jugador/${id}` };
  }));
  return out.filter(Boolean);
}

(function initSearch() {
  const nav = document.getElementById('sideNav');
  if (!nav) return;
  const wrap = document.createElement('div');
  wrap.className = 'gsearch';
  wrap.innerHTML = `<input id="gsearch" type="search" placeholder="Buscar jugador o equipo…  /" autocomplete="off" aria-label="Buscar jugador o equipo">
    <div class="gs-results" id="gsResults" role="listbox" hidden></div>`;
  nav.parentNode.insertBefore(wrap, nav);
  const input = wrap.querySelector('input'), box = wrap.querySelector('#gsResults');
  let timer = null, seq = 0, sel = -1;
  const close = () => { box.hidden = true; sel = -1; };
  const paint = (list) => {
    sel = -1;
    box.innerHTML = list.length ? list.map((r) => `<a class="gs-item" href="${esc(r.href)}" role="option">
        ${r.img ? `<img class="${r.type === 'player' ? 'face' : ''}" src="${esc(r.img)}" alt="" ${imgFallback}>` : `<span class="avatar">${esc(r.initials || '?')}</span>`}
        <span><b>${esc(r.name)}</b><small>${r.type === 'team' ? 'Equipo' : 'Jugador'} · ${esc(r.sub)}</small></span></a>`).join('')
      : '<div class="gs-empty">Sin resultados en las ligas de KJ Picks</div>';
    box.hidden = false;
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { close(); return; }
    box.innerHTML = '<div class="gs-empty">Buscando…</div>'; box.hidden = false;
    timer = setTimeout(async () => {
      const my = ++seq;
      try { const list = await searchAll(q); if (my === seq) paint(list); }
      catch { if (my === seq) { box.innerHTML = '<div class="gs-empty">No se pudo buscar.</div>'; } }
    }, 300);
  });
  input.addEventListener('keydown', (e) => {
    const items = [...box.querySelectorAll('.gs-item')];
    if (e.key === 'Escape') { input.blur(); close(); return; }
    if (!items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((it, i) => it.classList.toggle('on', i === sel));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      (items[sel] || items[0]).click();
    }
  });
  box.addEventListener('click', (e) => { if (e.target.closest('.gs-item')) { input.value = ''; close(); document.getElementById('sidebar')?.classList.remove('open'); } });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '')) { e.preventDefault(); input.focus(); }
  });
})();
