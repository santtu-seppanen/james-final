// The server listens on the whole network, but only the kiosk's own browser
// (and programs on the Pi) may pour, change bottles or shut down. Others can
// look: everything that changes something is a POST.
const LOOPBACK = /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/;

function localOnly(req, res, next) {
  const from = String(req.socket.remoteAddress || '');
  if (req.method === 'GET' || req.method === 'HEAD' || LOOPBACK.test(from)) return next();
  console.log('Refused ' + req.method + ' ' + req.path + ' from ' + from);
  res.status(403).json({error: 'Only from the touchscreen'});
}

module.exports = {localOnly};
