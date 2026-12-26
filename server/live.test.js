const http = require('http');
const {createLive} = require('./live');

it('greets a new client with the current state and then pushes updates', (done) => {
  const live = createLive();
  const server = http.createServer(live.connect(() => ({drinks: ['a']})));
  server.listen(0, () => {
    const req = http.get({port: server.address().port}, (res) => {
      expect(res.headers['content-type']).toBe('text/event-stream');
      let got = '';
      res.on('data', (chunk) => {
        const first = got === '';
        got += chunk;
        if (first) setTimeout(() => live.emit({servos: [true]}), 50);
        if (!got.includes('servos')) return;
        expect(got).toBe('retry: 1000\ndata: {"drinks":["a"]}\n\ndata: {"servos":[true]}\n\n');
        req.destroy();
        server.close(() => done());
      });
    });
  });
});
