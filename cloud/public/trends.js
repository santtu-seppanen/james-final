// The Trends tab: party by party instead of by calendar (see src/parties.js).
// Plain SVG, no library. window.JamesTrends.render(root, data) draws it all.
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var SPARK_PARTIES = 12;
  var COLUMN_PARTIES = 20;
  var PACE_BEFORE = 5; // earlier parties behind the latest one
  var RANGES = [
    {id: 'last', label: 'Last party', count: 1},
    {id: 'five', label: 'Last 5', count: 5},
    {id: 'all', label: 'All', count: Infinity},
  ];
  var range = 'last';

  function h(tag, attrs, children) {
    var svg = /^(svg|g|path|rect|line|circle|text)$/.test(tag);
    var node = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }

  // ---------- numbers ----------

  function median(list) {
    var s = list.slice().sort(function (a, b) { return a - b; });
    if (!s.length) return null;
    var m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function day(iso, withYear) {
    return new Date(iso).toLocaleDateString([], withYear ? {day: 'numeric', month: 'short', year: 'numeric'} : {day: 'numeric', month: 'short'});
  }
  function clock(minutes) {
    var hrs = Math.floor(minutes / 60);
    var min = Math.round(minutes % 60);
    return hrs ? hrs + ' h' + (min ? ' ' + min + ' min' : '') : min + ' min';
  }
  function daysBetween(a, b) {
    return Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
  }
  function gap(days) {
    return days < 14 ? days + ' d' : Math.round(days / 7) + ' wk';
  }
  // Round steps, whole numbers only: there are no half drinks.
  function ticks(max) {
    var step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(function (s) { return max / s <= 5; }) || 1000;
    var out = [];
    for (var v = 0; v < max + step; v += step) out.push(v);
    return out;
  }
  function add(target, more) {
    Object.keys(more).forEach(function (k) { target[k] = (target[k] || 0) + more[k]; });
    return target;
  }

  // ---------- tooltip ----------

  var tip = null;
  // rows: [{value, label, key: 'now' | 'before' | undefined}]
  function showTip(anchor, title, rows) {
    if (!tip) document.body.appendChild((tip = h('div', {class: 'viz-tip', role: 'status'})));
    tip.textContent = '';
    tip.appendChild(h('div', {class: 'viz-tip__title', text: title}));
    rows.forEach(function (r) {
      tip.appendChild(h('div', {class: 'viz-tip__row'}, [
        r.key ? h('i', {class: 'viz-key viz-key--' + r.key}) : null,
        h('strong', {text: r.value}),
        h('span', {text: ' ' + r.label}),
      ]));
    });
    tip.hidden = false;
    var box = tip.getBoundingClientRect();
    var x = Math.min(window.innerWidth - box.width - 8, Math.max(8, anchor.x - box.width / 2));
    var y = anchor.y - box.height - 10;
    tip.style.left = x + 'px';
    tip.style.top = (y < 8 ? anchor.y + 18 : y) + 'px';
  }
  function hideTip() {
    if (tip) tip.hidden = true;
  }
  function onMark(node, title, rows) {
    function show() {
      var b = node.getBoundingClientRect();
      showTip({x: b.left + b.width / 2, y: b.top}, title, rows);
    }
    node.addEventListener('pointerenter', show);
    node.addEventListener('focus', show);
    node.addEventListener('pointerleave', hideTip);
    node.addEventListener('blur', hideTip);
  }

  // ---------- tiles ----------

  function spark(values) {
    var known = values.filter(function (v) { return v !== null; });
    if (known.length < 2) return null;
    var w = 132, hgt = 36, pad = 5;
    var lo = Math.min.apply(null, known), hi = Math.max.apply(null, known);
    var x = function (i) { return pad + (i * (w - 2 * pad)) / (values.length - 1); };
    var y = function (v) { return hi === lo ? hgt / 2 : hgt - pad - ((v - lo) / (hi - lo)) * (hgt - 2 * pad); };
    var points = values.map(function (v, i) { return v === null ? null : [x(i), y(v)]; }).filter(Boolean);
    var end = points[points.length - 1];
    return h('svg', {class: 'viz-spark', viewBox: '0 0 ' + w + ' ' + hgt, width: w, height: hgt, 'aria-hidden': 'true'}, [
      h('path', {class: 'viz-line viz-line--quiet', d: 'M' + points.join('L')}),
      h('circle', {class: 'viz-dot', cx: end[0], cy: end[1], r: 4}),
    ]);
  }

  // `of(party)` is the number followed. More is neither good nor bad here, so
  // the comparison has no color.
  function tile(label, parties, of, show, note) {
    var values = parties.map(of);
    var now = values[values.length - 1];
    var usual = median(values.slice(0, -1).filter(function (v) { return v !== null; }));
    return h('div', {class: 'stat-tile'}, [
      h('div', {class: 'stat-tile__label', text: label}),
      h('div', {class: 'stat-tile__value viz-figure', text: now === null ? '–' : show(now)}),
      h('div', {class: 'viz-sub', text: note || (usual === null || now === null ? 'nothing to compare with yet' : 'usually ' + show(Math.round(usual)))}),
      spark(values.slice(-SPARK_PARTIES)),
    ]);
  }

  // ---------- charts ----------

  function frame(width, height, label, children) {
    return h('svg', {class: 'viz-chart', viewBox: '0 0 ' + width + ' ' + height, width: width, height: height, role: 'group', 'aria-label': label}, children);
  }
  function yAxis(values, y, left, right) {
    var g = h('g', {});
    values.forEach(function (v) {
      g.appendChild(h('line', {class: v ? 'viz-grid' : 'viz-base', x1: left, x2: right, y1: y(v), y2: y(v)}));
      g.appendChild(h('text', {class: 'viz-axis', x: left - 8, y: y(v) + 4, 'text-anchor': 'end', text: v}));
    });
    return g;
  }

  // One column for each party, evenly spaced; the breaks between them are
  // told in words, not drawn to scale.
  function columns(all, width) {
    var shown = all.slice(-COLUMN_PARTIES);
    var offset = all.length - shown.length;
    var H = 210, L = 34, R = 8, T = 20, B = 26;
    var scale = ticks(Math.max.apply(null, shown.map(function (p) { return p.glasses; })));
    var top = scale[scale.length - 1];
    var y = function (v) { return H - B - (v / top) * (H - T - B); };
    var band = Math.min(96, (width - L - R) / shown.length);
    var bar = Math.min(24, band - 4);
    var every = Math.ceil(52 / band);
    var best = Math.max.apply(null, shown.map(function (p) { return p.glasses; }));
    var labelledBest = false;
    var svg = frame(width, H, 'Drinks at each party', [yAxis(scale, y, L, width - R)]);
    shown.forEach(function (p, i) {
      var x = L + band * i + (band - bar) / 2;
      var yTop = y(p.glasses), base = y(0), r = Math.min(4, base - yTop);
      var last = i === shown.length - 1;
      var hit = h('g', {class: 'viz-hit', tabindex: 0, role: 'img', 'aria-label': day(p.start, true) + ': ' + p.glasses + ' drinks'}, [
        h('rect', {class: 'viz-hit__area', x: L + band * i, y: T, width: band, height: H - T - B}),
        h('path', {class: 'viz-bar', d: 'M' + x + ' ' + base + 'V' + (yTop + r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (bar - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + base + 'z'}),
      ]);
      var previous = all[offset + i - 1];
      onMark(hit, day(p.start, true), [
        {value: String(p.glasses), label: 'drinks'},
        {value: String(p.peakPerHour), label: 'in the busiest hour'},
        {value: clock(p.minutes), label: 'from first to last'},
      ].concat(previous ? [{value: gap(daysBetween(previous.end, p.start)), label: 'since the one before'}] : []));
      svg.appendChild(hit);
      if (last || (p.glasses === best && !labelledBest)) {
        svg.appendChild(h('text', {class: 'viz-label', x: x + bar / 2, y: yTop - 6, 'text-anchor': 'middle', text: p.glasses}));
        labelledBest = labelledBest || p.glasses === best;
      }
      if ((shown.length - 1 - i) % every === 0) {
        svg.appendChild(h('text', {class: 'viz-axis', x: x + bar / 2, y: H - 8, 'text-anchor': 'middle', text: day(p.start)}));
      }
    });
    return svg;
  }

  function glassesAt(party, minute) {
    var n = 0;
    party.curve.forEach(function (c) { if (c[0] <= minute) n = c[1]; });
    return n;
  }

  // The latest party against the ones before it, from the first drink on.
  function pace(all, width) {
    var shown = all.slice(-1 - PACE_BEFORE);
    var now = shown[shown.length - 1];
    var before = shown.slice(0, -1);
    var H = 230, L = 34, R = 44, T = 16, B = 28;
    var span = Math.max(60, Math.max.apply(null, shown.map(function (p) { return p.minutes; })));
    var hoursStep = span <= 360 ? 60 : span <= 720 ? 120 : 240;
    var scale = ticks(Math.max.apply(null, shown.map(function (p) { return p.glasses; })));
    var top = scale[scale.length - 1];
    var x = function (m) { return L + (m / span) * (width - L - R); };
    var y = function (v) { return H - B - (v / top) * (H - T - B); };
    var svg = frame(width, H, 'How the parties went: drinks served since the first one', [yAxis(scale, y, L, width - R)]);
    svg.setAttribute('tabindex', 0);
    for (var m = 0; m <= span; m += hoursStep) {
      svg.appendChild(h('text', {class: 'viz-axis', x: x(m), y: H - 8, 'text-anchor': 'middle', text: m ? m / 60 + ' h' : '0'}));
    }
    shown.forEach(function (p) {
      var latest = p === now;
      var d = 'M' + x(0) + ' ' + y(0);
      p.curve.forEach(function (c) { d += 'H' + x(c[0]) + 'V' + y(c[1]); });
      svg.appendChild(h('path', {class: 'viz-line' + (latest ? '' : ' viz-line--quiet'), d: d}));
      if (latest) {
        svg.appendChild(h('circle', {class: 'viz-dot', cx: x(p.minutes), cy: y(p.glasses), r: 4}));
        svg.appendChild(h('text', {class: 'viz-label', x: x(p.minutes) + 9, y: y(p.glasses) + 4, text: p.glasses}));
      }
    });
    var cross = h('line', {class: 'viz-cross', y1: T, y2: H - B, visibility: 'hidden'});
    svg.appendChild(cross);
    var at = null;
    function show(minute) {
      at = Math.max(0, Math.min(span, Math.round(minute / 15) * 15));
      cross.setAttribute('x1', x(at));
      cross.setAttribute('x2', x(at));
      cross.setAttribute('visibility', 'visible');
      var box = svg.getBoundingClientRect();
      showTip({x: box.left + (x(at) / width) * box.width, y: box.top + T}, clock(at) + ' after the first drink', shown.slice().reverse().map(function (p) {
        return {value: String(glassesAt(p, at)), label: day(p.start) + (at > p.minutes ? ' (over)' : ''), key: p === now ? 'now' : 'before'};
      }));
    }
    function hide() {
      cross.setAttribute('visibility', 'hidden');
      hideTip();
    }
    svg.addEventListener('pointermove', function (e) {
      var box = svg.getBoundingClientRect();
      show(((((e.clientX - box.left) / box.width) * width - L) / (width - L - R)) * span);
    });
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('blur', hide);
    svg.addEventListener('focus', function () { show(now.minutes); });
    svg.addEventListener('keydown', function (e) {
      var step = {ArrowLeft: -15, ArrowRight: 15}[e.key];
      if (!step) return;
      e.preventDefault();
      show(at + step);
    });
    return h('div', {}, [
      svg,
      h('div', {class: 'viz-legend'}, [
        h('span', {}, [h('i', {class: 'viz-key viz-key--now'}), day(now.start)]),
        before.length ? h('span', {}, [h('i', {class: 'viz-key viz-key--before'}), before.length === 1 ? 'the one before' : 'the ' + before.length + ' before it']) : null,
      ]),
    ]);
  }

  // Ranked bars in plain HTML: the name above, the bar, one number at its end.
  function ranked(totals, unit, limit) {
    var rows = Object.keys(totals).map(function (k) { return [k, totals[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
    if (!rows.length) return h('p', {class: 'empty-state', text: 'Not reported for these parties.'});
    var top = rows[0][1];
    return h('ul', {class: 'viz-ranked'}, rows.slice(0, limit).map(function (r) {
      return h('li', {}, [
        h('span', {class: 'viz-ranked__name', text: r[0]}),
        h('span', {class: 'viz-ranked__row'}, [
          h('span', {class: 'viz-ranked__bar', style: 'width:' + ((r[1] / top) * 78).toFixed(1) + '%'}),
          h('span', {class: 'viz-ranked__value', text: r[1] + unit}),
        ]),
      ]);
    }));
  }

  function suppliesTable(supplies) {
    var ml = function (v) { return v === null ? '–' : Math.round(v) + ' ml'; };
    return h('table', {class: 'table viz-table'}, [
      h('thead', {}, [h('tr', {}, ['Bottle', 'Next party', 'Left', 'Usually goes', 'At most'].map(function (t) { return h('th', {text: t}); }))]),
      h('tbody', {}, supplies.map(function (s) {
        var status = s.stale ? ['warn', '⚠ opened, change it'] : s.missingMl === null ? ['', 'no history yet'] : s.missingMl > 0 ? ['warn', '⚠ get ' + ml(s.missingMl) + ' more'] : ['ok', '✓ enough'];
        return h('tr', {}, [
          h('td', {class: 'viz-table__name', text: s.name}),
          h('td', {class: 'viz-status viz-status--' + status[0], text: status[1]}),
          h('td', {text: ml(s.levelMl)}), h('td', {text: ml(s.usualMl)}), h('td', {text: ml(s.mostMl)}),
        ]);
      })),
    ]);
  }

  function partiesTable(parties) {
    return h('details', {class: 'viz-details'}, [
      h('summary', {text: 'All parties as a table'}),
      h('table', {class: 'table viz-table'}, [
        h('thead', {}, [h('tr', {}, ['Party', 'Drinks', 'Busiest hour', 'Length', 'Spirits / drink', 'Favourite'].map(function (t) { return h('th', {text: t}); }))]),
        h('tbody', {}, parties.slice().reverse().map(function (p) {
          var favourite = Object.keys(p.drinks).sort(function (a, b) { return p.drinks[b] - p.drinks[a]; })[0];
          return h('tr', {}, [day(p.start, true), p.glasses, p.peakPerHour, clock(p.minutes), p.spiritsPerGlassMl === null ? '–' : p.spiritsPerGlassMl + ' ml', favourite].map(function (v) { return h('td', {text: String(v)}); }));
        })),
      ]),
    ]);
  }

  function panel(title, sub, content) {
    return h('div', {class: 'panel'}, [h('h2', {text: title}), sub ? h('p', {class: 'viz-panel-sub', text: sub}) : null, content]);
  }

  // ---------- the tab ----------

  function render(root, data) {
    hideTip();
    root.textContent = '';
    var parties = (data && data.parties) || [];
    if (!parties.length) {
      root.appendChild(h('div', {class: 'panel'}, [h('p', {class: 'empty-state', text: 'Nothing poured yet. The first party shows up here a minute after its first drink.'})]));
      return;
    }
    var last = parties[parties.length - 1];
    var now = Date.parse(data.serverTime);
    var on = now - Date.parse(last.end) < 6 * 3600e3;
    var idle = Math.floor((now - Date.parse(last.end)) / 86400e3);
    var gaps = parties.map(function (p, i) { return i ? daysBetween(parties[i - 1].end, p.start) : null; });
    var width = Math.max(300, Math.min(890, (root.clientWidth || 640) - 38));

    root.appendChild(h('h2', {class: 'viz-heading', text: (on ? 'Party going on · ' : 'Last party · ') + day(last.start, true)}));
    root.appendChild(h('div', {class: 'stat-row viz-tiles'}, [
      tile('Drinks', parties, function (p) { return p.glasses; }, String),
      tile('Busiest hour', parties, function (p) { return p.peakPerHour; }, function (v) { return v + ' drinks'; }),
      tile('Length', parties, function (p) { return p.minutes; }, clock),
      tile('Spirits per drink', parties, function (p) { return p.spiritsPerGlassMl; }, function (v) { return v + ' ml'; }),
      h('div', {class: 'stat-tile'}, [
        h('div', {class: 'stat-tile__label', text: 'Break since then'}),
        h('div', {class: 'stat-tile__value viz-figure', text: on ? 'none' : gap(idle)}),
        h('div', {class: 'viz-sub', text: parties.length > 1 ? 'usually ' + gap(Math.round(median(gaps.slice(1)))) + ' between parties' : 'the first party so far'}),
        spark(gaps.slice(1).slice(-SPARK_PARTIES)),
      ]),
    ]));

    root.appendChild(panel('Ready for the next party?', 'What is in the bottles, against what went at the last five parties.', h('div', {class: 'viz-scroll'}, [suppliesTable(data.supplies)])));
    root.appendChild(panel('Drinks per party', parties.length > COLUMN_PARTIES ? 'The latest ' + COLUMN_PARTIES + '.' : '', columns(parties, width)));
    root.appendChild(panel('How the party went', 'Drinks served since the first one.', pace(parties, width)));

    var count = RANGES.filter(function (r) { return r.id === range; })[0].count;
    var chosen = parties.slice(-Math.min(count, parties.length));
    root.appendChild(h('div', {class: 'viz-filter', role: 'group', 'aria-label': 'Parties below'}, RANGES.map(function (r) {
      return h('button', {type: 'button', class: 'btn btn--small ' + (r.id === range ? '' : 'btn--ghost'), 'aria-pressed': String(r.id === range), text: r.label, onclick: function () { range = r.id; render(root, data); }});
    })));
    root.appendChild(h('div', {class: 'two-col'}, [
      panel('Favourites', 'Times poured.', ranked(chosen.reduce(function (t, p) { return add(t, p.drinks); }, {}), '', 8)),
      panel('From the bottles', '', ranked(chosen.reduce(function (t, p) { return add(t, p.bottles); }, {}), ' ml', 8)),
    ]));
    root.appendChild(partiesTable(parties));
  }

  window.JamesTrends = {render: render};
})();
