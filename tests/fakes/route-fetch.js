// Loaded with `node --import` in front of the normal build, which therefore needs no test switch.
// Sends calls for invented host names to the fakes, and refuses any other, so no test reaches the internet.
// fedivan-test-only: CI searches the normal build for this word.

/** @type {Record<string, string>} host name to fake origin */
const routes = JSON.parse(process.env.FEDIVAN_TEST_ROUTES ?? '{}');
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const target = routes[url.host];
  if (url.protocol !== 'https:' || !target) {
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  }
  const rerouted = new URL(url.pathname + url.search, target);
  return realFetch(input instanceof Request ? new Request(rerouted, input) : rerouted, init);
};
