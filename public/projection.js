/* KJ Picks – Proyección de final de temporada (simulación de Monte Carlo)
 *
 * Fútbol: la fuerza de cada equipo son sus goles a favor y en contra por partido, regresados a la media
 *   de la liga con 3 partidos "ficticios" de media. Cada partido que le queda se simula contra un rival
 *   medio con el modelo de Poisson (victoria / empate / derrota).
 * NBA: su % de victorias regresado un 30% hacia el 50%, partido a partido.
 * En cada simulación la fuerza de cada equipo varía un poco (incertidumbre de la estimación).
 * Se simula la temporada SIMS veces y se cuenta cuántas veces acaba cada equipo en cada zona.
 */
const SIMS = 4000;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

const PROJ_ZONES = {
  liga: { total: (n) => (n - 1) * 2, zones: [['Campeón', (p) => p === 1], ['Champions', (p) => p <= 4], ['Descenso', (p, n) => p > n - 3, true]] },
  ucl: { total: () => 8, zones: [['Top 8', (p) => p <= 8], ['Top 24', (p) => p <= 24], ['Eliminado', (p) => p > 24, true]] },
  nba: { total: () => 82, zones: [['1º de conf.', (p) => p === 1], ['Playoffs', (p) => p <= 6], ['Play-in', (p) => p > 6 && p <= 10]] },
};

function projectStandings(league, entries) {
  const cfg = PROJ_ZONES[league.zones];
  const n = entries.length;
  if (!cfg || n < 2) return null;
  const isNba = league.sport === 'basketball';
  const total = cfg.total(n);
  const teams = entries.map((e) => {
    const gp = getStat(e, 'gamesPlayed').v ?? ((getStat(e, 'wins').v || 0) + (getStat(e, 'losses').v || 0) + (getStat(e, 'ties').v || 0));
    return { id: e.team.id, e, gp, left: Math.max(0, total - gp), now: isNba ? getStat(e, 'wins').v || 0 : getStat(e, 'points').v || 0,
      gf: getStat(e, 'pointsFor').v || 0, ga: getStat(e, 'pointsAgainst').v || 0, w: getStat(e, 'wins').v || 0 };
  });
  if (teams.every((t) => !t.gp)) return null;
  const mu = teams.reduce((s, t) => s + t.gf, 0) / Math.max(1, teams.reduce((s, t) => s + t.gp, 0));
  for (const t of teams) {
    if (isNba) { const wp = t.gp ? t.w / t.gp : 0.5; t.pw = 0.5 + 0.7 * (wp - 0.5); t.exp = t.now + t.left * t.pw; continue; }
    const lf = (t.gf + 3 * mu) / (t.gp + 3), la = (t.ga + 3 * mu) / (t.gp + 3);
    const m = matchModel(lf, la);
    t.pw = m.w; t.pd = m.d;
    t.exp = t.now + t.left * (3 * m.w + m.d);
  }
  const counts = teams.map(() => cfg.zones.map(() => 0));
  const pts = new Array(n);
  const idx = teams.map((_, i) => i);
  for (let s = 0; s < SIMS; s++) {
    for (let i = 0; i < n; i++) {
      const t = teams[i]; let p = t.now;
      // Incertidumbre sobre la fuerza real del equipo: en cada simulación su probabilidad de ganar varía un poco
      const pw = clamp(t.pw + gauss() * (isNba ? 0.05 : 0.07), 0.02, 0.95);
      for (let g = 0; g < t.left; g++) { const r = Math.random(); p += isNba ? (r < pw ? 1 : 0) : r < pw ? 3 : r < pw + t.pd ? 1 : 0; }
      pts[i] = p + Math.random() * 0.01; // desempate aleatorio
    }
    idx.sort((a, b) => pts[b] - pts[a]);
    idx.forEach((ti, k) => cfg.zones.forEach(([, f], z) => { if (f(k + 1, n)) counts[ti][z]++; }));
  }
  const out = {};
  teams.forEach((t, i) => { out[t.id] = { exp: t.exp, left: t.left, probs: counts[i].map((c) => c / SIMS) }; });
  return { byId: out, zones: cfg.zones, unit: isNba ? 'victorias' : 'puntos' };
}

