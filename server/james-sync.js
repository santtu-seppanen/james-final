var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// clock.js
var require_clock = __commonJS({
  "clock.js"(exports2, module2) {
    var fs2 = require("fs");
    var os2 = require("os");
    var boot;
    function bootId() {
      if (boot === void 0) {
        try {
          boot = fs2.readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
        } catch (e) {
          boot = null;
        }
      }
      return boot;
    }
    function isSet() {
      return bootId() === null || fs2.existsSync("/run/systemd/timesync/synchronized");
    }
    function stamp() {
      return isSet() ? {} : { boot: bootId(), up: Math.round(os2.uptime()) };
    }
    function timeOf(event, clock2) {
      const c = clock2 || { bootId, isSet, uptime: os2.uptime, now: Date.now };
      if (!event.boot || event.boot !== c.bootId()) return event.ts;
      if (!c.isSet()) return null;
      return new Date(c.now() - (c.uptime() - event.up) * 1e3).toISOString();
    }
    module2.exports = { stamp, timeOf };
  }
});

// store.js
var require_store = __commonJS({
  "store.js"(exports2, module2) {
    var fs2 = require("fs");
    function readJson(file, fallback) {
      try {
        return JSON.parse(fs2.readFileSync(file, "utf8"));
      } catch (e) {
        if (e.code !== "ENOENT") console.log("Could not read " + file + ": " + e.message);
        return fallback;
      }
    }
    function writeJson(file, value) {
      const tmp = file + "." + process.pid + ".tmp";
      const fd = fs2.openSync(tmp, "w");
      try {
        fs2.writeSync(fd, JSON.stringify(value));
        fs2.fsyncSync(fd);
      } finally {
        fs2.closeSync(fd);
      }
      fs2.renameSync(tmp, file);
    }
    module2.exports = { readJson, writeJson };
  }
});

// ../cloud/shared/settings-schema.js
var require_settings_schema = __commonJS({
  "../cloud/shared/settings-schema.js"(exports2, module2) {
    var SECTIONS = [
      {
        key: "led",
        title: "LED lights",
        description: "Addressable LED strip (bottle segments, belt, coaster).",
        fields: [
          { key: "enabled", type: "boolean", label: "Enabled", default: true },
          { key: "brightness", type: "number", label: "Brightness (%)", min: 0, max: 100, step: 1, default: 80 },
          {
            key: "idleScene",
            type: "enum",
            label: "Idle scene",
            options: ["off", "breathe", "hue-cycle"],
            default: "breathe"
          },
          { key: "fps", type: "number", label: "Frame rate", min: 5, max: 60, step: 1, default: 30 }
        ]
      },
      {
        key: "audio",
        title: "Sound",
        description: "Sound effects for taps, pours and errors.",
        fields: [
          { key: "enabled", type: "boolean", label: "Enabled", default: true },
          { key: "effects", type: "boolean", label: "Effect sounds (tap, pour, done)", default: true },
          { key: "volume", type: "number", label: "Volume (%)", min: 0, max: 100, step: 1, default: 70 }
        ]
      },
      {
        key: "show",
        title: "Show mode",
        description: "Music + lights choreography while pouring.",
        fields: [
          { key: "enabled", type: "boolean", label: "Enabled", default: false },
          { key: "bpm", type: "number", label: "Default BPM (no beat map)", min: 60, max: 200, step: 1, default: 120 },
          { key: "audioLatencyMs", type: "number", label: "Audio latency (ms)", min: 0, max: 2e3, step: 10, default: 100 },
          // A file name only (the Pi joins it to its music dir): no slashes, no "..".
          {
            key: "track",
            type: "string",
            label: "Track file (empty = random)",
            maxLength: 200,
            pattern: "^(?!\\.)[A-Za-z0-9 _.()-]*$",
            default: ""
          }
        ]
      },
      {
        key: "effects",
        title: "Effects",
        description: "Optional extras.",
        fields: [{ key: "fog", type: "boolean", label: "Fog at serve", default: false }]
      }
    ];
    function defaults() {
      var out = {};
      SECTIONS.forEach(function(section) {
        out[section.key] = {};
        section.fields.forEach(function(field) {
          out[section.key][field.key] = field.default;
        });
      });
      return out;
    }
    module2.exports = { SECTIONS, defaults };
  }
});

