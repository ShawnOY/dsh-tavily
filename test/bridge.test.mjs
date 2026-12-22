/**
 * Bridge test: the probe route, registered on the harness's own `/api` bridge.
 *
 * Every other suite stubs the Host around this plugin. This one does the
 * opposite: it loads the real `@deepseek-ai/dsh-client-connection` and the real
 * `@deepseek-ai/cordis`, lets `apply()` register exactly as it does in a running
 * profile, and then dispatches through the real `createSharedFetchHandler`
 * table. It is what proves the parts a stub cannot:
 *
 *   - the path is legal for the bridge's own exact-Fetch-route grammar;
 *   - a second registration of the same path throws, which is why the path is
 *     namespaced rather than the bare `/api/tavily-probe` two rivals use;
 *   - the Host/Origin fence this route inherits actually refuses cross-site,
 *     foreign-Host and mismatched-Origin requests, and passes a loopback
 *     same-origin one;
 *   - the bridge buffers the body and routes POST to this handler;
 *   - a method the route does not declare falls through to 404.
 *
 * The harness packages are not dependencies of this plugin, so this file is
 * opt-in and not part of `npm test`. It resolves them from a running install —
 * an explicit `DSH_BRIDGE_ROOT`, a profile's own `node_modules`, or the global
 * `dsh` install — and exits 0 with a notice when none of those have them.
 * A skipped run is not a pass; it is an unrun test that says so.
 *
 *   node test/bridge.test.mjs                          # offline
 *   TAVILY_LIVE_TEST=1 node test/bridge.test.mjs       # + a live keyless call
 *   DSH_BRIDGE_ROOT=/path/to/node_modules node test/bridge.test.mjs
 */

import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Places that might hold the harness's own packages, most explicit first. The
 * last one is the layout of a global npm install: `<node>/lib/node_modules`.
 *
 * @returns candidate `node_modules` roots.
 */
