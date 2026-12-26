const {localOnly} = require('./local-only');

function ask(method, remoteAddress) {
  const result = {passed: false, status: 200};
  const res = {status: (code) => ((result.status = code), res), json: () => res};
  localOnly({method, path: '/drinkme', socket: {remoteAddress}}, res, () => (result.passed = true));
  return result;
}

beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}));

test('the Pi itself may do anything', () => {
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].forEach((ip) => expect(ask('POST', ip).passed).toBe(true));
});

test('others on the network may only look', () => {
  ['192.168.1.20', '::ffff:192.168.1.20', 'fe80::1', undefined].forEach((ip) => {
    expect(ask('POST', ip)).toEqual({passed: false, status: 403});
    expect(ask('GET', ip).passed).toBe(true);
  });
});