function projectionCard(league, entries, proj, title) {
  if (!proj) return '';
  const rows = [...entries].sort((a, b) => proj.byId[b.team.id].exp - proj.byId[a.team.id].exp);
  const pc = (x) => (x < 0.005 ? '<span class="muted-s">–</span>' : x > 0.995 ? '>99%' : fmt(x * 100, 0) + '%');
  const cell = (x, bad) => `<td class="pj-cell"><span class="pj-bar ${bad ? 'bad' : ''}" style="--w:${x * 100}%"></span><b>${pc(x)}</b></td>`;
  return `<div class="card pj-card"><div class="card-head"><div><h2>🔮 Proyección de final de temporada${title ? ' · ' + esc(title) : ''}</h2>
      <div class="sub">${fmt(SIMS, 0)} simulaciones del resto de la temporada${proj.fixtures ? ' con el calendario real de cada equipo' : ''} · ${proj.unit} esperados al final</div></div></div>
    <div class="table-wrap"><table><thead><tr><th>#</th><th class="l">Equipo</th><th>Quedan</th><th>${proj.unit === 'puntos' ? 'Pts' : 'V'} proy.</th>${proj.zones.map(([z]) => `<th>${esc(z)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((e, i) => { const p = proj.byId[e.team.id]; return `<tr class="click" onclick="location.hash='#/${league.slug}/equipo/${e.team.id}'"><td><span class="pos">${i + 1}</span></td>
        <td class="l"><span class="team-cell"><img src="${esc(teamLogo(e.team))}" alt="" ${imgFallback}>${esc(e.team.shortDisplayName || e.team.displayName)}</span></td>
        <td>${p.left}</td><td class="pts-cell">${fmt(p.exp, 0)}</td>${p.probs.map((x, z) => cell(x, proj.zones[z][2])).join('')}</tr>`; }).join('')}
    </tbody></table></div>
    <p class="note">ⓘ ${league.sport === 'basketball'
      ? proj.fixtures ? 'Cada partido que queda en el calendario se simula con la probabilidad de victoria del modelo de Partidos (ataque contra defensa del rival concreto, regresados a la media, con ventaja de campo) y un margen de incertidumbre sobre el nivel de cada equipo. Así cuenta la dificultad del calendario. No aplica los desempates oficiales.' : 'Cada partido restante se simula con el % de victorias del equipo acercado un 30% al 50% (regresión a la media). No tiene en cuenta el calendario concreto ni lesiones.'
      : proj.fixtures ? 'Cada partido que queda en el calendario se simula con un modelo de Poisson: ataque de cada equipo contra la defensa del rival concreto, acercados a la media de la liga, con ventaja de campo y un margen de incertidumbre sobre su nivel real. Así cuenta la dificultad del calendario de cada uno. No aplica los desempates oficiales.'
      : 'Cada partido restante se simula con un modelo de Poisson a partir de los goles a favor y en contra del equipo, acercados a la media de la liga, con un margen de incertidumbre sobre su nivel real. No tiene en cuenta el calendario concreto ni los desempates oficiales.'}</p></div>`;
}

/* ---------- Fútbol: proyección con el CALENDARIO REAL que le queda a cada equipo ----------
 * Cada partido pendiente se simula con los goles esperados de los dos equipos concretos
 * (ataque propio × defensa rival, regresados a la media) y ±10% por jugar en casa o fuera.
 * Así se tiene en cuenta la dificultad del calendario de cada uno. */
async function projectWithFixtures(league, entries) {
  const cfg = PROJ_ZONES[league.zones];
  if (cfg && league.sport === 'basketball') return projectNbaWithSchedule(league, entries, cfg);
  if (!cfg || league.sport !== 'soccer') return null;
  const isUcl = league.zones === 'ucl';
  const n = entries.length;
  const st = new Map(entries.map((e) => {
    const gp = getStat(e, 'gamesPlayed').v || 0;
    return [String(e.team.id), { gp, gf: getStat(e, 'pointsFor').v || 0, ga: getStat(e, 'pointsAgainst').v || 0, now: getStat(e, 'points').v || 0 }];
  }));
  const tot = [...st.values()];
  const mu = tot.reduce((s, t) => s + t.gf, 0) / Math.max(1, tot.reduce((s, t) => s + t.gp, 0));
  if (!mu) return null;
  const att = (t) => (t.gf + 3 * mu) / (t.gp + 3) / mu, def = (t) => (t.ga + 3 * mu) / (t.gp + 3) / mu;

  const scheds = await pool(entries, 6, (e) => getFixtures(league, e.team.id).catch(() => null));
  const seen = new Set(), games = [];
  for (const sc of scheds) for (const ev of sc?.events || []) {
    const c = ev.competitions?.[0];
    if (!c || c.status?.type?.completed || seen.has(ev.id)) continue;
    // Champions: solo cuentan los partidos de la fase liga para la tabla
    if (isUcl && !/league/i.test(ev.seasonType?.name || '')) continue;
    const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
    const th = st.get(String(H?.id)), ta = st.get(String(A?.id));
    if (!th || !ta) continue;
    seen.add(ev.id);
    const m = matchModel(clamp(mu * att(th) * def(ta) * 1.1, 0.15, 4.5), clamp(mu * att(ta) * def(th) * 0.9, 0.15, 4.5));
    games.push({ h: String(H.id), a: String(A.id), w: m.w, d: m.d });
  }
  if (!games.length) return null;

  const ids = entries.map((e) => String(e.team.id));
  const pos = new Map(ids.map((id, i) => [id, i]));
  const exp = ids.map((id) => st.get(id).now), left = ids.map(() => 0);
  for (const g of games) {
    const hi = pos.get(g.h), ai = pos.get(g.a);
    exp[hi] += 3 * g.w + g.d; exp[ai] += 3 * (1 - g.w - g.d) + g.d; left[hi]++; left[ai]++;
  }
  const counts = ids.map(() => cfg.zones.map(() => 0));
  const pts = new Array(n), idx = ids.map((_, i) => i);
  for (let s = 0; s < SIMS; s++) {
    for (let i = 0; i < n; i++) pts[i] = st.get(ids[i]).now + Math.random() * 0.01;
    // Incertidumbre sobre el nivel de cada equipo en esta simulación
    const shift = ids.map(() => gauss() * 0.06);
    for (const g of games) {
      const hi = pos.get(g.h), ai = pos.get(g.a);
      const w = clamp(g.w + shift[hi] - shift[ai], 0.02, 0.96 - g.d);
      const r = Math.random();
      if (r < w) pts[hi] += 3; else if (r < w + g.d) { pts[hi] += 1; pts[ai] += 1; } else pts[ai] += 3;
    }
    idx.sort((a, b) => pts[b] - pts[a]);
    idx.forEach((ti, k) => cfg.zones.forEach(([, f], z) => { if (f(k + 1, n)) counts[ti][z]++; }));
  }
  const byId = {};
  ids.forEach((id, i) => { byId[id] = { exp: exp[i], left: left[i], probs: counts[i].map((c) => c / SIMS) }; });
  return { byId, zones: cfg.zones, unit: 'puntos', fixtures: true };
}

/* ---------- NBA: proyección con el calendario real (partidos contra rivales de las dos conferencias) ----------
 * Probabilidad de victoria de cada partido = Normal(diferencia esperada, σ 13), igual que en Partidos:
 * puntos esperados = ataque propio × defensa rival / media, regresados un 40% a la media, ±1,2 por campo. */
async function projectNbaWithSchedule(league, entries, cfg) {
  const { defense, leaguePA: lg } = await nbaContext();
  if (!lg) return null;
  const ids = Object.keys(defense);
  const scheds = await pool(ids, 6, (id) => getSchedule(league, id).catch(() => null));
  const seen = new Set(), games = [];
  const shrink = (v) => lg + 0.6 * (v - lg);
  for (const sc of scheds) for (const ev of sc?.events || []) {
    const c = ev.competitions?.[0];
    if (!c || c.status?.type?.completed || c.status?.type?.state === 'in' || seen.has(ev.id)) continue;
    const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
    const dh = defense[H?.id], da = defense[A?.id];
    if (!dh?.pf || !da?.pf) continue;
    seen.add(ev.id);
    const ph = shrink((dh.pf * da.pa) / lg) + 1.2, pa = shrink((da.pf * dh.pa) / lg) - 1.2;
    games.push({ h: String(H.id), a: String(A.id), p: normCdf((ph - pa) / 13) });
  }
  if (!games.length) return null;
  const all = ids.map(String), pos = new Map(all.map((id, i) => [id, i]));
  const exp = all.map((id) => defense[id].w), left = all.map(() => 0);
  for (const g of games) { exp[pos.get(g.h)] += g.p; exp[pos.get(g.a)] += 1 - g.p; left[pos.get(g.h)]++; left[pos.get(g.a)]++; }
  const group = entries.map((e) => String(e.team.id)).filter((id) => pos.has(id));
  const n = group.length;
  const counts = group.map(() => cfg.zones.map(() => 0));
  const wins = new Array(all.length);
  const gIdx = group.map((_, i) => i);
  for (let s = 0; s < SIMS; s++) {
    const shift = all.map(() => gauss() * 0.05);
    for (let i = 0; i < all.length; i++) wins[i] = defense[all[i]].w + Math.random() * 0.01;
    for (const g of games) {
      const hi = pos.get(g.h), ai = pos.get(g.a);
      if (Math.random() < clamp(g.p + shift[hi] - shift[ai], 0.02, 0.98)) wins[hi]++; else wins[ai]++;
    }
    gIdx.sort((a, b) => wins[pos.get(group[b])] - wins[pos.get(group[a])]);
    gIdx.forEach((gi, k) => cfg.zones.forEach(([, f], z) => { if (f(k + 1, n)) counts[gi][z]++; }));
  }
  const byId = {};
  group.forEach((id, i) => { const j = pos.get(id); byId[id] = { exp: exp[j], left: left[j], probs: counts[i].map((c) => c / SIMS) }; });
  return { byId, zones: cfg.zones, unit: 'victorias', fixtures: true };
}
