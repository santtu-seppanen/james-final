// Pushes live state to the kiosk as Server-Sent Events: plain HTTP that every
// browser speaks, so neither end needs a library. One way only - the kiosk
// talks back through the ordinary POST endpoints.
//
// Node 10-compatible syntax on purpose (the Pi runs Node 10).
function createLive() {
  var clients = [];

  function format(data) {
    return 'data: ' + JSON.stringify(data) + '\n\n';
  }

  // Express handler. first() returns what a new client is told right away.
  function connect(first) {
    return function (req, res) {
      req.socket.setTimeout(0); // Node 10 drops a connection after two quiet minutes
      res.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-cache'});
      res.write('retry: 1000\n' + format(first()));
      clients.push(res);
      // Not req: newer Nodes close that as soon as the request has been read.
      res.on('close', function () {
        clients = clients.filter(function (c) {
          return c !== res;
        });
      });
    };
  }

  function emit(data) {
    var message = format(data);
    clients.forEach(function (res) {
      res.write(message);
    });
  }

  return {connect: connect, emit: emit};
}

module.exports = {createLive: createLive};
