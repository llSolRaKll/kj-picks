/* KJ Picks – ¿Acierta el modelo? Comprobación con partidos ya jugados (backtest)
 *
 * Para cada partido terminado de los últimos días se rehace la predicción usando SOLO los partidos
 * que cada equipo había jugado antes de esa fecha, y se compara con el resultado real.
 */
const BT_DAYS = { soccer: 21, basketball: 7 };

async function pastEvents(league) {
  const n = BT_DAYS[league.sport];
  const today = new Date();
  const days = Array.from({ length: n }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - 1 - i); return ymd(d); });
  const res = await Promise.all(days.map((d) => api(`site/site/v2/sports/${league.sport}/${league.slug}/scoreboard?dates=${d}`).catch(() => ({ events: [] }))));
  const seen = new Set();
  return res.flatMap((r) => r.events || []).filter((e) => e.competitions?.[0]?.status?.type?.completed && !seen.has(e.id) && seen.add(e.id))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
}

async function renderBacktest(league) {
  const box = document.getElementById('backtest');
  if (!box) return;
  box.innerHTML = '<div class="card"><div class="sk" style="height:180px"></div></div>';
  const page = location.hash;
  const isNba = league.sport === 'basketball';
  const [events, ctx] = await Promise.all([pastEvents(league), isNba ? nbaContext() : soccerContext(league)]);
  const mu = isNba ? ctx.leaguePA : ctx.leagueGA;
  const rows = (await pool(events, 6, async (e) => {
    const c = e.competitions[0];
    const H = c.competitors.find((x) => x.homeAway === 'home'), A = c.competitors.find((x) => x.homeAway === 'away');
    const date = new Date(e.date);
    const before = (list) => list.filter((g) => g.date < date - 3600000);
    const [gh, ga] = await Promise.all([teamMatches(league, H.id).then(before), teamMatches(league, A.id).then(before)]);
    if (gh.length < 3 || ga.length < 3 || !mu) return null;
    const sH = scoreOf(H), sA = scoreOf(A);
    if (isNaN(sH) || isNaN(sA)) return null;
    const actual = sH > sA ? 'H' : sH < sA ? 'A' : 'D';
    if (isNba) {
      const p = nbaPredict(gh, ga, date, mu);
      const pick = p.pH >= 0.5 ? 'H' : 'A';
      return { e, H, A, date, sH, sA, actual, pick, pPick: Math.max(p.pH, 1 - p.pH), pActual: actual === 'H' ? p.pH : 1 - p.pH,
        hit: pick === actual, total: p.ph + p.pa, totalReal: sH + sA, brier: (p.pH - (actual === 'H' ? 1 : 0)) ** 2, pH: p.pH };
    }
    const [lh, la] = expectedGoals(gh, ga, mu, true);
    const m = matchModel(lh, la);
    const probs = { H: m.w, D: m.d, A: m.l };
    const pick = Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0];
    const brier = ['H', 'D', 'A'].reduce((s, k) => s + (probs[k] - (k === actual ? 1 : 0)) ** 2, 0);
    return { e, H, A, date, sH, sA, actual, pick, pPick: probs[pick], pActual: probs[actual], hit: pick === actual,
      overHit: (m.over >= 0.5) === (sH + sA > 2.5), bttsHit: (m.btts >= 0.5) === (sH > 0 && sA > 0), brier, best: m.best,
      m, total: lh + la, totalReal: sH + sA };
  })).filter((r) => r && r.e);
  if (location.hash !== page || !document.getElementById('backtest')) return;
  if (!rows.length) { box.innerHTML = ''; return; }

  const pct = (x) => fmt(x * 100, 0) + '%';
  const rate = (k) => rows.filter((r) => r[k]).length / rows.length;
  const conf = rows.filter((r) => r.pPick >= (isNba ? 0.7 : 0.55));
  const ab = (c) => c.team?.abbreviation || c.team?.shortDisplayName || '?';
  const pickTxt = (r) => (r.pick === 'H' ? ab(r.H) : r.pick === 'A' ? ab(r.A) : 'Empate');
  const kpi = (label, val, sub, tip) => `<div class="kpi has-spot" data-tip="${esc(label)}|${esc(tip)}">${SPOT}<span>${esc(label)}</span><b>${val}</b><small>${sub}</small></div>`;
  // Referencia: acertar siempre al local
  const homeRate = rows.filter((r) => r.actual === 'H').length / rows.length;

  box.innerHTML = `<div class="card bt-card"><div class="card-head"><div><h2>🎯 ¿Acierta el modelo?</h2>
      <div class="sub">${rows.length} partidos de los últimos ${BT_DAYS[league.sport]} días, predichos solo con los datos previos a cada partido</div></div></div>
    <div class="kpis">
      ${kpi(isNba ? 'Acierto del ganador' : 'Acierto 1X2', cu(rate('hit') * 100, 0, '%'), `${rows.filter((r) => r.hit).length} de ${rows.length} · siempre local: ${pct(homeRate)}`, isNba ? 'Partidos en que ganó el equipo favorito del modelo' : 'Partidos en que el resultado más probable del modelo (local, empate o visitante) fue el real')}
      ${conf.length ? kpi(isNba ? 'Favoritos claros (70%+)' : 'Favoritos claros (55%+)', cu(conf.filter((r) => r.hit).length / conf.length * 100, 0, '%'), `${conf.filter((r) => r.hit).length} de ${conf.length} partidos`, 'Acierto solo en los partidos con un favorito claro') : ''}
      ${isNba ? kpi('Error medio del total', cu(mean(rows.map((r) => Math.abs(r.total - r.totalReal))), 1, ' pts'), 'puntos de diferencia con el total real', 'Diferencia media entre los puntos totales esperados y los reales')
        : kpi('Acierto +2,5 goles', cu(rate('overHit') * 100, 0, '%'), 'más / menos de 2,5', 'Partidos en que acertó si habría más o menos de 2,5 goles') + kpi('Acierto ambos marcan', cu(rate('bttsHit') * 100, 0, '%'), 'sí / no', 'Partidos en que acertó si marcarían los dos equipos')}
      ${kpi('Puntuación Brier', cu(mean(rows.map((r) => r.brier)), 3), isNba ? 'más baja = mejor · azar: 0,250' : 'más baja = mejor · azar: 0,667', 'Mide lo bien calibradas que están las probabilidades: 0 sería perfecto')}
    </div>
    ${calibration(rows, isNba)}
    <div class="bt-list">${rows.slice(0, 12).map((r) => `<div class="bt-row ${r.hit ? 'ok' : 'ko'}" data-tip="${esc(`${r.H.team?.displayName} ${r.sH}-${r.sA} ${r.A.team?.displayName}|Pronóstico: ${pickTxt(r)} (${pct(r.pPick)})${r.best ? ` · más probable ${r.best.i}-${r.best.j}` : ''}|${r.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`)}">
        <span class="bt-ico">${r.hit ? '✓' : '✗'}</span>
        <img src="${esc(teamLogo(r.H.team || {}))}" alt="" ${imgFallback}><b>${esc(ab(r.H))} ${r.sH}–${r.sA} ${esc(ab(r.A))}</b><img src="${esc(teamLogo(r.A.team || {}))}" alt="" ${imgFallback}>
        <small>Pronóstico: ${esc(pickTxt(r))} · ${pct(r.pPick)}</small></div>`).join('')}</div>
    <p class="note">ⓘ La media de ${isNba ? 'puntos' : 'goles'} de la liga es la actual, así que hay una pequeña ventaja respecto a una predicción hecha de verdad antes del partido. Con pocos partidos, los porcentajes pueden variar mucho.</p></div>`;
}

