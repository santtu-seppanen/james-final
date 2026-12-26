// James config UI. Plain JS, no build step.
//
// Model: `current` is the one live config (from GET /api/admin/config),
// `draft` is a deep copy the user edits. When they differ the publish bar
// appears; Publish PUTs the draft with baseVersion = current.version (a
// revision counter, not a history) so a concurrent change from another tab
// is rejected (409) instead of silently overwritten. After publishing, the
// overview is polled until the device reports it applied the config (or
// rejected it).
(function () {
  'use strict';

  var API = '';
  var LOW_FILL = 0.2;
  var FAST_POLL_MS = 10000;
  var SLOW_POLL_MS = 30000;
  var STATS_HOURS = 24 * 365; // used in bursts: a week is usually empty
  var IMAGE_NAMES = [
    'applefizz', 'applemule', 'applewhiskey', 'baybreeze', 'capecodder', 'cosmopolitan', 'cranberry_lime',
    'cranberryspritz', 'cubalibre', 'daiquiri', 'darkstormy', 'drink', 'french75', 'gimlet', 'gin_tonic', 'ginrickey',
    'gintonic', 'grey_drink', 'humppaleka', 'jallujaffa', 'jallukola', 'karpalolonkero', 'lonkero', 'madras',
    'margarita', 'mikahakkinen', 'mimosa', 'mojito', 'moscowmule', 'moukku', 'paloma', 'red_drink', 'rum_coke',
    'rumpunch', 'screwdriver', 'sea_breeze', 'tequila_sunrise', 'tequilasunrise', 'tomcollins', 'tropicalcooler',
    'virginsunrise', 'vodka', 'vodkabattery', 'whiskey', 'whiskeyginger', 'whiskeysour',
  ];
  var DEFAULT_AVAILABLE = ['vodka', 'gin', 'rum', 'whiskey', 'tequila', 'tonic', 'cranberry', 'orangejuice', 'limejuice', 'syrup', 'empty'];

  var state = {
    token: readToken(),
    schema: null,
    overview: null,
    current: null, // {version (revision counter), etag, config, ...} or null when nothing is published
    draft: null,
    stats: null,
    trends: null,
    profiles: null,
    profileId: null,
    invented: null, // {draft, profile}: an AI list not yet added
    own: null, // {drinks: []}: a list being put together by hand
    tab: 'home',
    publishing: false,
  };
  var pollTimer = null;

  // ---------- utilities ----------

  function $(id) {
    return document.getElementById(id);
  }

  function readToken() {
    try {
      return sessionStorage.getItem('jamesCloudAdminToken') || '';
    } catch (e) {
      return '';
    }
  }

  function storeToken(token) {
    state.token = token;
    try {
      if (token) sessionStorage.setItem('jamesCloudAdminToken', token);
      else sessionStorage.removeItem('jamesCloudAdminToken');
    } catch (e) {
      // sessionStorage unavailable; lasts until reload
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  // Key-order independent, matches cloud/shared/config-validate.js canonicalJson.
  function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') {
      return (
        '{' +
        Object.keys(value)
          .sort()
          .filter(function (k) { return value[k] !== undefined; })
          .map(function (k) { return JSON.stringify(k) + ':' + canonical(value[k]); })
          .join(',') +
        '}'
      );
    }
    return JSON.stringify(value === undefined ? null : value);
  }

  function escapeHtml(value) {
    var div = document.createElement('div');
    div.textContent = String(value == null ? '' : value);
    return div.innerHTML;
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === 'class') node.className = attrs[key];
      else if (key === 'text') node.textContent = attrs[key];
      else if (key === 'html') node.innerHTML = attrs[key];
      else if (key.indexOf('on') === 0) node.addEventListener(key.slice(2), attrs[key]);
      else if (attrs[key] !== undefined && attrs[key] !== null && attrs[key] !== false) node.setAttribute(key, attrs[key] === true ? '' : attrs[key]);
    });
    (children || []).forEach(function (child) {
      if (child == null) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }

  function button(label, onClick, cls) {
    return el('button', {type: 'button', class: 'btn ' + (cls || 'btn--ghost btn--small'), onclick: onClick, text: label});
  }

  function formatMl(ml) {
    if (ml == null) return '–';
    return ml + ' ml'; // always millilitres, never litres
  }

  function formatRelative(iso) {
    if (!iso) return 'never';
    var minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return minutes + ' min ago';
    var hours = Math.round(minutes / 60);
    if (hours < 24) return hours + ' h ago';
    return Math.round(hours / 24) + ' d ago';
  }

  function formatDuration(seconds) {
    if (seconds == null) return '–';
    var d = Math.floor(seconds / 86400);
    var h = Math.floor((seconds % 86400) / 3600);
    var m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return d + ' d ' + h + ' h';
    if (h > 0) return h + ' h ' + m + ' min';
    return m + ' min';
  }

  function formatDate(iso) {
    if (!iso) return '–';
    var d = new Date(iso);
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
  }

  function showNotice(message, isError) {
    var node = $('global-notice');
    node.textContent = message || '';
    node.className = 'notice' + (isError ? ' notice--error' : '');
    node.hidden = !message;
  }

  // ---------- API ----------

  function api(method, path, body) {
    return fetch(API + path, {
      method: method,
      headers: Object.assign(
        {authorization: 'Bearer ' + state.token},
        body !== undefined ? {'content-type': 'application/json'} : {}
      ),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { /* not json */ }
        if (response.status === 401) {
          storeToken('');
          showSignedOut('Wrong or expired admin token.');
          throw new Error('unauthorized');
        }
        if (!response.ok) {
          var err = new Error((data && data.error) || 'HTTP ' + response.status);
          err.status = response.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  // ---------- auth / boot ----------

  function showSignedOut(message) {
    $('signed-out').hidden = false;
    $('app').hidden = true;
    $('publish-bar').hidden = true;
    $('auth-toggle').textContent = 'Sign in';
    $('auth-error').textContent = message || '';
    $('auth-error').hidden = !message;
    clearTimeout(pollTimer);
  }

  function boot() {
    if (!state.token) return showSignedOut('');
    $('signed-out').hidden = true;
    $('app').hidden = false;
    $('auth-toggle').textContent = 'Sign out';
    showNotice('Loading…');
    Promise.all([
      api('GET', '/api/admin/schema'),
      api('GET', '/api/admin/overview'),
      api('GET', '/api/admin/config').catch(function (e) {
        if (e.status === 404) return null;
        throw e;
      }),
      api('GET', '/api/admin/stats?hours=' + STATS_HOURS),
      api('GET', '/api/admin/trends'),
      api('GET', '/api/admin/profiles'),
    ])
      .then(function (results) {
        state.profiles = results[5];
        state.schema = results[0];
        state.overview = results[1];
        state.current = results[2];
        state.stats = results[3];
        state.trends = results[4];
        if (state.current) {
          state.draft = clone(state.current.config);
          showNotice('');
        } else {
          // Nothing published yet: start from an empty config.
          state.draft = emptyConfig();
          showNotice('No config published yet. Fill in the bottles and recipes and publish.');
        }
        renderAll();
        schedulePoll();
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') showNotice('Could not load: ' + e.message, true);
      });
  }

  function emptyConfig() {
    var defaults = state.schema ? state.schema.settingsDefaults : {};
    return {schemaVersion: 1, availableBottles: DEFAULT_AVAILABLE.slice(), bottles: [], recipes: {}, settings: clone(defaults)};
  }

  function refreshOverview() {
    return Promise.all([
      api('GET', '/api/admin/overview'),
      api('GET', '/api/admin/stats?hours=' + STATS_HOURS),
      api('GET', '/api/admin/trends'),
    ])
      .then(function (results) {
        var racked = state.draft && canonical(rackNow());
        state.overview = results[0];
        state.stats = results[1];
        if (state.draft && canonical(rackNow()) !== racked) renderRecipes();
        var changed = canonical(results[2].parties) !== canonical(state.trends && state.trends.parties) || canonical(results[2].supplies) !== canonical(state.trends && state.trends.supplies);
        state.trends = results[2];
        renderStatus();
        renderDevice();
        // Redrawing would take the pointer's tooltip away: only for news.
        if (changed) renderTrends();
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') $('status-text').textContent = 'Could not reach backend';
      })
      .then(schedulePoll);
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    if (!state.token) return;
    var fast = state.overview && state.overview.pending;
    pollTimer = setTimeout(refreshOverview, fast ? FAST_POLL_MS : SLOW_POLL_MS);
  }

  // ---------- rendering ----------

  function isDirty() {
    var base = state.current ? state.current.config : null;
    return canonical(state.draft) !== canonical(base);
  }

  function renderAll() {
    renderStatus();
    renderTabs();
    renderDevice();
    renderTrends();
    renderProfiles();
    renderBottles();
    renderRecipes();
    renderSettings();
    renderPublishBar();
  }

  function renderStatus() {
    var device = state.overview && state.overview.device;
    var badge = $('status-badge');
    var text = $('status-text');
    if (!device) {
      badge.className = 'status-badge status-badge--unknown';
      text.textContent = 'Device never seen';
    } else {
      badge.className = 'status-badge ' + (device.online ? 'status-badge--online' : 'status-badge--unknown');
      text.textContent = device.online ? 'Online' : 'Off · last on ' + formatRelative(device.lastSeen);
    }

    var offline = $('offline-banner');
    // James is unplugged most of the time: being off is not a fault. It only
    // matters when something is waiting for it.
    if (device && !device.online && state.overview.pending) {
      offline.textContent = 'James is off (last on ' + formatDate(device.lastSeen) + '). Your changes are saved and go in when it is next switched on.';
      offline.hidden = false;
    } else if (device && device.serverReachable === false) {
      offline.textContent = 'The device checks in, but its drink server (index.js) is not responding - drinks cannot be poured right now.';
      offline.hidden = false;
    } else {
      offline.hidden = true;
    }

    var pending = $('pending-banner');
    var current = state.overview && state.overview.config;
    if (device && current && device.appliedConfig.status === 'rejected' && device.appliedConfig.etag === current.etag) {
      pending.className = 'banner banner--error';
      pending.textContent = 'The device rejected the current config: ' + (device.appliedConfig.error || 'unknown error') + '. It keeps running its previous config.';
      pending.hidden = false;
    } else if (state.overview && state.overview.pending && current && device && device.online) {
      pending.className = 'banner banner--info';
      pending.textContent = 'Changes saved - waiting for the device to apply them (it polls about once a minute)…';
      pending.hidden = false;
    } else {
      pending.hidden = true;
    }
  }

  function renderTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
      var active = tab.dataset.tab === state.tab;
      tab.className = 'tab' + (active ? ' tab--active' : '');
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab-panel'), function (panel) {
      panel.hidden = panel.dataset.panel !== state.tab;
    });
  }

  function renderTrends() {
    if (state.tab === 'trends') window.JamesTrends.render($('trends'), state.trends);
  }

  function renderDevice() {
    var device = state.overview && state.overview.device;
    var stats = state.stats;
    var counters = (device && device.counters) || {};
    $('d-lastseen').textContent = device ? formatRelative(device.lastSeen) : '–';
    $('d-uptime').textContent = device ? formatDuration(device.uptimeS) : '–';
    $('d-drinks').textContent = counters.drinksServed != null ? counters.drinksServed : '–';
    $('d-alcohol').textContent = counters.alcoholServedMl != null ? formatMl(counters.alcoholServedMl) : '–';

    var info = $('d-info');
    info.innerHTML = '';
    if (!device) {
      info.innerHTML = '<dt>Status</dt><dd class="empty-state">The device has never reported. Check JAMES_CLOUD_URL / JAMES_CLOUD_DEVICE_TOKEN in server/.env and that cloud-sync.js runs.</dd>';
    } else {
      var applied = device.appliedConfig || {};
      var rows = [
        ['Last check-in', formatDate(device.lastSeen) + ' (' + formatRelative(device.lastSeen) + ')'],
        ['Drink server', device.serverReachable === false ? 'not responding' : device.serverReachable ? 'running' : 'unknown'],
        ['Deployed version', device.deviceVersion || 'unknown'],
        ['Config on device', applied.status ? applied.status + (applied.at ? ' ' + formatRelative(applied.at) : '') : 'none'],
        ['Config changed', state.overview.config ? formatRelative(state.overview.config.createdAt) : 'never published'],
      ];
      if (applied.status === 'rejected' && applied.error) rows.push(['Rejection reason', applied.error]);
      var sys = device.system || {};
      if (sys.model) rows.push(['Hardware', sys.model]);
      if (sys.hostname) rows.push(['Host', sys.hostname + (sys.ip ? ' (' + sys.ip + ')' : '')]);
      if (sys.nodeVersion) rows.push(['Node', sys.nodeVersion]);
      if (sys.loadAvg) rows.push(['Load', sys.loadAvg.map(function (n) { return n.toFixed(2); }).join(' ')]);
      if (sys.freeMemMb != null) rows.push(['Free memory', sys.freeMemMb + ' MB']);
      if (sys.diskFreeMb != null) rows.push(['Free disk', sys.diskFreeMb + ' MB']);
      rows.forEach(function (row) {
        info.appendChild(el('dt', {text: row[0]}));
        info.appendChild(el('dd', {text: row[1]}));
      });
    }

    var list = $('d-bottles');
    list.innerHTML = '';
    var bottles = (device && device.bottles) || [];
    if (!bottles.length) list.innerHTML = '<li class="empty-state">No bottles reported.</li>';
    bottles.forEach(function (b) {
      var ratio = b.originalCapacityMl > 0 ? b.capacityMl / b.originalCapacityMl : 0;
      var percent = Math.max(0, Math.min(1, ratio)) * 100;
      list.appendChild(
        el('li', {class: 'bottle-row'}, [
          el('span', {class: 'bottle-row__name', text: (b.slot + 1) + '. ' + b.name}),
          el('span', {class: 'bottle-row__track'}, [el('span', {class: 'bottle-row__fill' + (ratio <= LOW_FILL ? ' bottle-row__fill--low' : ''), style: 'width:' + percent.toFixed(0) + '%'})]),
          el('span', {class: 'bottle-row__value', text: formatMl(b.capacityMl)}),
        ])
      );
    });

    $('stats-window').textContent = stats ? '(last 12 months)' : '';
    var top = $('d-top');
    top.innerHTML = '';
    if (!stats || !stats.perRecipe.length) top.innerHTML = '<li class="empty-state">No pours in this period.</li>';
    (stats ? stats.perRecipe : []).forEach(function (r) {
      top.appendChild(el('li', {text: r.name + ' - ' + r.count + ' (' + formatMl(r.alcoholMl) + ' alcohol)'}));
    });

    var errors = $('d-errors');
    errors.innerHTML = '';
    var errs = (device && device.errors) || [];
    if (!errs.length) errors.innerHTML = '<li class="empty-state">No errors reported.</li>';
    errs.slice().reverse().forEach(function (e) {
      errors.appendChild(el('li', {text: formatRelative(e.at) + (e.source ? ' [' + e.source + '] ' : ' ') + e.message}));
    });

    var pours = $('d-pours');
    pours.innerHTML = '';
    var list2 = stats ? stats.pours.slice(0, 20) : [];
    if (!list2.length) pours.innerHTML = '<tr><td colspan="3" class="empty-state">No pours recorded.</td></tr>';
    list2.forEach(function (p) {
      pours.appendChild(el('tr', {}, [
        el('td', {text: p.friendlyName || p.recipeId || '?'}),
        el('td', {text: formatMl(p.alcoholMl)}),
        el('td', {text: formatRelative(p.pouredAt)}),
      ]));
    });
  }

  // --- Profiles tab (cloud/src/profiles.js) ---

  function loadProfiles() {
    var glasses = Number($('profile-glasses').value) || 30;
    return api('GET', '/api/admin/profiles?glasses=' + glasses)
      .then(function (result) {
        state.profiles = result;
        renderProfiles();
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') showNotice('Could not load the profiles: ' + e.message, true);
      });
  }

  function thumbnail(id) {
    return el('img', {class: 'drink-thumb', src: 'drinks/' + id + '.webp', alt: ''});
  }

  function shoppingText(profile) {
    var list = profile.shopping;
    var lines = [profile.name + ' - ' + list.glasses + ' drinks', '', 'For James (' + profile.bottles.filter(function (b) { return b.name !== 'empty'; }).length + ' bottles):'];
    list.bottles.forEach(function (b) {
      lines.push('- ' + b.name + (b.slots > 1 ? ' (' + b.slots + ' slots)' : '') + ': ' + b.buy + ' × ' + b.packageMl + ' ml (needs ' + b.needMl + ' ml' + (b.haveMl ? ', rack has ' + b.haveMl + ' ml' : '') + ')');
    });
    if (list.mixers.length) lines.push('', 'Poured by hand:');
    list.mixers.forEach(function (m) {
      lines.push('- ' + m.name + ': ' + m.buy + ' × ' + m.packageMl + ' ml');
    });
    if (list.garnishes.length) lines.push('', 'Fruit and garnish:');
    list.garnishes.forEach(function (g) {
      lines.push('- ' + g.name + ': ' + g.buy + ' ' + g.unit);
    });
    lines.push('', 'Ice and other:', '- ice cubes: ' + list.iceKg + ' kg', '- straws: ' + list.glasses);
    return lines.join('\n');
  }

  // Puts the profile's bottles and drinks in the draft; Publish sends it.
  function useProfile(profile) {
    var draft = state.draft;
    draft.availableBottles = profile.availableBottles.slice();
    draft.bottles = clone(profile.bottles);
    Object.keys(profile.recipes).forEach(function (id) {
      if (!draft.recipes[id]) draft.recipes[id] = clone(profile.recipes[id]);
    });
    onDraftChange();
    showNotice('');
  }

  function inventStatus(message, isError) {
    var node = $('invent-status');
    node.textContent = message || '';
    node.className = 'notice' + (isError ? ' notice--error' : '');
    node.hidden = !message;
  }

  function invent(event) {
    event.preventDefault();
    var wish = $('invent-wish').value.trim();
    if (!wish) return;
    $('invent-button').disabled = true;
    inventStatus('James is planning the evening…');
    api('POST', '/api/admin/profiles/generate', {wish: wish, glasses: Number($('profile-glasses').value) || 30})
      .then(function (result) {
        state.invented = result;
        state.profileId = result.profile.id;
        inventStatus('');
        renderProfiles();
        $('profile-detail').scrollIntoView({behavior: 'smooth'});
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') inventStatus(e.message, true);
      })
      .then(function () { $('invent-button').disabled = false; });
  }

  function abandonInvented() {
    state.invented = null;
    state.profileId = null;
    renderProfiles();
  }

  function addInvented() {
    api('POST', '/api/admin/profiles', {profile: state.invented.draft})
      .then(function (result) {
        state.invented = null;
        state.profileId = result.id;
        return loadProfiles();
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') inventStatus(e.message, true);
      });
  }

  // --- A list of one's own (cloud/src/own-list.js says what James can make) ---

  function ownRow() {
    var name = el('input', {type: 'text', maxlength: 60, placeholder: 'ingredient', list: 'own-names', 'aria-label': 'Ingredient', required: true});
    var ml = el('input', {type: 'number', min: 1, max: 500, step: 1, placeholder: 'ml', 'aria-label': 'Amount in ml', required: true});
    var manual = el('input', {type: 'checkbox'});
    var row = el('div', {class: 'inline-form own-row'}, [name, ml, el('label', {}, [manual, ' by hand'])]);
    var remove = button('✕', function () { row.remove(); });
    remove.setAttribute('aria-label', 'Remove ingredient');
    row.appendChild(remove);
    $('own-rows').appendChild(row);
  }

  function resetOwnForm() {
    $('own-drink-name').value = '';
    $('own-rows').innerHTML = '';
    ownRow();
    ownRow();
  }

  function openOwn() {
    if (!state.profiles) return;
    state.own = {drinks: [], extra: []};
    $('own-name').value = '';
    var drinks = state.profiles.drinks;
    var pick = $('own-pick');
    pick.innerHTML = '';
    var names = {};
    Object.keys(drinks).sort(function (a, b) { return drinks[a].friendlyname.localeCompare(drinks[b].friendlyname); }).forEach(function (id) {
      var d = drinks[id];
      d.ingredients.forEach(function (i) { names[i.name] = true; });
      pick.appendChild(el('option', {value: id, text: d.friendlyname + ' (' + d.ingredients.map(function (i) { return i.name; }).join(', ') + ')'}));
    });
    $('own-names').innerHTML = '';
    Object.keys(names).sort().forEach(function (n) { $('own-names').appendChild(el('option', {value: n})); });
    resetOwnForm();
    $('own-panel').hidden = false;
    renderOwn();
    $('own-panel').scrollIntoView({behavior: 'smooth'});
  }

  function closeOwn() {
    state.own = null;
    $('own-panel').hidden = true;
  }

  function ownProblem(message, suggestions) {
    var box = $('own-problem');
    box.innerHTML = '';
    box.hidden = !message;
    if (!message) return;
    box.appendChild(el('p', {text: message}));
    if (suggestions && suggestions.length) {
      box.appendChild(el('p', {text: 'To make it work with James:'}));
      suggestions.forEach(function (s) {
        box.appendChild(button(s.label, function () { addOwn(s.drink, s.remove); }));
      });
    }
  }

  function renderOwn() {
    var list = $('own-drinks');
    list.innerHTML = '';
    var bottles = {};
    state.own.drinks.forEach(function (d, i) {
      d.ingredients.forEach(function (x) { if (!x.manual) bottles[x.name] = true; });
      var remove = button('✕', function () {
        state.own.drinks.splice(i, 1);
        ownProblem('');
        renderOwn();
      });
      remove.setAttribute('aria-label', 'Remove ' + d.friendlyname);
      list.appendChild(el('li', {}, [
        d.friendlyname + ': ' + d.ingredients.map(function (x) { return x.name + ' ' + x.serving + ' ml' + (x.manual ? ' (by hand)' : ''); }).join(', ') + ' ',
        remove,
      ]));
    });
    var names = Object.keys(bottles);
    // Second bottles go only in slots the drinks leave free.
    var own = state.own;
    own.extra = own.extra.filter(function (n) { return bottles[n]; }).slice(0, Math.max(0, state.schema.maxSlots - names.length));
    var rack = names.concat(own.extra);
    $('own-bottles').textContent = 'Bottles for James: ' + rack.length + ' of ' + state.schema.maxSlots + ' slots' + (rack.length ? ' (' + rack.join(', ') + ')' : '');
    var more = $('own-extra');
    more.innerHTML = '';
    more.hidden = !names.length;
    names.forEach(function (n) {
      var add = button('+ another ' + n, function () { own.extra.push(n); renderOwn(); });
      add.disabled = rack.length >= state.schema.maxSlots;
      more.appendChild(add);
      if (own.extra.indexOf(n) !== -1) {
        more.appendChild(button('− ' + n, function () { own.extra.splice(own.extra.indexOf(n), 1); renderOwn(); }));
      }
    });
    $('own-save').disabled = !state.own.drinks.length;
  }

  // Adds the drink if James can make it; `remove` drops that drink first.
  function addOwn(drink, remove, done) {
    var own = state.own;
    var drinks = own.drinks.filter(function (_, i) { return i !== remove; });
    api('POST', '/api/admin/profiles/check', {drinks: drinks, drink: drink})
      .then(function (result) {
        if (state.own !== own) return;
        if (!result.ok) {
          ownProblem(result.problem, result.suggestions);
          return;
        }
        own.drinks = drinks.concat([result.drink]);
        ownProblem('');
        renderOwn();
        resetOwnForm();
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') ownProblem(e.message);
      });
  }

  function addOwnCustom(event) {
    event.preventDefault();
    var ingredients = Array.prototype.map.call(document.querySelectorAll('#own-rows .own-row'), function (row) {
      var inputs = row.querySelectorAll('input');
      return {name: inputs[0].value.trim(), serving: Number(inputs[1].value), manual: inputs[2].checked};
    });
    addOwn({friendlyname: $('own-drink-name').value.trim(), ingredients: ingredients});
  }

  function saveOwn() {
    var name = $('own-name').value.trim();
    if (!name) {
      ownProblem('Give the list a name first.');
      $('own-name').focus();
      return;
    }
    api('POST', '/api/admin/profiles', {own: {name: name, drinks: state.own.drinks, extra: state.own.extra}})
      .then(function (result) {
        closeOwn();
        state.profileId = result.id;
        return loadProfiles();
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') ownProblem(e.message);
      });
  }

  function restoreProfiles() {
    api('POST', '/api/admin/profiles/restore')
      .then(loadProfiles)
      .catch(function (e) {
        if (e.message !== 'unauthorized') inventStatus(e.message, true);
      });
  }

  function removeProfile(profile) {
    var after = profile.custom ? 'This cannot be undone.' : 'It can be brought back with "Restore deleted lists".';
    if (!confirm('Delete the list "' + profile.name + '"? ' + after)) return;
    api('DELETE', '/api/admin/profiles/' + profile.id)
      .then(function () {
        state.profileId = null;
        return loadProfiles();
      })
      .catch(function (e) {
        if (e.message !== 'unauthorized') inventStatus(e.message, true);
      });
  }

  // One press: the plan's bottles, measures and drinks go to James.
  function setUp(profile) {
    var rack = profile.bottles.map(function (b, i) {
      return (i + 1) + '. ' + (b.name === 'empty' ? 'empty' : b.name) + ' - ' + b.serving + ' ml measure';
    });
    var unsaved = isDirty() ? '\n\nYour other unsaved changes are sent too.' : '';
    if (!confirm('Set James up for "' + profile.name + '"?\n\n' + rack.join('\n') + unsaved)) return;
    useProfile(profile);
    publish();
  }

  function renderProfiles() {
    var list = $('profile-list');
    list.innerHTML = '';
    $('restore-profiles').hidden = !(state.profiles && state.profiles.hidden);
    var profiles = state.profiles ? state.profiles.profiles.slice() : [];
    if (state.invented) profiles.push(state.invented.profile);
    profiles.forEach(function (p) {
      list.appendChild(
        el('button', {type: 'button', class: 'recipe-card profile-card' + (p.id === state.profileId ? ' profile-card--on' : ''), 'aria-pressed': p.id === state.profileId ? 'true' : 'false', onclick: function () {
          state.profileId = p.id;
          renderProfiles();
        }}, [
          el('span', {class: 'recipe-card__name', text: p.name}),
          el('span', {class: 'recipe-card__id', text: p.description}),
          el('span', {class: 'profile-card__drinks'}, Object.keys(p.recipes).map(function (id) { return thumbnail(p.recipes[id].imageUrl); })),
        ])
      );
    });

    var detail = $('profile-detail');
    var profile = profiles.filter(function (p) { return p.id === state.profileId; })[0];
    detail.hidden = !profile;
    detail.innerHTML = '';
    if (!profile) return;
    var text = shoppingText(profile);
    var copy = button('Copy shopping list', function () {
      navigator.clipboard.writeText(text).then(function () { copy.textContent = 'Copied'; });
    });
    [
      el('div', {class: 'panel-heading'}, [
        el('h2', {text: profile.name}),
        el('span', {class: 'panel-actions'}, [
          copy,
          profile.id === 'new' ? button('Add to list', addInvented) : null,
          profile.id === 'new' ? button('Abandon', abandonInvented) : null,
          profile.id !== 'new' ? button('Delete', function () { removeProfile(profile); }, 'btn--danger btn--small') : null,
          button('Set James up like this', function () { setUp(profile); }, ''),
        ]),
      ]),
      el('h3', {text: 'Shopping list'}),
      el('pre', {class: 'shopping', text: text}),
      el('h3', {text: 'Set up the machine'}),
      el('ol', {}, profile.bottles.map(function (b) {
        return el('li', {text: (b.name === 'empty' ? 'leave empty' : b.name) + ' (' + b.serving + ' ml measure)'});
      })),
      profile.changes.length ? el('ul', {class: 'notice'}, profile.changes.map(function (c) { return el('li', {text: c}); })) : null,
      el('h3', {text: 'Drinks'}),
      el('div', {class: 'recipe-grid'}, Object.keys(profile.recipes).map(function (id) {
        var r = profile.recipes[id];
        return el('div', {class: 'recipe-card'}, [
          thumbnail(r.imageUrl),
          el('div', {class: 'recipe-card__name', text: r.friendlyname}),
          el('ul', {class: 'recipe-card__ingredients'}, r.ingredients.map(function (i) {
            return el('li', {text: i.name + ' ' + i.serving + ' ml' + (i.manual ? ' (by hand)' : '')});
          })),
          el('div', {class: 'recipe-card__id', text: r.garnish}),
        ]);
      })),
    ].forEach(function (node) { if (node) detail.appendChild(node); });
  }

  // --- Bottles tab ---

  // Always asked before a carbonated bottle goes in a slot; it is still allowed.
  function confirmBottle(name) {
    if (!new RegExp(state.schema.fizzy, 'i').test(name)) return true;
    return confirm(name + ' is carbonated. The bottles hang upside down, so it can go flat, spray or leak through the pourer. ' +
      'Better to pour it by hand.\n\nPut it in the rack anyway?');
  }

  function renderBottles() {
    var draft = state.draft;
    var list = $('slot-list');
    list.innerHTML = '';
    var device = state.overview && state.overview.device;
    var maxSlots = state.schema ? state.schema.maxSlots : 6;
    $('add-slot').disabled = draft.bottles.length >= maxSlots;

    if (!draft.bottles.length) list.innerHTML = '<p class="empty-state">No slots. Add one per servo (the device has ' + maxSlots + ').</p>';

    var small = draft.bottles.filter(function (b) { return Number(b.serving) === 25; }).length;
    if (draft.bottles.length === maxSlots && small !== 4) {
      list.appendChild(el('p', {class: 'notice notice--error', text: 'James has four 25 ml and two 50 ml measures; this has ' + small + ' and ' + (maxSlots - small) + '.'}));
    }

    draft.bottles.forEach(function (bottle, slot) {
      var live = device && device.bottles ? device.bottles[slot] : null;
      var nameSelect = el('select', {onchange: function (e) {
        if (!confirmBottle(e.target.value)) {
          e.target.value = bottle.name;
          return;
        }
        bottle.name = e.target.value;
        onDraftChange();
      }});
      var names = draft.availableBottles.slice();
      if (names.indexOf(bottle.name) === -1) names.unshift(bottle.name);
      names.forEach(function (n) { nameSelect.appendChild(el('option', {value: n, text: n})); });
      nameSelect.value = bottle.name;

      var servingSelect = el('select', {onchange: function (e) { bottle.serving = Number(e.target.value); onDraftChange(); }});
      (state.schema ? state.schema.servings : [25, 50]).forEach(function (s) { servingSelect.appendChild(el('option', {value: s, text: s + ' ml'})); });
      servingSelect.value = String(bottle.serving);

      var capacity = el('input', {
        type: 'number', min: 0, max: state.schema ? state.schema.maxCapacityMl : 5000, step: 1, value: bottle.capacity,
        onchange: function (e) {
          bottle.capacity = Number(e.target.value);
          if (bottle.level > bottle.capacity) bottle.level = bottle.capacity;
          onDraftChange();
        },
      });

      // Level: how much is in the bottle now. Shows what the device last
      // reported; typing a different number is a correction the device applies
      // once, at its next check-in (the stamp makes it count only once).
      var liveSame = live && live.name === bottle.name && live.originalCapacityMl > 0;
      var applied = device && device.appliedConfig && device.appliedConfig.at ? Date.parse(device.appliedConfig.at) : 0;
      var levelPending = bottle.levelSetAt && Date.parse(bottle.levelSetAt) > applied;
      var shownLevel = levelPending ? bottle.level : liveSame ? live.capacityMl : bottle.capacity;
      var level = el('input', {
        type: 'number', min: 0, max: bottle.capacity, step: 1, value: shownLevel,
        onchange: function (e) {
          var n = Math.max(0, Math.min(bottle.capacity, Math.round(Number(e.target.value))));
          if (liveSame && n === live.capacityMl) {
            delete bottle.level;
            delete bottle.levelSetAt;
          } else {
            bottle.level = n;
            bottle.levelSetAt = new Date().toISOString();
          }
          onDraftChange();
        },
      });

      var meta = [];
      if (live && !liveSame) {
        meta.push(el('span', {text: 'On device now: ' + live.name}));
      }
      if (levelPending) meta.push(el('span', {class: 'slot__tag', text: 'level applies at next check-in'}));

      list.appendChild(
        el('div', {class: 'slot'}, [
          el('div', {class: 'slot__title'}, [el('span', {text: 'Slot ' + (slot + 1)})]),
          el('div', {class: 'slot__grid'}, [
            el('label', {class: 'field field--wide'}, ['Bottle', nameSelect]),
            el('label', {class: 'field'}, ['Capacity (ml)', capacity]),
            el('label', {class: 'field'}, ['Current level (ml)', level]),
            el('label', {class: 'field'}, ['Pour size', servingSelect]),
          ]),
          meta.length ? el('div', {class: 'slot__meta'}, meta) : null,
        ])
      );
    });

    var chips = $('available-chips');
    chips.innerHTML = '';
    draft.availableBottles.forEach(function (name) {
      var loaded = draft.bottles.some(function (b) { return b.name === name; });
      chips.appendChild(
        el('span', {class: 'chip' + (loaded ? ' chip--loaded' : ''), title: loaded ? 'Loaded in a slot' : ''}, [
          name,
          loaded ? null : el('button', {type: 'button', 'aria-label': 'Remove ' + name, text: '✕', onclick: function () {
            draft.availableBottles = draft.availableBottles.filter(function (n) { return n !== name; });
            onDraftChange();
          }}),
        ])
      );
    });
  }

  // --- Recipes tab ---

  // The rack as the machine has it: what it last reported, or the draft's
  // before it has ever been heard from.
  function rackNow() {
    var live = state.overview && state.overview.device && state.overview.device.bottles;
    if (live && live.length) {
      return live.map(function (b) { return {name: b.name, serving: Number(b.servingMl), left: Number(b.capacityMl)}; });
    }
    return state.draft.bottles.map(function (b) {
      return {name: b.name, serving: Number(b.serving), left: Number(b.level !== undefined ? b.level : b.capacity)};
    });
  }

  function sameName(a, b) {
    return String(a).replace(/\s+/g, '').toUpperCase() === String(b).replace(/\s+/g, '').toUpperCase();
  }

  // Why the machine can't pour this right now: [] when it can. The same rules
  // as the kiosk's menu (server/index.js, ui/src/drinkColor.ts).
  function lacking(recipe, rack) {
    var fizzy = new RegExp(state.schema.fizzy, 'i');
    var lacks = [];
    recipe.ingredients.forEach(function (i) {
      var mine = rack.filter(function (b) { return sameName(b.name, i.name); });
      // Fizzy comes from James only if its bottle is in the rack.
      if (fizzy.test(i.name) ? !mine.length : i.manual) return;
      var left = mine.reduce(function (sum, m) { return sum + m.left; }, 0);
      if (!mine.length) lacks.push(i.name);
      else if (left < i.serving) lacks.push(i.name + ' (not enough left)');
      else if (i.serving % 25 === 0 && !mine.some(function (m) { return i.serving % m.serving === 0; })) lacks.push(i.name + ' (needs a 25 ml measure)');
    });
    // Nothing for James to pour is not a drink of his.
    if (recipe.ingredients.every(function (i) { return i.manual; })) lacks.push('anything to pour');
    return lacks;
  }

  function renderRecipes() {
    var list = $('recipe-grid');
    list.innerHTML = '';
    var rack = rackNow();
    var all = Object.keys(state.draft.recipes).map(function (id) {
      var recipe = state.draft.recipes[id];
      return {id: id, recipe: recipe, lacks: lacking(recipe, rack)};
    });
    all.sort(function (a, b) {
      return (a.lacks.length > 0) - (b.lacks.length > 0) || a.recipe.friendlyname.localeCompare(b.recipe.friendlyname);
    });
    var can = all.filter(function (r) { return !r.lacks.length; }).length;
    $('recipe-count').textContent = 'James can pour ' + can + ' of ' + all.length + ' drinks now. The kiosk shows only those.';
    var words = $('recipe-search').value.trim().toLowerCase();
    var only = $('recipe-only').checked;
    var shown = all.filter(function (r) {
      if (only && r.lacks.length) return false;
      var text = r.recipe.friendlyname + ' ' + r.recipe.ingredients.map(function (i) { return i.name; }).join(' ');
      return text.toLowerCase().indexOf(words) !== -1;
    });
    if (!shown.length) list.appendChild(el('li', {class: 'empty-state', text: all.length ? 'No such drink.' : 'No recipes yet.'}));

    shown.forEach(function (r) {
      var recipe = r.recipe;
      list.appendChild(
        el('li', {class: 'recipe-row' + (r.lacks.length ? '' : ' recipe-row--can')}, [
          el('div', {class: 'recipe-row__text'}, [
            el('div', {class: 'recipe-card__name'}, [recipe.friendlyname, r.lacks.length ? null : el('span', {class: 'recipe-row__badge', text: 'Can pour now'})]),
            el('div', {class: 'recipe-row__ingredients', text: recipe.ingredients.map(function (i) {
              return i.name + ' ' + i.serving + ' ml' + (i.manual ? ' (by hand)' : '') + (i.wait ? ' · wait ' + i.wait : '');
            }).join(', ')}),
            r.lacks.length ? el('div', {class: 'recipe-card__id', text: 'Missing: ' + r.lacks.join(', ')}) : null,
          ]),
          el('div', {class: 'recipe-card__actions'}, [
            button('Edit', function () { openRecipeDialog(r.id); }),
            button('Delete', function () {
              if (!confirm('Delete "' + recipe.friendlyname + '" from the draft?')) return;
              delete state.draft.recipes[r.id];
              onDraftChange();
            }, 'btn--danger btn--small'),
          ]),
        ])
      );
    });
  }

  function bottleKey(name) {
    return String(name).replace(' ', '').toUpperCase();
  }

  var editingRecipeId = null;

  function slug(name) {
    return String(name).toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '').slice(0, 40) || 'drink';
  }

  function addIngredientRow(ingredient) {
    var row = el('div', {class: 'ingredient-row'});
    var select = el('select', {required: true});
    state.draft.availableBottles.forEach(function (name) { select.appendChild(el('option', {value: name, text: name})); });
    select.appendChild(el('option', {value: '__manual__', text: 'Added by hand…'}));
    var amount = el('input', {type: 'number', min: 1, max: 500, step: 1, required: true, placeholder: 'ml', value: ingredient ? ingredient.serving : ''});
    var wait = el('input', {type: 'number', min: 0, max: 10, step: 1, placeholder: 'wait', title: 'Delay this pour by N cycles', value: ingredient && ingredient.wait ? ingredient.wait : ''});
    var remove = button('✕', function () { row.remove(); });
    remove.setAttribute('aria-label', 'Remove ingredient');
    var manualRow = el('div', {class: 'ingredient-row__manual'}, ['Name shown to the user:', el('input', {type: 'text', maxlength: 60, placeholder: 'e.g. sprite'})]);
    manualRow.hidden = true;
    select.addEventListener('change', function () { manualRow.hidden = select.value !== '__manual__'; });

    if (ingredient) {
      if (ingredient.manual) {
        select.value = '__manual__';
        manualRow.hidden = false;
        manualRow.querySelector('input').value = ingredient.name;
      } else {
        var match = state.draft.availableBottles.filter(function (n) { return bottleKey(n) === bottleKey(ingredient.name); })[0];
        select.value = match || '__manual__';
        if (!match) { manualRow.hidden = false; manualRow.querySelector('input').value = ingredient.name; }
      }
    }
    row.appendChild(select);
    row.appendChild(amount);
    row.appendChild(wait);
    row.appendChild(remove);
    row.appendChild(manualRow);
    $('ingredient-rows').appendChild(row);
  }

  function openRecipeDialog(id) {
    editingRecipeId = id;
    var recipe = id ? state.draft.recipes[id] : null;
    $('recipe-dialog-title').textContent = recipe ? 'Edit drink' : 'Add drink';
    $('recipe-name').value = recipe ? recipe.friendlyname : '';
    $('recipe-id').value = id || '';
    $('recipe-id').readOnly = Boolean(id);
    $('recipe-image').value = recipe && recipe.imageUrl ? recipe.imageUrl : '';
    $('ingredient-rows').innerHTML = '';
    (recipe ? recipe.ingredients : [null]).forEach(addIngredientRow);
    $('recipe-error').hidden = true;
    $('recipe-dialog').showModal();
  }

  function submitRecipeDialog(event) {
    event.preventDefault();
    var err = $('recipe-error');
    var ingredients = [];
    var problem = '';
    Array.prototype.forEach.call(document.querySelectorAll('#ingredient-rows .ingredient-row'), function (row) {
      var select = row.querySelector('select');
      var inputs = row.querySelectorAll('input[type=number]');
      var serving = Number(inputs[0].value);
      var wait = Number(inputs[1].value);
      var manual = select.value === '__manual__';
      var name = manual ? row.querySelector('.ingredient-row__manual input').value.trim() : select.value;
      if (!name) problem = 'Manual ingredients need a name';
      if (!serving) problem = name + ': amount required';
      var bottle = state.draft.bottles.filter(function (b) { return bottleKey(b.name) === bottleKey(name); })[0];
      if (!manual && serving % 25 !== 0) problem = name + ': amount must be a multiple of 25 ml';
      var ing = {name: name, serving: serving};
      if (manual) ing.manual = true;
      if (wait > 0) ing.wait = wait;
      ingredients.push(ing);
    });
    if (!ingredients.length) problem = 'Add at least one ingredient';
    var id = editingRecipeId || $('recipe-id').value.trim() || slug($('recipe-name').value);
    if (!editingRecipeId && state.draft.recipes[id]) problem = 'Id "' + id + '" is already used';
    if (problem) {
      err.textContent = problem;
      err.hidden = false;
      return;
    }
    var recipe = {friendlyname: $('recipe-name').value.trim(), ingredients: ingredients};
    var image = $('recipe-image').value.trim();
    if (image) recipe.imageUrl = image;
    else if (editingRecipeId && state.draft.recipes[id].imageUrl) recipe.imageUrl = state.draft.recipes[id].imageUrl;
    if (editingRecipeId && state.draft.recipes[id].garnish) recipe.garnish = state.draft.recipes[id].garnish;
    state.draft.recipes[id] = recipe;
    $('recipe-dialog').close();
    onDraftChange();
  }

  // --- Settings tab (rendered from the schema) ---

  function renderSettings() {
    var root = $('settings-sections');
    root.innerHTML = '';
    if (!state.schema) return;
    var settings = state.draft.settings || (state.draft.settings = {});
    var known = {};

    state.schema.settings.forEach(function (section) {
      known[section.key] = true;
      var values = settings[section.key] || (settings[section.key] = {});
      var fields = section.fields.map(function (field) {
        var value = values[field.key] === undefined ? field.default : values[field.key];
        var control;
        var set = function (v) { values[field.key] = v; onDraftChange(); };
        if (field.type === 'boolean') {
          control = el('input', {type: 'checkbox', onchange: function (e) { set(e.target.checked); }});
          control.checked = Boolean(value);
        } else if (field.type === 'number') {
          control = el('input', {type: 'number', min: field.min, max: field.max, step: field.step || 1, value: value, onchange: function (e) { set(Number(e.target.value)); }});
        } else if (field.type === 'enum') {
          control = el('select', {onchange: function (e) { set(e.target.value); }});
          field.options.forEach(function (o) { control.appendChild(el('option', {value: o, text: o})); });
          control.value = value;
        } else {
          control = el('input', {type: 'text', maxlength: field.maxLength || 200, pattern: field.pattern, value: value, onchange: function (e) { set(e.target.value); }});
        }
        return el('label', {class: 'field field--row'}, [
          el('span', {}, [field.label, field.description ? el('div', {class: 'field__hint', text: field.description}) : null]),
          control,
        ]);
      });
      var extra = Object.keys(values).filter(function (k) {
        return !section.fields.some(function (f) { return f.key === k; });
      });
      root.appendChild(
        el('div', {class: 'panel'}, [
          el('h2', {text: section.title}),
          section.description ? el('p', {class: 'notice', text: section.description}) : null,
        ].concat(fields, extra.length ? [el('p', {class: 'notice', text: 'Also set (not in the schema, kept as-is): ' + extra.map(function (k) { return k + ' = ' + JSON.stringify(values[k]); }).join(', ')})] : []))
      );
    });

    var unknownSections = Object.keys(settings).filter(function (k) { return !known[k]; });
    if (unknownSections.length) {
      root.appendChild(el('div', {class: 'panel'}, [
        el('h2', {text: 'Other settings'}),
        el('p', {class: 'notice', text: 'Sections not in the schema are kept as-is. Add them to cloud/shared/settings-schema.js to edit them here.'}),
        el('pre', {class: 'json', text: JSON.stringify(unknownSections.reduce(function (o, k) { o[k] = settings[k]; return o; }, {}), null, 2)}),
      ]));
    }
  }

  // --- Publish bar ---

  function renderPublishBar() {
    var dirty = isDirty();
    var bar = $('publish-bar');
    bar.hidden = !dirty;
    $('publish-status').textContent = state.publishing
      ? 'Publishing…'
      : 'Unsaved changes';
    $('publish').disabled = state.publishing;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
      var badge = tab.querySelector('.tab__badge');
      var show = dirty && sectionDirty(tab.dataset.tab);
      if (show && !badge) tab.appendChild(el('span', {class: 'tab__badge', title: 'unsaved changes'}));
      if (!show && badge) badge.remove();
    });
  }

  function sectionDirty(tab) {
    var cur = state.current ? state.current.config : {};
    if (tab === 'bottles') return canonical(state.draft.bottles) !== canonical(cur.bottles) || canonical(state.draft.availableBottles) !== canonical(cur.availableBottles);
    if (tab === 'recipes') return canonical(state.draft.recipes) !== canonical(cur.recipes);
    if (tab === 'settings') return canonical(state.draft.settings) !== canonical(cur.settings);
    return false;
  }

  function onDraftChange() {
    renderBottles();
    renderRecipes();
    renderSettings();
    renderPublishBar();
    $('publish-errors').hidden = true;
  }

  function publish() {
    state.publishing = true;
    renderPublishBar();
    var errorsNode = $('publish-errors');
    errorsNode.hidden = true;
    api('PUT', '/api/admin/config', {
      config: state.draft,
      note: $('publish-note').value.trim() || null,
      baseVersion: state.current ? state.current.version : 0,
    })
      .then(function (result) {
        state.current = {version: result.version, etag: result.etag, createdAt: result.createdAt, config: result.config};
        state.draft = clone(result.config);
        $('publish-note').value = '';
        showNotice(
          result.unchanged && !result.bottlesChanged
            ? 'Nothing changed.'
            : 'Saved. The device applies it on its next check-in.'
        );
        return api('GET', '/api/admin/overview');
      })
      .then(function (overview) {
        state.overview = overview;
        renderAll();
        schedulePoll();
      })
      .catch(function (e) {
        if (e.message === 'unauthorized') return;
        errorsNode.innerHTML = '';
        if (e.status === 409) {
          errorsNode.appendChild(el('li', {text: 'Someone changed the config meanwhile. Reload the page (your draft will be lost) and redo your edits.'}));
        } else if (e.data && e.data.errors) {
          e.data.errors.forEach(function (line) { errorsNode.appendChild(el('li', {text: line})); });
        } else {
          errorsNode.appendChild(el('li', {text: e.message}));
        }
        errorsNode.hidden = false;
      })
      .then(function () {
        state.publishing = false;
        renderPublishBar();
      });
  }

  // ---------- events ----------

  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
    tab.addEventListener('click', function () {
      state.tab = tab.dataset.tab;
      renderTabs();
      renderTrends();
    });
  });

  $('auth-form').addEventListener('submit', function (e) {
    e.preventDefault();
    storeToken($('auth-token').value.trim());
    $('auth-token').value = '';
    boot();
  });
  $('auth-toggle').addEventListener('click', function () {
    if (state.token) {
      storeToken('');
      showSignedOut('');
    } else {
      $('auth-token').focus();
    }
  });


  $('profile-glasses').addEventListener('change', loadProfiles);
  $('recipe-search').addEventListener('input', renderRecipes);
  $('recipe-only').addEventListener('change', renderRecipes);
  $('invent-form').addEventListener('submit', invent);
  $('own-open').addEventListener('click', openOwn);
  $('own-cancel').addEventListener('click', closeOwn);
  $('own-row').addEventListener('click', ownRow);
  $('own-save').addEventListener('click', saveOwn);
  $('own-custom').addEventListener('submit', addOwnCustom);
  $('own-ready').addEventListener('submit', function (e) {
    e.preventDefault();
    var id = $('own-pick').value;
    var d = state.profiles.drinks[id];
    addOwn({friendlyname: d.friendlyname, garnish: d.garnish, picture: id, ingredients: d.ingredients});
  });
  $('restore-profiles').addEventListener('click', restoreProfiles);
  $('add-slot').addEventListener('click', function () {
    var name = state.draft.availableBottles.indexOf('empty') !== -1 ? 'empty' : state.draft.availableBottles[0];
    state.draft.bottles.push({name: name, serving: 50, capacity: 1000});
    onDraftChange();
  });
  $('available-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('available-name').value.trim();
    if (!name) return;
    var exists = state.draft.availableBottles.some(function (n) { return bottleKey(n) === bottleKey(name); });
    if (!exists) state.draft.availableBottles.push(name);
    $('available-name').value = '';
    onDraftChange();
  });

  $('add-recipe').addEventListener('click', function () { openRecipeDialog(null); });
  $('add-ingredient').addEventListener('click', function () { addIngredientRow(null); });
  $('recipe-cancel').addEventListener('click', function () { $('recipe-dialog').close(); });
  $('recipe-form').addEventListener('submit', submitRecipeDialog);
  $('recipe-name').addEventListener('input', function () {
    if (!editingRecipeId) $('recipe-id').value = slug($('recipe-name').value);
  });
  IMAGE_NAMES.forEach(function (name) { $('image-names').appendChild(el('option', {value: name})); });

  $('publish').addEventListener('click', publish);
  $('discard').addEventListener('click', function () {
    if (!confirm('Discard unsaved changes?')) return;
    state.draft = state.current ? clone(state.current.config) : emptyConfig();
    onDraftChange();
  });

  window.addEventListener('beforeunload', function (e) {
    if (state.token && state.draft && isDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  boot();
})();