// ../cloud/shared/fizzy.js
var require_fizzy = __commonJS({
  "../cloud/shared/fizzy.js"(exports2, module2) {
    var FIZZY = /soda|tonic|sprite|cola|coke|pepsi|fanta|7up|lemonade|ginger ?(ale|beer)|fizz|sparkl|bubbl|limsa|vissy|kupliva|seltzer|mineral water|champagne|shampanja|prosecco|cava|kuohu|energy|lonkero|cider|siideri|beer|olut/i;
    function isFizzy(name) {
      return FIZZY.test(String(name));
    }
    function key(name) {
      return String(name).replace(/\s+/g, "").toUpperCase();
    }
    function inRack(ingredients, bottles) {
      var loaded = {};
      (bottles || []).forEach(function(b) {
        if (b) loaded[key(b.name)] = true;
      });
      return (ingredients || []).map(function(ing) {
        if (!ing || !isFizzy(ing.name)) return ing;
        var out = Object.assign({}, ing);
        if (loaded[key(ing.name)]) delete out.manual;
        else out.manual = true;
        return out;
      });
    }
    module2.exports = { isFizzy, inRack, source: FIZZY.source };
  }
});

// ../cloud/shared/config-validate.js
var require_config_validate = __commonJS({
  "../cloud/shared/config-validate.js"(exports2, module2) {
    var settingsSchema = require_settings_schema();
    var fizzy = require_fizzy();
    var SCHEMA_VERSION = 1;
    var MAX_SLOTS = 6;
    var SERVINGS = [25, 50];
    var MAX_CAPACITY_ML = 5e3;
    var MAX_RECIPES = 200;
    var MAX_INGREDIENTS = 10;
    var MAX_INGREDIENT_ML = 500;
    var MAX_WAIT = 10;
    var MAX_NAME = 60;
    var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
    var IMAGE_RE = /^[A-Za-z0-9_-]{1,100}$/;
    var BOTTLE_NAME_RE = /^[A-Za-z0-9 _&().+'-]{1,40}$/;
    function isPlainObject(value) {
      return value !== null && typeof value === "object" && !Array.isArray(value);
    }
    function bottleKey(name) {
      return String(name).replace(" ", "").toUpperCase();
    }
    function validateBottles(input, availableByKey, errors) {
      if (!Array.isArray(input) || input.length < 1 || input.length > MAX_SLOTS) {
        errors.push("bottles: must be a list of 1-" + MAX_SLOTS + " slots");
        return [];
      }
      return input.map(function(b, slot) {
        var where = "bottles[" + slot + "]";
        if (!isPlainObject(b)) {
          errors.push(where + ": must be an object");
          return null;
        }
        var name = availableByKey[bottleKey(b.name)];
        if (!name) {
          errors.push(where + '.name: "' + b.name + '" is not in availableBottles');
        }
        var serving = Number(b.serving);
        if (SERVINGS.indexOf(serving) === -1) {
          errors.push(where + ".serving: must be " + SERVINGS.join(" or ") + " ml");
        }
        var capacity = Number(b.capacity);
        if (!isFinite(capacity) || capacity < 0 || capacity > MAX_CAPACITY_ML || capacity !== Math.round(capacity)) {
          errors.push(where + ".capacity: must be a whole number 0-" + MAX_CAPACITY_ML + " ml");
        }
        var out = { name: name || String(b.name), serving, capacity };
        if (b.level !== void 0 && b.level !== null && b.level !== "") {
          var level = Number(b.level);
          if (!isFinite(level) || level < 0 || level !== Math.round(level) || level > capacity) {
            errors.push(where + ".level: must be a whole number 0-" + capacity + " ml (the bottle size)");
          } else if (typeof b.levelSetAt !== "string" || isNaN(Date.parse(b.levelSetAt))) {
            errors.push(where + ".levelSetAt: an ISO date is required with level");
          } else {
            out.level = level;
            out.levelSetAt = b.levelSetAt;
          }
        }
        return out;
      });
    }
    function validateAvailable(input, errors) {
      if (!Array.isArray(input) || input.length < 1 || input.length > 100) {
        errors.push("availableBottles: must be a list of 1-100 names");
        return [];
      }
      var seen = {};
      var out = [];
      input.forEach(function(name, i) {
        if (typeof name !== "string" || !BOTTLE_NAME_RE.test(name)) {
          errors.push("availableBottles[" + i + "]: invalid name");
          return;
        }
        var key = bottleKey(name);
        if (seen[key]) {
          errors.push("availableBottles[" + i + ']: duplicate "' + name + '"');
          return;
        }
        seen[key] = true;
        out.push(name);
      });
      return out;
    }
    function validateRecipes(input, availableByKey, bottles, errors) {
      if (!isPlainObject(input)) {
        errors.push("recipes: must be an object keyed by recipe id");
        return {};
      }
      var ids = Object.keys(input);
      if (ids.length > MAX_RECIPES) {
        errors.push("recipes: at most " + MAX_RECIPES + " recipes");
        return {};
      }
      var loadedByKey = {};
      bottles.forEach(function(b) {
        if (b) loadedByKey[bottleKey(b.name)] = true;
      });
      var out = {};
      ids.forEach(function(id) {
        var where = "recipes[" + id + "]";
        var r = input[id];
        if (!ID_RE.test(id) || id === "__proto__") {
          errors.push(where + ": id must match " + ID_RE);
          return;
        }
        if (!isPlainObject(r)) {
          errors.push(where + ": must be an object");
          return;
        }
        if (typeof r.friendlyname !== "string" || !r.friendlyname.trim() || r.friendlyname.length > MAX_NAME) {
          errors.push(where + ".friendlyname: required, at most " + MAX_NAME + " characters");
        }
        if (!Array.isArray(r.ingredients) || r.ingredients.length < 1 || r.ingredients.length > MAX_INGREDIENTS) {
          errors.push(where + ".ingredients: 1-" + MAX_INGREDIENTS + " ingredients required");
          return;
        }
        var seen = {};
        var ingredients = r.ingredients.map(function(ing, i) {
          var iw = where + ".ingredients[" + i + "]";
          if (!isPlainObject(ing) || typeof ing.name !== "string" || !ing.name.trim()) {
            errors.push(iw + ": name required");
            return null;
          }
          var manual = Boolean(ing.manual) || fizzy.isFizzy(ing.name) && !loadedByKey[bottleKey(ing.name)];
          var key = bottleKey(ing.name);
          var name = ing.name.trim();
          if (!manual) {
            if (!availableByKey[key]) {
              errors.push(iw + '.name: "' + ing.name + '" is not in availableBottles (or mark it manual)');
            } else {
              name = availableByKey[key];
            }
          } else if (name.length > MAX_NAME) {
            errors.push(iw + ".name: too long");
          }
          if (seen[key]) {
            errors.push(iw + ': duplicate ingredient "' + ing.name + '"');
          }
          seen[key] = true;
          var serving = Number(ing.serving);
          if (!isFinite(serving) || serving <= 0 || serving > MAX_INGREDIENT_ML || serving !== Math.round(serving)) {
            errors.push(iw + ".serving: must be a whole number 1-" + MAX_INGREDIENT_ML + " ml");
          } else if (!manual && loadedByKey[key] && serving % SERVINGS[0] !== 0) {
            errors.push(iw + ".serving: must be a multiple of " + SERVINGS[0] + " ml");
          }
          var outIng = { name, serving };
          if (manual) outIng.manual = true;
          if (ing.wait !== void 0 && ing.wait !== null && ing.wait !== "" && ing.wait !== 0) {
            var wait = Number(ing.wait);
            if (!isFinite(wait) || wait < 0 || wait > MAX_WAIT || wait !== Math.round(wait)) {
              errors.push(iw + ".wait: must be a whole number 0-" + MAX_WAIT);
            } else {
              outIng.wait = wait;
            }
          }
          return outIng;
        });
        var recipe = { friendlyname: String(r.friendlyname || "").trim(), ingredients };
        if (r.imageUrl !== void 0 && r.imageUrl !== null && r.imageUrl !== "") {
          if (typeof r.imageUrl !== "string" || !IMAGE_RE.test(r.imageUrl)) {
            errors.push(where + ".imageUrl: must be an image name matching " + IMAGE_RE);
          } else {
            recipe.imageUrl = r.imageUrl;
          }
        }
        if (r.garnish !== void 0 && r.garnish !== null && r.garnish !== "") {
          if (typeof r.garnish !== "string" || r.garnish.length > MAX_NAME) {
            errors.push(where + ".garnish: at most " + MAX_NAME + " characters");
          } else {
            recipe.garnish = r.garnish;
          }
        }
        out[id] = recipe;
      });
      return out;
    }
    function validateSettings(input, errors) {
      if (input === void 0 || input === null) input = {};
      if (!isPlainObject(input)) {
        errors.push("settings: must be an object");
        return settingsSchema.defaults();
      }
      var out = {};
      Object.keys(input).forEach(function(key) {
        if (key === "__proto__" || isPlainObject(input[key]) && Object.prototype.hasOwnProperty.call(input[key], "__proto__")) {
          errors.push("settings." + key + ': reserved key "__proto__"');
          return;
        }
        out[key] = isPlainObject(input[key]) ? Object.assign({}, input[key]) : input[key];
      });
      settingsSchema.SECTIONS.forEach(function(section) {
        var given = isPlainObject(input[section.key]) ? input[section.key] : {};
        if (input[section.key] !== void 0 && !isPlainObject(input[section.key])) {
          errors.push("settings." + section.key + ": must be an object");
        }
        var sectionOut = Object.assign({}, given);
        section.fields.forEach(function(field) {
          var where = "settings." + section.key + "." + field.key;
          var value = given[field.key];
          if (value === void 0 || value === null) {
            sectionOut[field.key] = field.default;
            return;
          }
          if (field.type === "boolean") {
            if (typeof value !== "boolean") errors.push(where + ": must be true or false");
          } else if (field.type === "number") {
            var n = Number(value);
            if (typeof value !== "number" || !isFinite(n) || n < field.min || n > field.max) {
              errors.push(where + ": must be a number " + field.min + "-" + field.max);
            }
          } else if (field.type === "enum") {
            if (field.options.indexOf(value) === -1) errors.push(where + ": must be one of " + field.options.join(", "));
          } else if (field.type === "string") {
            if (typeof value !== "string" || value.length > (field.maxLength || 200)) {
              errors.push(where + ": must be a string");
            } else if (field.pattern && !new RegExp(field.pattern).test(value)) {
              errors.push(where + ": invalid characters");
            }
          }
          sectionOut[field.key] = value;
        });
        out[section.key] = sectionOut;
      });
      return out;
    }
    function validateConfig(input) {
      var errors = [];
      if (!isPlainObject(input)) {
        return { ok: false, errors: ["config must be an object"] };
      }
      if (input.schemaVersion !== void 0 && input.schemaVersion !== SCHEMA_VERSION) {
        errors.push("schemaVersion: expected " + SCHEMA_VERSION);
      }
      var availableBottles = validateAvailable(input.availableBottles, errors);
      var availableByKey = {};
      availableBottles.forEach(function(name) {
        availableByKey[bottleKey(name)] = name;
      });
      var bottles = validateBottles(input.bottles, availableByKey, errors);
      var recipes = validateRecipes(input.recipes, availableByKey, bottles, errors);
      var settings = validateSettings(input.settings, errors);
      if (errors.length > 0) {
        return { ok: false, errors };
      }
      return {
        ok: true,
        config: {
          schemaVersion: SCHEMA_VERSION,
          bottles,
          availableBottles,
          recipes,
          settings
        }
      };
    }
    function canonicalJson(value) {
      if (Array.isArray(value)) {
        return "[" + value.map(canonicalJson).join(",") + "]";
      }
      if (isPlainObject(value)) {
        return "{" + Object.keys(value).sort().filter(function(k) {
          return value[k] !== void 0;
        }).map(function(k) {
          return JSON.stringify(k) + ":" + canonicalJson(value[k]);
        }).join(",") + "}";
      }
      return JSON.stringify(value === void 0 ? null : value);
    }
    module2.exports = {
      validateConfig,
      canonicalJson,
      bottleKey,
      SCHEMA_VERSION,
      MAX_SLOTS,
      SERVINGS,
      MAX_CAPACITY_ML
    };
  }
});

// cloud-sync.js
var fs = require("fs");
var os = require("os");
var path = require("path");
var clock = require_clock();
var store = require_store();
var configValidate = require_config_validate();
try {
  process.loadEnvFile(path.join(__dirname, ".env"));
} catch (e) {
}
function fetchWithTimeout(url, options) {
  var timeout = options && options.timeout;
  return globalThis.fetch(url, timeout ? Object.assign({}, options, { signal: AbortSignal.timeout(timeout) }) : options);
}
var STATE_FILE = "cloud-sync-state.json";
var SETTINGS_FILE = "settings.json";
var RETRY_MS = 5e3;
var MAX_ERRORS = 20;
var ERROR_RETENTION_MS = 24 * 60 * 60 * 1e3;
var BACKOFF_BASE_MS = 30 * 1e3;
var BACKOFF_MAX_MS = 15 * 60 * 1e3;
var MAX_POURS_PER_REPORT = 200;
var ETAG_RE = /^"[\x21\x23-\x7e]{1,100}"$/;
function isSafeCloudUrl(url) {
  return /^https:\/\/[^\/]/.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);
}
function networkAddresses() {
  var nets = os.networkInterfaces();
  return Object.keys(nets).reduce(function(all, name) {
    return all.concat(nets[name]);
  }, []).filter(function(net) {
    return net.family === "IPv4" && !net.internal;
  }).map(function(net) {
    return net.address;
  }).join();
}
function readText(file) {
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch (e) {
    return null;
  }
}
function defaultState() {
  return {
    etag: null,
    // ETag of the last version we looked at (applied or rejected)
    applied: null,
    // {version, etag, status, error, at}
    levelStamps: {},
    // slot -> levelSetAt we last saw
    failures: 0,
    nextAttemptAt: null,
    lastCapacities: {},
    // slot -> {name, capacity}, for the per-bottle counters
    bottleCounters: {},
    // name -> {pours, ml}
    poursOffset: 0,
    // bytes of pours.jsonl already reported
    errors: []
  };
}
function createSyncClient(opts) {
  opts = opts || {};
  var dataDir = opts.dataDir || process.env.JAMES_DATA_DIR || __dirname;
  var serverDir = opts.serverDir || __dirname;
  var cloudUrl = (opts.cloudUrl || process.env.JAMES_CLOUD_URL || "").replace(/\/+$/, "");
  var token = opts.token || process.env.JAMES_CLOUD_DEVICE_TOKEN || "";
  var fetch = opts.fetch || fetchWithTimeout;
  var serverUrl = opts.serverUrl || process.env.JAMES_SERVER_URL || "http://localhost:8000";
  var timeoutMs = opts.timeoutMs || Number(process.env.JAMES_CLOUD_TIMEOUT_MS) || 1e4;
  var log = opts.log || console.log;
  var now = opts.now || Date.now;
  var timeOf = opts.timeOf || clock.timeOf;
  var addresses = opts.addresses || networkAddresses;
  var files = {
    bottles: path.join(dataDir, "bottles_config.json"),
    recipes: path.join(dataDir, "recipes_config.json"),
    available: path.join(dataDir, "available_bottles_config.json"),
    settings: path.join(dataDir, SETTINGS_FILE),
    metrics: path.join(dataDir, "metrics.json"),
    pours: path.join(dataDir, "pours.jsonl"),
    pending: path.join(dataDir, "pending_recipes.json"),
    state: path.join(dataDir, STATE_FILE),
    version: path.join(serverDir, "VERSION")
  };
  var state = Object.assign(defaultState(), store.readJson(files.state, {}));
  var savedState = JSON.stringify(state);
  function saveState() {
    if (JSON.stringify(state) === savedState) return;
    try {
      store.writeJson(files.state, state);
      savedState = JSON.stringify(state);
    } catch (e) {
      log("cloud-sync: could not save state: " + e.message);
    }
  }
  function recordError(source, message) {
    log("cloud-sync: " + source + ": " + message);
    state.errors.push({ at: new Date(now()).toISOString(), source, message: String(message).slice(0, 500) });
    if (state.errors.length > MAX_ERRORS) state.errors = state.errors.slice(-MAX_ERRORS);
  }
  function headers(extra) {
    return Object.assign({ authorization: "Bearer " + token, "content-type": "application/json" }, extra || {});
  }
  function readPending() {
    var pending = store.readJson(files.pending, {});
    return pending && typeof pending === "object" && !Array.isArray(pending) ? pending : {};
  }
  function uploadPendingRecipes() {
    var pending = readPending();
    var ids = Object.keys(pending);
    if (ids.length === 0) return Promise.resolve();
    return ids.reduce(function(chain, id) {
      return chain.then(function() {
        return fetch(cloudUrl + "/api/device/recipes", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ id, recipe: pending[id] }),
          timeout: timeoutMs
        }).then(function(res) {
          if (res.ok) {
            log("cloud-sync: sent drink " + id + " to the cloud");
          } else if (res.status === 400 || res.status === 422) {
            recordError("recipe", "cloud refused drink " + id + " (HTTP " + res.status + ")");
          } else {
            throw new Error("recipe HTTP " + res.status);
          }
          var left = readPending();
          delete left[id];
          store.writeJson(files.pending, left);
          state.etag = null;
        });
      });
    }, Promise.resolve());
  }
  function fetchConfig() {
    var intact = store.readJson(files.recipes, null) && store.readJson(files.bottles, null);
    var extra = state.etag && intact ? { "if-none-match": state.etag } : {};
    return fetch(cloudUrl + "/api/device/config", { headers: headers(extra), timeout: timeoutMs }).then(function(res) {
      if (res.status === 304) return { status: "unchanged" };
      if (res.status === 404) return { status: "none" };
      if (!res.ok) throw new Error("config HTTP " + res.status);
      return res.json().then(function(body) {
        if (!body || typeof body !== "object" || typeof body.etag !== "string" || !ETAG_RE.test(body.etag) || !(Number(body.version) > 0)) {
          throw new Error("config: malformed response");
        }
        return { status: "new", body };
      });
    });
  }
  function mergeBottles(configBottles, liveBottles) {
    var levelStamps = Object.assign({}, state.levelStamps);
    var merged = configBottles.map(function(b, slot) {
      var live = liveBottles[slot];
      var sameBottle = live && configValidate.bottleKey(live.name) === configValidate.bottleKey(b.name);
      var sameSize = live && Number(live.originalCapacity) === b.capacity;
      var lastStamp = state.levelStamps[slot] ? Date.parse(state.levelStamps[slot]) : NaN;
      var newLevel = b.level !== void 0 && Boolean(b.levelSetAt) && !(Date.parse(b.levelSetAt) <= lastStamp);
      if (b.levelSetAt && !(Date.parse(b.levelSetAt) <= lastStamp)) levelStamps[slot] = b.levelSetAt;
      var fresh = !sameBottle || !sameSize;
      var capacity = fresh ? b.capacity : Number(live.capacity);
      if (newLevel) capacity = b.level;
      return {
        name: b.name,
        serving: b.serving,
        capacity,
        originalCapacity: fresh ? b.capacity : Number(live.originalCapacity)
      };
    });
    return { bottles: merged, levelStamps };
  }
  function applyConfig(body) {
    var result = configValidate.validateConfig(body.config);
    var stamp = { version: body.version, etag: body.etag, at: new Date(now()).toISOString() };
    if (!result.ok) {
      state.applied = Object.assign(stamp, { status: "rejected", error: result.errors.slice(0, 5).join("; ") });
      state.etag = body.etag;
      recordError("config", "rejected v" + body.version + ": " + state.applied.error);
      return false;
    }
    var config = result.config;
    var liveBottles = store.readJson(files.bottles, []);
    if (!Array.isArray(liveBottles)) liveBottles = [];
    var merged = mergeBottles(config.bottles, liveBottles);
    var backups = {};
    [files.bottles, files.recipes, files.available, files.settings].forEach(function(file) {
      backups[file] = readText(file);
    });
    try {
      store.writeJson(files.available, config.availableBottles);
      store.writeJson(files.recipes, Object.assign({}, config.recipes, readPending()));
      store.writeJson(files.bottles, merged.bottles);
      store.writeJson(files.settings, config.settings);
    } catch (e) {
      Object.keys(backups).forEach(function(file) {
        if (backups[file] !== null) {
          try {
            fs.writeFileSync(file, backups[file]);
          } catch (e2) {
          }
        }
      });
      state.applied = Object.assign(stamp, { status: "rejected", error: "write failed: " + e.message });
      recordError("config", state.applied.error);
      return false;
    }
    state.levelStamps = merged.levelStamps;
    state.etag = body.etag;
    state.applied = Object.assign(stamp, { status: "applied", error: null });
    log("cloud-sync: applied config v" + body.version);
    return true;
  }
  function syncConfig() {
    return fetchConfig().then(function(result) {
      if (result.status === "new") return applyConfig(result.body);
      return false;
    });
  }
  function checkServer() {
    return fetch(serverUrl + "/api/version", { timeout: 3e3 }).then(function(res) {
      if (!res.ok) return { reachable: false };
      return res.json().then(function(body) {
        return { reachable: true, version: body.version };
      });
    }).catch(function() {
      return { reachable: false };
    });
  }
  function updateBottleCounters(bottles) {
    var next = {};
    bottles.forEach(function(b, slot) {
      var capacity = Number(b.capacity);
      var serving = Number(b.serving) || 25;
      var prev = state.lastCapacities[slot];
      if (prev && prev.name === b.name && isFinite(prev.capacity) && isFinite(capacity) && capacity < prev.capacity) {
        var ml = prev.capacity - capacity;
        var counter = state.bottleCounters[b.name] || { pours: 0, ml: 0 };
        counter.ml += ml;
        counter.pours += Math.max(1, Math.round(ml / serving));
        state.bottleCounters[b.name] = counter;
      }
      next[slot] = { name: b.name, capacity };
    });
    state.lastCapacities = next;
  }
  function collectPours() {
    var pours = [];
    var stamp = new Date(now()).toISOString();
    if (fs.existsSync(files.pours)) {
      var offset = state.poursOffset;
      var size = fs.statSync(files.pours).size;
      if (size < offset) offset = 0;
      if (size > offset) {
        var fd = fs.openSync(files.pours, "r");
        var buffer = Buffer.alloc(size - offset);
        fs.readSync(fd, buffer, 0, buffer.length, offset);
        fs.closeSync(fd);
        var consumed = 0;
        var start2 = 0;
        var newline;
        while (pours.length < MAX_POURS_PER_REPORT && (newline = buffer.indexOf(10, start2)) !== -1) {
          var line = buffer.slice(start2, newline).toString("utf8");
          var p = null;
          try {
            p = JSON.parse(line);
          } catch (e) {
          }
          var pouredAt = p && timeOf(p);
          if (p && pouredAt === null) break;
          start2 = newline + 1;
          consumed = start2;
          if (p) {
            pours.push({
              recipeId: p.recipeId || null,
              friendlyName: p.friendlyname || p.friendlyName || null,
              alcoholMl: Number(p.alcoholMl) || 0,
              ingredients: p.ingredients || null,
              pouredAt: pouredAt || stamp
            });
          }
        }
        offset += consumed;
      }
      return {
        pours,
        commit: function() {
          state.poursOffset = offset;
        }
      };
    }
    return { pours, commit: function() {
    } };
  }
  function systemInfo() {
    var ip = null;
    try {
      var nets = os.networkInterfaces();
      Object.keys(nets).forEach(function(name) {
        nets[name].forEach(function(net) {
          if (net.family === "IPv4" && !net.internal && !ip) ip = net.address;
        });
      });
    } catch (e) {
    }
    return {
      hostname: os.hostname(),
      model: readText("/proc/device-tree/model"),
      ip,
      nodeVersion: process.version,
      loadAvg: os.loadavg(),
      freeMemMb: Math.round(os.freemem() / 1048576)
    };
  }
  function buildStats(server) {
    var bottles = store.readJson(files.bottles, []);
    if (!Array.isArray(bottles)) bottles = [];
    var recipes = store.readJson(files.recipes, {});
    var available = store.readJson(files.available, []);
    var metrics = store.readJson(files.metrics, null) || {};
    updateBottleCounters(bottles);
    var pours = collectPours();
    var payload = {
      deviceVersion: readText(files.version) || server.version || null,
      uptimeS: Math.round(os.uptime()),
      serverReachable: server.reachable,
      appliedConfig: state.applied,
      bottles: bottles.map(function(b, slot) {
        return {
          slot,
          name: b.name,
          capacityMl: Number(b.capacity),
          originalCapacityMl: Number(b.originalCapacity),
          servingMl: Number(b.serving)
        };
      }),
      recipes: Object.keys(recipes).map(function(id) {
        return { id, friendlyname: recipes[id].friendlyname, ingredients: recipes[id].ingredients, imageUrl: recipes[id].imageUrl };
      }),
      availableBottles: Array.isArray(available) ? available : [],
      counters: {
        drinksServed: Number(metrics.drinksServed) || 0,
        alcoholServedMl: Number(metrics.alcoholServedMl) || 0
      },
      bottleCounters: state.bottleCounters,
      pours: pours.pours,
      errors: state.errors,
      system: systemInfo()
    };
    return { payload, commit: pours.commit };
  }
  function reportStats() {
    return checkServer().then(function(server) {
      var stats = buildStats(server);
      return fetch(cloudUrl + "/api/device/stats", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(stats.payload),
        timeout: timeoutMs
      }).then(function(res) {
        if (!res.ok) throw new Error("stats HTTP " + res.status);
        stats.commit();
        return res.json();
      });
    });
  }
  function backoffMs() {
    return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, Math.max(0, state.failures - 1)));
  }
  function runOnce() {
    if (!cloudUrl || !token) {
      log("cloud-sync: JAMES_CLOUD_URL / JAMES_CLOUD_DEVICE_TOKEN not set, skipping.");
      return Promise.resolve({ skipped: true });
    }
    if (!isSafeCloudUrl(cloudUrl)) {
      log("cloud-sync: JAMES_CLOUD_URL must be https:// (http only for localhost), skipping.");
      return Promise.resolve({ skipped: true });
    }
    if (state.nextAttemptAt && now() < state.nextAttemptAt) {
      return Promise.resolve({ skipped: true, backoffUntil: state.nextAttemptAt });
    }
    var summary = { applied: false };
    return Promise.resolve().then(uploadPendingRecipes).then(syncConfig).then(function(applied) {
      summary.applied = applied;
      return reportStats();
    }).then(function(reply) {
      summary.reported = true;
      if (reply && reply.config && reply.config.etag && reply.config.etag !== state.etag) {
        return syncConfig().then(function(applied) {
          summary.applied = summary.applied || applied;
        });
      }
    }).then(function() {
      state.failures = 0;
      state.nextAttemptAt = null;
      var cutoff = now() - ERROR_RETENTION_MS;
      state.errors = state.errors.filter(function(e) {
        return Date.parse(e.at) >= cutoff;
      });
    }).catch(function(e) {
      state.failures += 1;
      state.nextAttemptAt = now() + backoffMs();
      summary.error = e.message;
      if (state.failures === 1) recordError("network", e.message);
    }).then(function() {
      saveState();
      return summary;
    });
  }
  function start(pollMs) {
    pollMs = pollMs || Number(process.env.JAMES_CLOUD_POLL_MS) || 6e4;
    var stopped = false;
    function loop() {
      if (stopped) return;
      state.nextAttemptAt = null;
      var before = addresses();
      runOnce().then(function() {
        var wait = state.failures ? Math.min(pollMs, RETRY_MS * Math.pow(2, state.failures - 1)) : pollMs;
        var due = Date.now() + wait;
        var timer = setInterval(function() {
          var at = addresses();
          var appeared = state.failures > 0 && at !== "" && at !== before;
          before = at;
          if (!stopped && !appeared && Date.now() < due) return;
          clearInterval(timer);
          loop();
        }, Math.min(1e3, wait));
      });
    }
    loop();
    return function stop() {
      stopped = true;
    };
  }
  return { runOnce, start, getState: function() {
    return state;
  }, files };
}
if (require.main === module) {
  client = createSyncClient();
  if (process.argv.indexOf("--daemon") !== -1) {
    client.start();
  } else {
    client.runOnce().then(function(summary) {
      if (summary.error) process.exitCode = 1;
      else if (!summary.skipped) console.log("cloud-sync: OK" + (summary.applied ? " (config applied)" : ""));
    });
  }
}
var client;
module.exports = { createSyncClient };