// Calibración: probabilidad media prevista frente a lo que pasó de verdad
function calibration(rows, isNba) {
  const avg = (f) => mean(rows.map(f));
  const items = isNba
    ? [['Gana el local', avg((r) => r.pH), avg((r) => (r.actual === 'H' ? 1 : 0)), true], ['Puntos por partido', avg((r) => r.total), avg((r) => r.totalReal), false]]
    : [['Gana el local', avg((r) => r.m.w), avg((r) => (r.actual === 'H' ? 1 : 0)), true], ['Empate', avg((r) => r.m.d), avg((r) => (r.actual === 'D' ? 1 : 0)), true],
       ['Más de 2,5 goles', avg((r) => r.m.over), avg((r) => (r.totalReal > 2.5 ? 1 : 0)), true], ['Ambos marcan', avg((r) => r.m.btts), avg((r) => (r.sH > 0 && r.sA > 0 ? 1 : 0)), true],
       ['Goles por partido', avg((r) => r.total), avg((r) => r.totalReal), false]];
  const show = (v, p) => (p ? fmt(v * 100, 0) + '%' : fmt(v, isNba ? 1 : 2));
  return `<div class="cal"><div class="cal-title">Calibración · previsto frente a real <span class="muted-s">(si las cifras se parecen, las probabilidades son fiables)</span></div>
    <div class="cal-grid">${items.map(([k, pv, rv, p]) => { const w = (v) => (p ? v * 100 : (v / (Math.max(pv, rv) * 1.15 || 1)) * 100); return `<div class="cal-item"><span>${esc(k)}</span>
      <div class="cal-bar"><i class="pv" style="width:${w(pv)}%"></i><b>${show(pv, p)}</b></div>
      <div class="cal-bar"><i class="rv" style="width:${w(rv)}%"></i><b>${show(rv, p)}</b></div></div>`; }).join('')}</div>
    <div class="cal-legend"><span><i class="pv"></i>Previsto</span><span><i class="rv"></i>Real</span></div></div>`;
}
