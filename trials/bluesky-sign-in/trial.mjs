// Bluesky sign-in trial (task T001 of specs/001-merged-timeline). See README.md.
//
// Everything stays in memory. The report never contains a handle, an account or server address, a post,
// or a token, so errors are reduced to a short code: the library's own messages can name the account.

import { createServer } from 'node:http';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import {
	NodeOAuthClient,
	TokenRefreshError,
	buildAtprotoLoopbackClientMetadata,
	requestLocalLock
} from '@atproto/oauth-client-node';

const LIBRARY = '@atproto/oauth-client-node 0.7.0';
const APP_VIEW = 'did:web:api.bsky.app%23bsky_appview';
const PERMISSIONS = {
	narrow: `rpc:app.bsky.feed.getTimeline?aud=${APP_VIEW}`,
	fallback: `include:app.bsky.authViewAll?aud=${APP_VIEW}`
};
const SIGN_IN_LIMIT = 10 * 60_000;
const REQUEST_LIMIT = 30_000;

/** A failure of this trial's own, whose message is safe to print. */
class Problem extends Error {}

const { handle, fallback } = readArguments();
const scope = `atproto ${fallback ? PERMISSIONS.fallback : PERMISSIONS.narrow}`;

const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => stop.abort(new Problem('stopped')));
}

const pending = new Map();
const sessions = new Map();
const report = [];
let client;
let session;
let passed = false;

const server = createServer();
try {
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const base = `http://127.0.0.1:${server.address().port}`;

	client = new NodeOAuthClient({
		clientMetadata: buildAtprotoLoopbackClientMetadata({
			scope,
			redirect_uris: [`${base}/callback`]
		}),
		stateStore: memoryStore(pending),
		sessionStore: memoryStore(sessions),
		requestLock: requestLocalLock
	});

	session = await signIn(base);
	passed = await check();
} catch (error) {
	add('Stopped by', describe(error));
} finally {
	server.close();
	server.closeAllConnections();
	if (session) await endAccess();
	printReport();
	process.exit(passed ? 0 : 1);
}

// --- Steps ---

async function signIn(base) {
	const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(REQUEST_LIMIT)]);
	let address;
	try {
		address = await untilStopped(client.authorize(handle, { signal }));
	} catch (error) {
		add('Sign-in page', `not reached: ${describe(error)}`);
		throw new Problem('no sign-in page');
	}
	add('Sign-in page', 'offered by the server');

	const returned = waitForReturn(address);
	console.log(`\nOpen this address in a browser on this machine:\n\n    ${base}/\n`);
	console.log('Check what the page asks for before you accept. Waiting for up to 10 minutes...');

	try {
		const { session } = await client.callback(await untilStopped(returned));
		add('Sign-in', 'completed');
		return session;
	} catch (error) {
		add('Sign-in', `not completed: ${describe(error)}`);
		throw new Problem('no access given');
	}
}

/** Sends the browser to Bluesky, then resolves with what Bluesky sends back. */
function waitForReturn(address) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Problem('no answer in 10 minutes')), SIGN_IN_LIMIT);
		server.on('request', (request, response) => {
			response.setHeader('Cache-Control', 'no-store');
			response.setHeader('Referrer-Policy', 'no-referrer');
			const url = new URL(request.url, 'http://127.0.0.1');

			if (url.pathname === '/') {
				response.writeHead(302, { Location: address.href }).end();
			} else if (url.pathname === '/callback' && pending.has(url.searchParams.get('state'))) {
				clearTimeout(timer);
				response.setHeader('Connection', 'close');
				response.end('Done. Close this tab and go back to the terminal.', () =>
					resolve(url.searchParams)
				);
			} else {
				response.writeHead(404).end('Nothing here.');
			}
		});
	});
}

/** Runs every check, and returns whether Fedivan can work with this permission. */
async function check() {
	const { scope: granted, iss } = await untilStopped(session.getTokenInfo(false));
	add('Server', new URL(iss).host === 'bsky.social' ? "Bluesky's own" : 'another one');
	add('Permission', describeScope(granted));

	const timeline = await readTimeline();
	add('Timeline', timeline.text);

	const renewed = await renew();
	add('Renewal', renewed.text);

	const preferences = await readPreferences();
	add('Preferences', preferences.text);

	return timeline.ok && renewed.ok && preferences.ok;
}

async function readTimeline() {
	try {
		const response = await request('app.bsky.feed.getTimeline?limit=100');
		if (!response.ok) {
			await response.body?.cancel();
			return { ok: false, text: `not read: HTTP ${response.status}` };
		}
		const { feed, cursor } = await response.json();
		if (!Array.isArray(feed)) return { ok: false, text: 'not read: unexpected answer' };
		const older = cursor ? 'older posts available' : 'no older posts';
		return { ok: true, text: `${feed.length} posts read, ${older}` };
	} catch (error) {
		return { ok: false, text: `not read: ${describe(error)}` };
	}
}