function bridgeRoots() {
	const roots = [];
	if (typeof process.env.DSH_BRIDGE_ROOT === 'string' && process.env.DSH_BRIDGE_ROOT.length > 0) {
		roots.push(process.env.DSH_BRIDGE_ROOT);
	}
	const profiles = join(homedir(), '.dsh', 'profiles');
	if (existsSync(profiles)) {
		for (const profile of readdirSync(profiles)) roots.push(join(profiles, profile, 'node_modules'));
	}
	roots.push(join(dirname(dirname(process.execPath)), 'lib', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules'));
	return roots;
}

/**
 * Import one harness package, from this checkout first and then from a running
 * install. ESM has no directory resolution, so a candidate root is resolved
 * through `createRequire` and imported by the file URL it answers with.
 *
 * @param name - the package specifier.
 * @returns the module namespace, or `undefined` when nothing has it.
 */
async function loadHarnessPackage(name) {
	try {
		return await import(name);
	} catch {
		// Not a dependency of this package; look in an install instead.
	}
	for (const root of bridgeRoots()) {
		try {
			const require = createRequire(join(root, 'resolve-from-here.cjs'));
			return await import(pathToFileURL(require.resolve(name)).href);
		} catch {
			// Try the next root.
		}
	}
	return undefined;
}

const cordis = await loadHarnessPackage('@deepseek-ai/cordis');
const connection = await loadHarnessPackage('@deepseek-ai/dsh-client-connection');

if (cordis === undefined || connection === undefined) {
	const missing = [cordis === undefined ? '@deepseek-ai/cordis' : undefined, connection === undefined ? '@deepseek-ai/dsh-client-connection' : undefined]
		.filter((name) => name !== undefined)
		.join(', ');
	console.log(`bridge test — SKIPPED: ${missing} not reachable from here.`);
	console.log('This test mounts the route on the harness\'s real /api bridge, so it needs a harness install.');
	console.log('Point it at one with DSH_BRIDGE_ROOT=<a node_modules holding those packages>, or run it');
	console.log('inside a profile that has them. A skip is not a pass.');
	process.exit(0);
}

const mod = await import(new URL('../index.js', import.meta.url));

let pass = 0;
let fail = 0;
const check = (label, ok, extra = '') => {
	if (ok) {
		pass += 1;
		console.log(`  PASS  ${label}`);
	} else {
		fail += 1;
		console.log(`  FAIL  ${label} ${extra}`);
	}
};

const PROBE_PATH = '/api/dsh-tavily/probe';
const ORIGIN = 'http://127.0.0.1:3080';
/** The host header a real HTTP server sets and a Fetch request does not. */
const HOST_HEADER = { host: '127.0.0.1:3080' };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

console.log('1. the plugin registers on the harness\'s real /api bridge');
const root = new cordis.Context();
const service = new connection.HostConnectionService(root, [], { isAuthenticated: () => true });
const registered = [];
root.provide('web', { registerSearchProvider: (provider) => registered.push(provider) });
// A credential service, so the probe has a key tier to attempt as well.
root.provide('credentials', { resolve: async () => ({ value: 'tvly-probe-key' }) });
mod.apply(root, { apiKeyEnv: 'TAVILY_API_KEY' });
// `ctx.inject` settles on a later tick in real Cordis, unlike a synchronous stub.
await tick();
await tick();
check('the provider mounted', registered.length === 1, `(got ${registered.length})`);
check('the bridge holds the route at its namespaced path', service.fetchRoutes.has(PROBE_PATH), `(has ${[...service.fetchRoutes.keys()].join(',') || 'nothing'})`);
check(
	'and it claimed exactly its two routes',
	service.fetchRoutes.size === 2 && service.fetchRoutes.has('/api/dsh-tavily/status'),
	`(got ${[...service.fetchRoutes.keys()].join(',')})`
);

console.log('2. the path is a contract, not a convention');
let duplicate;
try {
	service.fetch.register({ path: PROBE_PATH, methods: ['POST'], requestBody: 'buffered', fetch: async () => new Response('x') });
} catch (error) {
	duplicate = error;
}
check('a second registration of the same path throws', duplicate !== undefined, `(got ${duplicate === undefined ? 'no throw' : duplicate.message})`);
let illegal;
try {
	service.fetch.register({ path: '/api/../probe', methods: ['POST'], requestBody: 'buffered', fetch: async () => new Response('x') });
} catch (error) {
	illegal = error;
}
check('a path outside the grammar is rejected before it lands', illegal !== undefined, `(got ${illegal === undefined ? 'no throw' : illegal.message})`);

console.log('3. the inherited Host/Origin fence');
const rejection = (headers) => service.requestRejection(new Request(ORIGIN + PROBE_PATH, { method: 'POST', headers }));
check('a loopback same-origin request passes', rejection({ ...HOST_HEADER, origin: ORIGIN }) === undefined, `(got ${rejection({ ...HOST_HEADER, origin: ORIGIN })})`);
check('a cross-site request is refused', rejection({ ...HOST_HEADER, 'sec-fetch-site': 'cross-site' }) === 403);
check('a foreign Host is refused', service.requestRejection(new Request('http://evil.example' + PROBE_PATH, { method: 'POST' })) === 403);
check('a mismatched Origin is refused', rejection({ ...HOST_HEADER, origin: 'http://evil.example' }) === 403);

console.log('4. the bridge dispatches to this handler');
const handler = service.createSharedFetchHandler('/api');
check('the bridge buffers our body', handler.requestBodyMode({ method: 'POST', url: new URL(ORIGIN + PROBE_PATH) }) === 'buffered');
const okBody = (count) =>
	JSON.stringify({ results: Array.from({ length: count }, (_, index) => ({ title: `T${index}`, url: `https://e${index}.com`, content: 'c' })) });
const realFetch = globalThis.fetch;
let seen = 0;
globalThis.fetch = async () => {
	seen += 1;
	return new Response(okBody(1), { status: 200 });
};
const post = (body, method = 'POST') => new Request(ORIGIN + PROBE_PATH, { method, headers: { ...HOST_HEADER, 'content-type': 'application/json' }, body });
const response = await handler.fetch(post(JSON.stringify({ mode: 'keyless-first' })));
const report = await response.json();
globalThis.fetch = realFetch;
check('a POST reaches the probe', response.status === 200, `(got ${response.status})`);
check('the report is the probe\'s, not a stub\'s', Array.isArray(report.rows) && report.backend === 'tavily', `(got ${JSON.stringify(report)})`);
check('both tiers were attempted through the provider', seen === 2, `(got ${seen})`);
check('and the key tier is the one that answered second', report.rows?.[1]?.state === 'ok', `(got ${JSON.stringify(report.rows)})`);
const fallthrough = await handler.fetch(post(undefined, 'DELETE'));
check('a method the route does not declare falls through', fallthrough.status === 404, `(got ${fallthrough.status})`);

// The status read is the one that must not touch the network: it is what makes
// opening a settings card free.
let upstream = 0;
globalThis.fetch = async () => {
	upstream += 1;
	return new Response(okBody(1), { status: 200 });
};
const statusRead = await handler.fetch(new Request(ORIGIN + '/api/dsh-tavily/status?mode=keyless-first', { method: 'GET', headers: HOST_HEADER }));
const statusReport = await statusRead.json();
globalThis.fetch = realFetch;
check('the status route answers a GET', statusRead.status === 200 && typeof statusReport.keyless?.state === 'string', `(got ${statusRead.status} ${JSON.stringify(statusReport)})`);
check('and it reached no upstream', upstream === 0, `(got ${upstream})`);

if (process.env.TAVILY_LIVE_TEST === '1') {
	console.log('5. a live call through the real bridge');
	const live = await handler.fetch(post(JSON.stringify({ mode: 'keyless-first' })));
	const liveReport = await live.json();
	check('the keyless tier answers through the bridge', liveReport.rows?.[0]?.state === 'ok', `(got ${JSON.stringify(liveReport.rows)})`);
} else {
	console.log('\n5. a live call through the real bridge — skipped (set TAVILY_LIVE_TEST=1 to enable)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
