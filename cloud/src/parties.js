// James is used in bursts: a lot in one evening, then not even plugged in for
// weeks. Trends by calendar would be mostly gaps, so the unit here is the
// party: pours belong together until nothing has been poured for GAP_MS.

const GAP_MS = 6 * 3600e3;
const HOUR_MS = 3600e3;
const SPIRIT = /^(vodka|gin|rum|whisk(e)?y|tequila|jaloviina|bols|carillo|brandy|cognac|vermouth|liqueur|campari|aperol)\b/i;
const PERISHABLE = /juice|cranberry|orange|apple|pineapple|lime|lemon|grapefruit|milk|cream/i;

export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// "5 × vodka" is a round of shots: five glasses in one pour.
function glassesIn(name) {
  const m = /^(\d{1,2}) × /.exec(name || '');
  return m ? Number(m[1]) : 1;
}

function summarise(pours) {
  const at = pours.map((p) => p.at);
  const start = at[0];
  const drinks = {};
  const bottles = {};
  const curve = []; // [minutes since the first pour, glasses so far]
  let glasses = 0;
  let spiritsMl = 0;
  let glassesKnown = 0; // those whose ingredients were reported (older ones weren't)
  for (const p of pours) {
    const n = glassesIn(p.name);
    glasses += n;
    curve.push([Math.round((p.at - start) / 60e3), glasses]);
    const name = p.name || '?';
    drinks[name] = (drinks[name] || 0) + 1;
    if (!p.ingredients) continue;
    glassesKnown += n;
    for (const ing of p.ingredients) {
      const ml = Number(ing?.serving ?? ing?.ml) || 0;
      if (!ing?.name || ml <= 0) continue;
      bottles[ing.name] = (bottles[ing.name] || 0) + ml;
      if (SPIRIT.test(ing.name)) spiritsMl += ml;
    }
  }
  // The busiest 60 minutes, wherever they start.
  let peak = 0;
  for (let from = 0, to = 0, n = 0; to < pours.length; to++) {
    n += glassesIn(pours[to].name);
    while (at[to] - at[from] >= HOUR_MS) n -= glassesIn(pours[from++].name);
    peak = Math.max(peak, n);
  }
  return {
    start: new Date(start).toISOString(),
    end: new Date(at[at.length - 1]).toISOString(),
    glasses,
    peakPerHour: peak,
    minutes: Math.round((at[at.length - 1] - start) / 60e3),
    spiritsPerGlassMl: glassesKnown ? Math.round(spiritsMl / glassesKnown) : null,
    drinks,
    bottles,
    curve,
  };
}

// pours: [{pouredAt, friendlyName, ingredients}], any order. Oldest party first.
export function partiesFrom(pours) {
  const sorted = pours
    .map((p) => ({at: Date.parse(p.pouredAt), name: p.friendlyName, ingredients: Array.isArray(p.ingredients) ? p.ingredients : null}))
    .filter((p) => Number.isFinite(p.at))
    .sort((a, b) => a.at - b.at);
  const groups = [];
  for (const p of sorted) {
    const last = groups[groups.length - 1];
    if (last && p.at - last[last.length - 1].at <= GAP_MS) last.push(p);
    else groups.push([p]);
  }
  return groups.map(summarise);
}

// Is there enough in the bottles for the next one? Compared with the last few
// parties: `usualMl` is their median, `mostMl` the thirstiest of them.
export function supplies(parties, bottles, now = Date.now()) {
  const recent = parties.filter((p) => Object.keys(p.bottles).length).slice(-5);
  const lastEnd = parties.length ? Date.parse(parties[parties.length - 1].end) : null;
  const idleDays = lastEnd === null ? null : Math.floor((now - lastEnd) / 86400e3);
  const levels = {};
  for (const b of bottles) {
    if (!b?.name || b.name === 'empty') continue;
    const l = (levels[b.name] ||= {ml: 0, opened: false});
    l.ml += Number(b.capacityMl) || 0;
    if (Number(b.capacityMl) < Number(b.originalCapacityMl)) l.opened = true;
  }
  return Object.entries(levels).map(([name, {ml, opened}]) => {
    const used = recent.map((p) => p.bottles[name] || 0);
    const mostMl = used.length ? Math.max(...used) : null;
    return {
      name,
      levelMl: ml,
      usualMl: median(used),
      mostMl,
      missingMl: mostMl === null ? null : Math.max(0, mostMl - ml),
      // An opened carton doesn't keep through a break of weeks.
      stale: opened && PERISHABLE.test(name) && idleDays !== null && idleDays >= 5,
    };
  });
}

export {GAP_MS};