async function renew() {
	const before = sessions.get(session.did)?.tokenSet.access_token;
	try {
		await untilStopped(session.getTokenInfo(true));
	} catch (error) {
		return { ok: false, text: `failed: ${describe(error)}` };
	}
	if (sessions.get(session.did)?.tokenSet.access_token === before) {
		return { ok: false, text: 'failed: the access did not change' };
	}
	const timeline = await readTimeline();
	return timeline.ok
		? { ok: true, text: 'works, and the timeline can still be read' }
		: { ok: false, text: `done, but the timeline was then ${timeline.text}` };
}

/** With the single permission, Bluesky must refuse this. The answer is never read. */
async function readPreferences() {
	try {
		const response = await request('app.bsky.actor.getPreferences');
		await response.body?.cancel();
		const { status } = response;
		if (status === 403) {
			return { ok: !fallback, text: `refused${fallback ? ', which is unexpected here' : ', as it should be'}` };
		}
		if (status === 200) {
			return { ok: fallback, text: `allowed${fallback ? ', as expected with --fallback' : ', but should be refused'}` };
		}
		return { ok: false, text: `unclear: HTTP ${status}` };
	} catch (error) {
		return { ok: false, text: `unclear: ${describe(error)}` };
	}
}

/**
 * The library ignores a failed sign-out, so this checks it: once the access has ended, the server must
 * refuse to renew it.
 */
async function endAccess() {
	const { did } = session;
	const saved = sessions.get(did);
	const manual = 'remove it yourself at https://bsky.social/account';
	try {
		if (!saved) throw new Problem('access already lost');
		await within(REQUEST_LIMIT, session.signOut());
		sessions.set(did, saved);
		await within(REQUEST_LIMIT, session.getTokenInfo(true));
		add('Access ended', `NO, ${manual}`);
	} catch (error) {
		const refused = error instanceof TokenRefreshError;
		add('Access ended', refused ? 'yes, checked' : `not confirmed (${describe(error)}), ${manual}`);
	} finally {
		sessions.clear();
	}
}

// --- Helpers ---

function readArguments() {
	const usage = 'Usage: node trial.mjs your-handle.bsky.social [--fallback]';
	try {
		const { values, positionals } = parseArgs({
			options: { fallback: { type: 'boolean', default: false } },
			allowPositionals: true
		});
		const handle = positionals[0]?.trim().replace(/^@/, '').toLowerCase();
		if (positionals.length === 1 && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(handle)) {
			return { handle, fallback: values.fallback };
		}
	} catch {
		// An unknown option: show the usage.
	}
	console.error(usage);
	process.exit(2);
}

function memoryStore(map) {
	return {
		get: async (key) => map.get(key),
		set: async (key, value) => void map.set(key, value),
		del: async (key) => void map.delete(key)
	};
}

function request(call) {
	const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(REQUEST_LIMIT)]);
	return untilStopped(session.fetchHandler(`/xrpc/${call}`, { signal }));
}

function within(limit, promise) {
	const late = new Promise((_, reject) => {
		setTimeout(() => reject(new Problem('no answer in time')), limit).unref();
	});
	return Promise.race([promise, late]);
}

/** Gives up waiting on Ctrl+C, so that the access is still ended. */
function untilStopped(promise) {
	const { signal } = stop;
	return new Promise((resolve, reject) => {
		if (signal.aborted) reject(signal.reason);
		signal.addEventListener('abort', () => reject(signal.reason), { once: true });
		promise.then(resolve, reject);
	});
}

/** Compares what was granted with what was asked, whatever the order and encoding. */
function describeScope(granted = '') {
	const normal = (text) => text.split(' ').map(decodeURIComponent).sort().join(' ');
	if (normal(granted) === normal(scope)) return 'exactly what was asked';
	// A named set comes back as the long list of the calls it contains.
	const calls = granted.match(/app\.bsky\.[A-Za-z.]+/g) ?? [];
	if (fallback && calls.length > 1) return `the set was granted, as a list of ${calls.length} calls`;
	return `different from what was asked: ${granted}`;
}

/** A short code for an error. Never its message, which can name the account or its server. */
function describe(error) {
	const codes = [];
	for (let e = error, depth = 0; e && depth < 6; e = e.cause, depth++) {
		if (e instanceof Problem) return e.message;
		const code = [e.params?.get?.('error'), e.error, e.code].find(
			(value) => typeof value === 'string' && /^[A-Za-z_]{1,40}$/.test(value)
		);
		const label = code ?? e.name;
		if (label && label !== 'Error' && !codes.includes(label)) codes.push(label);
	}
	return codes.join(', ') || 'unknown error';
}

function add(name, text) {
	report.push(`${`${name}:`.padEnd(14)}${text}`);
}

function printReport() {
	console.log('\n----- Report: safe to share -----');
	console.log(`${'Asked for:'.padEnd(14)}${fallback ? 'authViewAll (--fallback)' : 'reading the timeline only'}`);
	for (const line of report) console.log(line);
	console.log(`${'Versions:'.padEnd(14)}Node.js ${process.version}, ${LIBRARY}`);
	console.log(`${'Result:'.padEnd(14)}${passed ? 'PASSED' : 'NOT PASSED'}`);
	console.log('---------------------------------');
}
