// Is there a way out to the internet? Only for telling the kiosk: nothing in
// James waits for it. Tries to open (and at once closes) a connection to the
// cloud, often while there is none, seldom while there is.
const net = require('net');
const os = require('os');

const ONLINE_MS = 30000;
const OFFLINE_MS = 3000;
const TIMEOUT_MS = 4000;

function hasAddress() {
  return Object.values(os.networkInterfaces()).some((list) => list.some((a) => a.family === 'IPv4' && !a.internal));
}

function reach(host) {
  return new Promise((resolve) => {
    const socket = net.connect({host, port: 443});
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(TIMEOUT_MS, () => done(false));
    socket.on('connect', () => done(true));
    socket.on('error', () => done(false));
  });
}

// onChange(online) is called when it changes, the first time with what it is.
function watchNetwork(host, onChange, test) {
  const io = test || {hasAddress, reach};
  let online = null; // not known yet
  let misses = 0;
  let checkedAt = -Infinity;

  async function check() {
    let now = false;
    if (io.hasAddress()) {
      if (online && Date.now() - checkedAt < ONLINE_MS) return again();
      now = await io.reach(host);
      checkedAt = Date.now();
    }
    misses = now ? 0 : misses + 1;
    // One lost try is not yet a lost network.
    const changed = now !== online && (now || online === null || misses > 1 || !io.hasAddress());
    if (changed) {
      online = now;
      onChange(online);
    }
    if (!now) checkedAt = -Infinity;
    again();
  }
  const again = () => setTimeout(check, OFFLINE_MS).unref();
  check();
  return {isOnline: () => online};
}

module.exports = {watchNetwork};
