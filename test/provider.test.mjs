/**
 * Provider tests for the Tavily search provider.
 *
 * The stubbed assertions run offline and always execute. The live Tavily calls
 * are opt-in, because they need network access:
 *
 *   node test/provider.test.mjs                          # offline only
 *   TAVILY_LIVE_TEST=1 node test/provider.test.mjs       # + a live keyless call
 *   TAVILY_LIVE_TEST=1 TAVILY_API_KEY=tvly-... node test/provider.test.mjs
 *
 * The plugin imports its `@deepseek-ai/*` peers as bare specifiers, so this
 * must run where they resolve — for example inside the profile that has the
 * plugin installed, whose node_modules sits on the resolution path.
 */
import { readFile } from 'node:fs/promises';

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

const okBody = (count = 2) =>
	JSON.stringify({
		results: Array.from({ length: count }, (_, i) => ({ title: `T${i}`, url: `https://e${i}.com`, content: 'c' }))
	});
const refused429 = () => new Response(JSON.stringify({ detail: 'keyless budget exhausted' }), { status: 429 });

let seen = [];
let queue = [];
let logs = [];
const realFetch = globalThis.fetch;

globalThis.fetch = async (url, init) => {
	seen.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
	const next = queue.shift();
	if (next === undefined) throw new Error('unexpected extra fetch');
	return next();
};

/** Fetch routes the stub provider registered on the connection bridge. */
let routes = [];

/** Build a provider wired to a stub context. */
function provider({ key, config = {}, locale } = {}) {
	const registered = [];
	routes = [];
	const ctx = {
		web: { registerSearchProvider: (instance) => registered.push(instance) },
		get: (name) => {
			if (name === 'credentials' && key !== undefined) return { resolve: async () => ({ value: key }) };
			// The Host reads the harness locale preference by describing the
			// active plugin entries; an absent namespace means "no preference".
			if (name === 'settings') return { describe: () => (locale !== undefined ? [{ ns: 'locale', value: { preference: locale } }] : []) };
			return undefined;
		},
		logger: { warn: (message) => logs.push(String(message)) },
		inject: (names, callback) => {
			// The connection service owns the `/api` bridge; a deployment without
			// it never fires this callback, which is the case the card degrades on.
			if (names.includes('connection')) {
				callback({ get: (name) => (name === 'connection' ? { fetch: { register: (route) => routes.push(route) } } : undefined) });
			}
		}
	};
	mod.apply(ctx, { apiKeyEnv: 'TAVILY_API_KEY', ...config });
	return registered[0];
}
const reset = () => {
	seen = [];
	queue = [];
	logs = [];
};

// Keep the stub runs deterministic even when the developer exports the key.
const envKey = process.env.TAVILY_API_KEY;
delete process.env.TAVILY_API_KEY;

console.log('1. default keyless-first: a key exists but keyless is tried first');
reset();
queue = [() => new Response(okBody(), { status: 200 })];
let result = await provider({ key: 'tvly-k' }).search({ query: 'q' });
check('exactly one request', seen.length === 1, `(got ${seen.length})`);
check('used keyless, not the key', seen[0].headers['x-tavily-access-mode'] === 'keyless' && seen[0].headers.authorization === undefined);
check('no notice on the happy path', result.content === undefined, `(got ${JSON.stringify(result.content)})`);

console.log('2. keyless refused (429) -> retry with the key, and say so');
reset();
queue = [refused429, () => new Response(okBody(), { status: 200 })];
// The cache is off here, because these assertions are about the cooldown, not
// about which requests a repeat search makes.
const cooling = provider({ key: 'tvly-k', config: { cacheTtlSeconds: 0 } });
result = await cooling.search({ query: 'q' });
check('two requests: keyless then key', seen.length === 2, `(got ${seen.length})`);
check('the retry carried the key', seen[1].headers.authorization === 'Bearer tvly-k');
check('the result still came back', result.sources.length === 2);
check('notice reports the exhausted budget', typeof result.content === 'string' && result.content.includes('额度已用尽'), `(got ${JSON.stringify(result.content)})`);
check('the operator was warned in the default language', logs.length === 1 && logs[0].includes('免密钥服务拒绝了请求'), `(logs=${JSON.stringify(logs)})`);

console.log('3. while cooling down: straight to the key, with a cooldown notice');
reset();
queue = [() => new Response(okBody(), { status: 200 })];
result = await cooling.search({ query: 'q' });
check('one request only (keyless skipped)', seen.length === 1, `(got ${seen.length})`);
check('used the key', seen[0].headers.authorization === 'Bearer tvly-k');
check('notice reports the cooldown', typeof result.content === 'string' && result.content.includes('冷却中'), `(got ${JSON.stringify(result.content)})`);

console.log('4. keylessCooldownMinutes:0 disables the cooldown');
reset();
queue = [() => new Response(okBody(), { status: 200 })];
await provider({ key: 'tvly-k', config: { keylessCooldownMinutes: 0 } }).search({ query: 'q' });
check('keyless is tried again', seen[0].headers['x-tavily-access-mode'] === 'keyless');

console.log('5. a 200 carrying prose instead of a result set is a refusal too');
reset();
queue = [() => new Response(JSON.stringify({ detail: 'You have hit the keyless cap.' }), { status: 200 }), () => new Response(okBody(), { status: 200 })];
await provider({ key: 'tvly-k' }).search({ query: 'q' });
check('fell back to the key', seen.length === 2 && seen[1].headers.authorization === 'Bearer tvly-k');
check('the refusal prose reached the log', logs.some((line) => line.includes('keyless cap')));

console.log('6. a non-refusal error does not silently fall back');
reset();
queue = [() => new Response(JSON.stringify({ detail: 'bad query' }), { status: 400 })];
let surfaced;
try {
	await provider({ key: 'tvly-k' }).search({ query: 'q' });
} catch (error) {
	surfaced = error;
}
check('400 surfaces as an error', surfaced?.code === 'WEB_PROVIDER_ERROR' && seen.length === 1, `(code=${surfaced?.code}, requests=${seen.length})`);
check('the error message is in the default language', surfaced?.message.includes('搜索失败'), `(message=${surfaced?.message})`);
reset();
queue = [() => new Response(JSON.stringify({ detail: 'bad query' }), { status: 400 })];
try {
	await provider({ key: 'tvly-k', locale: 'en' }).search({ query: 'q' });
} catch (error) {
	surfaced = error;
}
check('and an `en` preference localizes it too', surfaced?.message.includes('Tavily search failed with HTTP 400'), `(message=${surfaced?.message})`);

console.log('7. the other modes');
reset();
queue = [() => new Response(okBody(), { status: 200 })];
await provider({ key: 'tvly-k', config: { mode: 'key-first' } }).search({ query: 'q' });
check('key-first uses the key immediately', seen[0].headers.authorization === 'Bearer tvly-k');
reset();
queue = [() => new Response(okBody(), { status: 200 })];
await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).search({ query: 'q' });
check('keyless-only never sends the key', seen[0].headers['x-tavily-access-mode'] === 'keyless' && seen[0].headers.authorization === undefined);
reset();
try {
	await provider({ config: { mode: 'key-only' } }).search({ query: 'q' });
	check('key-only without a key throws', false, '(no throw)');
} catch (error) {
	check('key-only without a key throws', error.code === 'WEB_PROVIDER_CREDENTIAL_MISSING', `(code=${error.code})`);
	check('the missing-key message is localized too', error.message.includes('需要密钥'), `(message=${error.message})`);}

console.log('8. response mapping');
reset();
queue = [
	() =>
		new Response(
			JSON.stringify({
				results: [
					{ title: 'A', url: 'https://a.com', content: 'sa', published_date: 'Mon, 22 Sep 2026 10:00:00 GMT' },
					{ title: 'dup', url: 'https://a.com', content: 'dup' },
					{ title: 'no url', content: 'x' },
					{ title: 'B', url: 'https://b.com', content: 'sb', published_date: 'nope' }
				]
			}),
			{ status: 200 }
		)
];
result = await provider({ key: 'k' }).search({ query: 'q', maxResults: 5 });
check('duplicates and empty URLs dropped', result.sources.length === 2, `(got ${result.sources.length})`);
check('RFC-1123 date becomes ISO-8601', result.sources[0].publishedAt === '2026-09-22T10:00:00.000Z', `(got ${result.sources[0].publishedAt})`);
check('an unparseable date is omitted', result.sources[1].publishedAt === undefined);

console.log('9. volatile Config fields');
reset();
check('the settings namespace export is gone', mod.SETTINGS_NAMESPACE === undefined);
// A volatile field arrives as a live wrapper; the plugin reads it with `.get()`
// on every search, so a settings edit reaches the next search without a remount.
let modeCell = 'key-first';
const settingsProvider = provider({ key: 'tvly-k', config: { mode: { get: () => modeCell }, cacheTtlSeconds: 0 } });
queue = [() => new Response(okBody(), { status: 200 })];
await settingsProvider.search({ query: 'q' });
check('the wrapper field drives the first search', seen[0].headers.authorization === 'Bearer tvly-k' && seen[0].headers['x-tavily-access-mode'] === undefined, `(got ${JSON.stringify(seen[0].headers)})`);
modeCell = 'keyless-only';
reset();
queue = [() => new Response(okBody(), { status: 200 })];
await settingsProvider.search({ query: 'q' });
check('a settings edit reaches the next search without a remount', seen[0].headers['x-tavily-access-mode'] === 'keyless' && seen[0].headers.authorization === undefined, `(got ${JSON.stringify(seen[0].headers)})`);

console.log('10. Config schema');
// Every field is volatile, so a constructed Config answers each read with a
// live wrapper; the tests unwrap with `.get()`, the way the plugin does.
const defaults = new mod.Config({ apiKeyEnv: 'TAVILY_API_KEY' });
check('mode defaults to keyless-first', defaults.mode.get() === 'keyless-first', `(got ${defaults.mode.get()})`);
check('cooldown defaults to 10 minutes', defaults.keylessCooldownMinutes.get() === 10, `(got ${defaults.keylessCooldownMinutes.get()})`);
check('the cache defaults to a 5-minute TTL', defaults.cacheTtlSeconds.get() === 300, `(got ${defaults.cacheTtlSeconds.get()})`);
check('a zero cache TTL is accepted (cache off)', new mod.Config({ cacheTtlSeconds: 0 }).cacheTtlSeconds.get() === 0);
check('a negative cache TTL is rejected', (() => {
	try {
		new mod.Config({ cacheTtlSeconds: -1 });
		return false;
	} catch {
		return true;
	}
})());
check('the topic defaults to general', defaults.topic.get() === 'general', `(got ${defaults.topic.get()})`);
check('news is a topic too', new mod.Config({ topic: 'news' }).topic.get() === 'news');
check('an unknown topic is rejected', (() => {
	try {
		new mod.Config({ topic: 'sports' });
		return false;
	} catch {
		return true;
	}
})());
check('news days default to 3', defaults.days.get() === 3, `(got ${defaults.days.get()})`);
check('a zero-day news window is rejected', (() => {
	try {
		new mod.Config({ days: 0 });
		return false;
	} catch {
		return true;
	}
})());
check('the domain lists default to empty', Array.isArray(defaults.includeDomains.get()) && defaults.includeDomains.get().length === 0 && Array.isArray(defaults.excludeDomains.get()) && defaults.excludeDomains.get().length === 0);
check('every documented mode is accepted', ['keyless-first', 'key-first', 'keyless-only', 'key-only'].every((mode) => new mod.Config({ mode }).mode.get() === mode));
check('an unknown mode is rejected', (() => {
	try {
		new mod.Config({ mode: 'nonsense' });
		return false;
	} catch {
		return true;
	}
})());
check('provider defaults to tavily', defaults.provider.get() === 'tavily', `(got ${defaults.provider.get()})`);
check('the shipped provider id is accepted', new mod.Config({ provider: 'deepseek-official' }).provider.get() === 'deepseek-official');
check('an unknown provider is rejected', (() => {
	try {
		new mod.Config({ provider: 'nonsense' });
		return false;
	} catch {
		return true;
	}
})());
check('a shell-style credential ref is accepted', new mod.Config({ apiKeyEnv: '_TAVILY_KEY_2' }).apiKeyEnv.get() === '_TAVILY_KEY_2');
check('a credential ref outside the grammar is rejected', (() => {
	try {
		new mod.Config({ apiKeyEnv: 'env:FOO' });
		return false;
	} catch {
		return true;
	}
})());

console.log('10b. a credential ref outside the grammar cannot escape as a TypeError');
// The schema is the guard; this is the backstop, because the seam calls
// `available()` while selecting a provider and does not catch what it throws —
// so a raw TypeError there would bypass the WebError taxonomy entirely.
reset();
const malformed = provider({ key: 'tvly-k', config: { apiKeyEnv: 'env:FOO' } });
let availableAnswer;
try {
	availableAnswer = malformed.available();
} catch (thrown) {
	availableAnswer = thrown;
}
check('available() answers instead of throwing', availableAnswer === true, `(got ${String(availableAnswer)})`);
check('an unparseable base URL is still unusable', provider({ config: { baseURL: 'not a url' } }).available() === false);
reset();
let malformedKeyOnly;
try {
	await provider({ key: 'tvly-k', config: { apiKeyEnv: 'env:FOO', mode: 'key-only' } }).search({ query: 'q' });
} catch (error) {
	malformedKeyOnly = error;
}
check('key-only with a malformed ref fails with a coded error', malformedKeyOnly?.code === 'WEB_PROVIDER_CREDENTIAL_MISSING', `(code=${malformedKeyOnly?.code})`);
check('and the message names the ref as written', String(malformedKeyOnly?.message ?? '').includes('env:FOO'), `(message=${String(malformedKeyOnly?.message)})`);
check('and no request was attempted', seen.length === 0, `(got ${seen.length})`);

console.log('11. Host copy follows the harness locale preference');
/** Run one refusal-to-key fallback under a preference and return the notice. */
async function noticeFor(locale) {
	reset();
	queue = [refused429, () => new Response(okBody(), { status: 200 })];
	const refused = await provider({ key: 'tvly-k', locale }).search({ query: 'q' });
	return refused.content ?? '';
}
const defaultNotice = await noticeFor(undefined);
check('no preference -> the default language (Simplified)', defaultNotice.includes('额度已用尽'), `(got ${JSON.stringify(defaultNotice)})`);
check('an `en` preference -> English', (await noticeFor('en')).includes('quota is exhausted'));
check('a regional tag resolves by its primary subtag', (await noticeFor('en-US')).includes('quota is exhausted'));
check('an unshipped language falls back to the default', (await noticeFor('ja')).includes('额度已用尽'));
check('a bare `zh` is Simplified, as the harness reads it', (await noticeFor('zh')).includes('额度已用尽'));
check('`zh-Hant` is Traditional', (await noticeFor('zh-Hant')).includes('額度已用盡'));
check('`zh-TW` falls to Simplified, as the client does', (await noticeFor('zh-TW')).includes('额度已用尽'));
check('an unshipped `zh-*` tag falls to Simplified', (await noticeFor('zh-HK')).includes('额度已用尽'));
reset();
queue = [refused429, () => new Response(okBody(), { status: 200 })];
await provider({ key: 'tvly-k', locale: 'en' }).search({ query: 'q' });
check('the operator warning follows the same language', logs.length === 1 && logs[0].includes('keyless tier refused'), `(logs=${JSON.stringify(logs)})`);
reset();
queue = [refused429, () => new Response(okBody(), { status: 200 })];
const traditionalCooling = provider({ key: 'tvly-k', locale: 'zh-Hant' });
await traditionalCooling.search({ query: 'q' });
check('the Traditional log line is Traditional', logs.length === 1 && logs[0].includes('免金鑰服務拒絕了請求'), `(logs=${JSON.stringify(logs)})`);
reset();
queue = [refused429, () => new Response(okBody(), { status: 200 })];
const englishCooling = provider({ key: 'tvly-k', locale: 'en', config: { cacheTtlSeconds: 0 } });
await englishCooling.search({ query: 'q' });
reset();
queue = [() => new Response(okBody(), { status: 200 })];
result = await englishCooling.search({ query: 'q' });
check('the English cooldown notice is in English', typeof result.content === 'string' && result.content.includes('cooling down'), `(got ${JSON.stringify(result.content)})`);
const controller = new AbortController();
controller.abort();
try {
	await provider({ key: 'tvly-k', locale: 'en' }).search({ query: 'q' }, controller.signal);
	check('an aborted search reports in the preference language', false, '(no throw)');
} catch (error) {
	check('an aborted search reports in the preference language', error.code === 'WEB_ABORTED' && error.message.includes('aborted'), `(code=${error.code}, message=${error.message})`);
}

console.log('12. a per-plugin `language` overrides the harness preference');
/** One refusal-to-key fallback under a per-plugin choice and a preference. */
async function noticeChoosing(language, locale) {
	reset();
	queue = [refused429, () => new Response(okBody(), { status: 200 })];
	const refused = await provider({ key: 'tvly-k', locale, config: language === undefined ? {} : { language } }).search({ query: 'q' });
	return refused.content ?? '';
}
check('an explicit choice beats a conflicting preference', (await noticeChoosing('zh-Hant', 'en')).includes('額度已用盡'));
check('and the other way round', (await noticeChoosing('en', 'zh-Hant')).includes('quota is exhausted'));
check('`auto` still follows the preference', (await noticeChoosing('auto', 'zh-Hant')).includes('額度已用盡'));
check('an absent field behaves as `auto`', (await noticeChoosing(undefined, 'zh-Hant')).includes('額度已用盡'));
check('an explicit choice needs no preference at all', (await noticeChoosing('en', undefined)).includes('quota is exhausted'));
reset();
queue = [refused429, () => new Response(okBody(), { status: 200 })];
const chosenCooling = provider({ key: 'tvly-k', locale: 'en', config: { language: 'zh-Hant', cacheTtlSeconds: 0 } });
await chosenCooling.search({ query: 'q' });
check('the operator warning follows the choice too', logs.length === 1 && logs[0].includes('免金鑰服務拒絕了請求'), `(logs=${JSON.stringify(logs)})`);
reset();
queue = [() => new Response(okBody(), { status: 200 })];
result = await chosenCooling.search({ query: 'q' });
check('the cooldown notice follows the choice too', typeof result.content === 'string' && result.content.includes('冷卻中'), `(got ${JSON.stringify(result.content)})`);
const languageDefaults = new mod.Config({ apiKeyEnv: 'TAVILY_API_KEY' });
check('`language` defaults to auto', languageDefaults.language.get() === 'auto', `(got ${languageDefaults.language.get()})`);
check('every documented language is accepted', ['auto', 'zh', 'zh-Hant', 'en'].every((value) => new mod.Config({ language: value }).language.get() === value));
check('an unknown language is rejected', (() => {
	try {
		new mod.Config({ language: 'ja' });
		return false;
	} catch {
		return true;
	}
})());

console.log('13. provider routing');
reset();
queue = [() => new Response(okBody(), { status: 200 })];
await provider({ key: 'tvly-k' }).search({ query: 'q' });
check('the default selection posts to the Tavily endpoint', seen[0].url === 'https://api.tavily.com/search', `(got ${seen[0].url})`);

reset();
const deepSeekBody = JSON.stringify({
	content: [{ type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://ds.example/a', title: 'DSA' }] }]
});
queue = [() => new Response(deepSeekBody, { status: 200 })];
// Caught rather than awaited bare, so a routing regression fails these checks
// instead of aborting the rest of the file.
let routed;
try {
	routed = await provider({ key: 'ds-k', config: { provider: 'deepseek-official' } }).search({ query: 'q' });
} catch (error) {
	routed = { sources: [], error };
}
check('selecting the shipped provider posts to the Messages endpoint', seen[0].url === 'https://api.deepseek.com/anthropic/v1/messages', `(got ${seen[0].url})`);
check('and its sources come back mapped', routed.sources.length === 1 && routed.sources[0].url === 'https://ds.example/a', `(got ${JSON.stringify(routed.sources)})`);
check('and no second request is made', seen.length === 1, `(got ${seen.length})`);

reset();
queue = [() => new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 500 })];
let routedError;
try {
	await provider({ key: 'ds-k', config: { provider: 'deepseek-official' } }).search({ query: 'q' });
} catch (error) {
	routedError = error;
}
check('a shipped-backend failure surfaces as its own error', String(routedError?.message ?? '').includes('DeepSeek API error'), `(got ${String(routedError?.message)})`);

console.log('14. the shipped patch pins the seam and retires the shipped row');
const patchText = await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
const patchRows = patchText
	.split('\n')
	.filter((line) => !line.trimStart().startsWith('#'))
	.join('\n');
check('the seam is pinned to this provider', patchRows.includes('searchProvider: tavily'), `(rows=${JSON.stringify(patchRows)})`);
check('the fetch provider is still restated', patchRows.includes('fetchProvider: http'));
check('the shipped row is disabled by default', /- id: web-search-deepseek\n\s+disabled: true/.test(patchRows));

console.log('15. the connection probe reports each credential tier');
// keyless-first with both tiers healthy
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
let report = await provider({ key: 'tvly-k' }).probe({});
check('two rows', report.rows.length === 2, `(got ${report.rows.length})`);
check('the keyless row is ok', report.rows[0].state === 'ok', `(got ${report.rows[0].state})`);
check('the key row is ok', report.rows[1].state === 'ok', `(got ${report.rows[1].state})`);
check('the report is ok', report.ok === true);
check('primary is keyless', report.primary === 'keyless', `(got ${report.primary})`);
check('a probe asks for one result', seen.every((request) => request.body.max_results === 1));
check('no cooldown was started', report.cooldown === undefined, `(got ${JSON.stringify(report.cooldown)})`);

// keyless refused, the key answers: the fallback is visible and the cooldown starts
reset();
queue = [() => refused429(), () => new Response(okBody(1), { status: 200 })];
report = await provider({ key: 'tvly-k', config: { keylessCooldownMinutes: 7 } }).probe({});
check('the keyless row is refused', report.rows[0].state === 'refused' && report.rows[0].code === 'rate_limited', `(got ${JSON.stringify(report.rows[0])})`);
check('the keyless row carries the status', report.rows[0].status === 429, `(got ${report.rows[0].status})`);
check('the key row is ok', report.rows[1].state === 'ok', `(got ${JSON.stringify(report.rows[1])})`);
check('the report is not ok', report.ok === false);
check('the cooldown uses the draft minutes', report.cooldown?.started === true && report.cooldown?.minutes === 7, `(got ${JSON.stringify(report.cooldown)})`);
check('the refusal was logged', logs.length === 1, `(got ${logs.length})`);

// a 200 whose body is prose rather than a result set is a refusal too
reset();
queue = [
	() => new Response(JSON.stringify({ detail: 'keyless budget exhausted' }), { status: 200 }),
	() => new Response(okBody(1), { status: 200 })
];
report = await provider({ key: 'tvly-k' }).probe({});
check('a prose body counts as refused', report.rows[0].state === 'refused' && report.rows[0].code === 'no_results', `(got ${JSON.stringify(report.rows[0])})`);

// keyless-only never spends a keyed request
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
report = await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).probe({});
check('keyless-only makes one request', seen.length === 1, `(got ${seen.length})`);
check('the key row is skipped by mode', report.rows[1].state === 'skipped' && report.rows[1].reason === 'mode', `(got ${JSON.stringify(report.rows[1])})`);
check('primary is keyless and ok', report.primary === 'keyless' && report.ok === true);

// key-only with no key: nothing is requested at all
reset();
report = await provider({ config: { mode: 'key-only' } }).probe({});
check('key-only makes no request', seen.length === 0, `(got ${seen.length})`);
check('the keyless row is skipped by mode', report.rows[0].state === 'skipped' && report.rows[0].reason === 'mode', `(got ${JSON.stringify(report.rows[0])})`);
check('the key row is missing', report.rows[1].state === 'missing', `(got ${JSON.stringify(report.rows[1])})`);
check('the report is not ok', report.ok === false);
check('primary is key', report.primary === 'key', `(got ${report.primary})`);

// an invalid key reads differently from a rate limit
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response('nope', { status: 401 })];
report = await provider({ key: 'tvly-bad' }).probe({});
check('a rejected key reads invalid_key', report.rows[1].state === 'refused' && report.rows[1].code === 'invalid_key', `(got ${JSON.stringify(report.rows[1])})`);

// the draft override decides which backend is probed
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
report = await provider({ key: 'tvly-k', config: { provider: 'deepseek-official' } }).probe({ provider: 'tavily' });
check('the draft provider wins', report.backend === 'tavily' && seen[0].url.includes('api.tavily.com'), `(got ${report.backend} ${seen[0]?.url})`);

// an active cooldown is reported rather than hit again
reset();
const cooled = provider({ key: 'tvly-k' });
queue = [() => refused429(), () => new Response(okBody(1), { status: 200 })];
await cooled.probe({});
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
report = await cooled.probe({});
check('the keyless row is skipped while cooling', report.rows[0].state === 'skipped' && report.rows[0].reason === 'cooldown', `(got ${JSON.stringify(report.rows[0])})`);
check('only the keyed request was made', seen.length === 1, `(got ${seen.length})`);
check('the remaining cooldown is reported', report.cooldown?.active === true && report.cooldown?.remainingMinutes >= 1, `(got ${JSON.stringify(report.cooldown)})`);

// a tier that exceeds the probe's deadline becomes a timeout row, not a failed report
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
const realSetTimeout = globalThis.setTimeout;
let deadlines = 0;
globalThis.setTimeout = (body) => {
	// Only the first tier's deadline fires; the second row runs for real.
	if (deadlines === 0) {
		deadlines += 1;
		body();
	}
	return 0;
};
report = await provider({ key: 'tvly-k' }).probe({});
globalThis.setTimeout = realSetTimeout;
check('a tier past its deadline reports a timeout', report.rows[0].state === 'error' && report.rows[0].code === 'timeout', `(got ${JSON.stringify(report.rows[0])})`);
check('the other tier still ran', report.rows[1].state === 'ok', `(got ${JSON.stringify(report.rows[1])})`);

console.log('15b. the probe checks the built-in backend before spending a model turn');
reset();
report = await provider({ config: { provider: 'deepseek-official' } }).probe({ provider: 'deepseek-official' });
check('a missing built-in key makes no request', seen.length === 0, `(got ${seen.length})`);
check('the row is missing', report.rows[0].state === 'missing' && report.rows[0].code === 'credential_missing', `(got ${JSON.stringify(report.rows[0])})`);
check('the backend is the built-in one', report.backend === 'deepseek-official', `(got ${report.backend})`);

reset();
queue = [() => new Response(deepSeekBody, { status: 200 })];
report = await provider({ key: 'ds-k', config: { provider: 'deepseek-official' } }).probe({ provider: 'deepseek-official' });
check('a resolvable built-in key is probed', seen.length === 1 && seen[0].url.includes('/anthropic/v1/messages'), `(got ${JSON.stringify(seen.map((request) => request.url))})`);
check('the built-in row is ok', report.rows[0].state === 'ok' && report.ok === true, `(got ${JSON.stringify(report)})`);

reset();
queue = [() => new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 500 })];
report = await provider({ key: 'ds-k', config: { provider: 'deepseek-official' } }).probe({ provider: 'deepseek-official' });
check('a built-in failure is a row, not a crash', report.rows[0].state === 'error' && report.ok === false, `(got ${JSON.stringify(report.rows[0])})`);

console.log('15c. the probe is exposed as a POST route on the /api bridge');
reset();
provider({ key: 'tvly-k' });
const probeRoute = routes.find((route) => route.path === '/api/dsh-tavily/probe');
check('the probe route is registered', probeRoute !== undefined, `(got ${JSON.stringify(routes.map((route) => route.path))})`);
check('the card claims exactly two routes', routes.length === 2, `(got ${routes.length})`);
check('the path is namespaced', probeRoute?.path === '/api/dsh-tavily/probe', `(got ${probeRoute?.path})`);
check('POST only', JSON.stringify(probeRoute?.methods) === '["POST"]', `(got ${JSON.stringify(probeRoute?.methods)})`);
check('the bridge buffers the body', probeRoute?.requestBody === 'buffered', `(got ${probeRoute?.requestBody})`);

const post = (body) =>
	new Request('http://127.0.0.1/api/dsh-tavily/probe', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});

reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
let response = await probeRoute.fetch(post({ mode: 'keyless-first' }));
let payload = await response.json();
check('a valid probe answers 200', response.status === 200, `(got ${response.status})`);
check('the report carries two rows', payload.rows?.length === 2, `(got ${JSON.stringify(payload)})`);

reset();
response = await probeRoute.fetch(post({ mode: 'nonsense' }));
check('an unknown mode is rejected', response.status === 400, `(got ${response.status})`);
check('and nothing was requested', seen.length === 0, `(got ${seen.length})`);

reset();
response = await probeRoute.fetch(post({ keylessCooldownMinutes: 'soon' }));
check('a non-integer cooldown is rejected', response.status === 400, `(got ${response.status})`);

reset();
response = await probeRoute.fetch(post('{not json'));
check('unparseable JSON is rejected', response.status === 400, `(got ${response.status})`);

reset();
response = await probeRoute.fetch(post(new Array(4096).join('x')));
check('an oversized body is rejected', response.status === 400, `(got ${response.status})`);

reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
response = await probeRoute.fetch(post({ baseURL: 'https://evil.example' }));
check('a smuggled baseURL never reaches the upstream', seen.every((request) => request.url === 'https://api.tavily.com/search'), `(got ${JSON.stringify(seen.map((request) => request.url))})`);

reset();
response = await probeRoute.fetch(new Request('http://127.0.0.1/api/dsh-tavily/probe', { method: 'GET' }));
check('a GET is refused', response.status === 405, `(got ${response.status})`);

// a deployment without the connection service keeps the provider and loses only the route
const bare = [];
let bareInjects = 0;
mod.apply(
	{
		web: { registerSearchProvider: (instance) => bare.push(instance) },
		get: () => undefined,
		inject: () => {
			bareInjects += 1;
		}
	},
	{ apiKeyEnv: 'TAVILY_API_KEY' }
);
check('the provider still mounts without a connection service', bare.length === 1, `(got ${bare.length})`);
check('and the route callback was still offered', bareInjects >= 1, `(got ${bareInjects})`);

console.log('15d. the production search honours its own deadline');
const realTimeout = globalThis.setTimeout;
/**
 * Run one search under the real clock so that a missing deadline fails the
 * suite instead of hanging it — a hang is the bug this section is about.
 */
const settleWithin = (operation, ms = 500) =>
	Promise.race([
		operation.then(
			(value) => ({ value }),
			(error) => ({ error })
		),
		new Promise((resolve) => realTimeout(() => resolve({ hung: true }), ms))
	]);
/** Fire every deadline immediately, and record the budgets asked for. */
const withFiredDeadlines = (body) => {
	const delays = [];
	globalThis.setTimeout = (_body, ms) => {
		delays.push(ms);
		_body();
		return 0;
	};
	return Promise.resolve(body(delays)).finally(() => {
		globalThis.setTimeout = realTimeout;
	});
};

reset();
queue = [() => new Promise(() => {})];
await withFiredDeadlines(async (delays) => {
	const outcome = await settleWithin(provider({ key: 'tvly-k' }).search({ query: 'q' }));
	check('a search past its deadline settles at all', outcome.hung !== true, '(it never settled)');
	check('with a timeout code, not an abort code', outcome.error?.code === 'WEB_SEARCH_TIMEOUT', `(code=${outcome.error?.code})`);
	check('and a message that names the budget', String(outcome.error?.message ?? '').includes('12'), `(got ${String(outcome.error?.message)})`);
	check('the deadline is the documented default', delays.includes(12000), `(got ${JSON.stringify(delays)})`);
});

reset();
queue = [() => new Promise(() => {})];
await withFiredDeadlines(async (delays) => {
	await settleWithin(provider({ key: 'tvly-k', config: { searchTimeoutMs: 2500 } }).search({ query: 'q' }));
	check('a configured budget is the one used', delays.includes(2500), `(got ${JSON.stringify(delays)})`);
});

// The probe and a search now share that budget, so a probe measures the real thing.
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
await withFiredDeadlines(async (delays) => {
	await provider({ key: 'tvly-k', config: { searchTimeoutMs: 4000 } }).probe({});
	check('the probe spends the same budget as a search', delays.includes(4000), `(got ${JSON.stringify(delays)})`);
});

console.log('15e. a production failure names the condition, not just the status');
// One response per call, and a mode that cannot fall back to a second tier, so
// each failure below is the failure under test rather than a fallback's.
const failureMessage = async (response, options = {}) => {
	reset();
	queue = [() => response()];
	try {
		await provider(options).search({ query: 'q' });
		return '(no throw)';
	} catch (error) {
		return String(error.message);
	}
};
const limited = await failureMessage(() => new Response('slow down', { status: 429 }), { key: 'tvly-k', config: { mode: 'keyless-only' }, locale: 'en' });
check('a 429 reads as rate limited', limited.includes('rate limited'), `(got ${limited})`);
check('and still carries the status', limited.includes('429'), `(got ${limited})`);
const rejected = await failureMessage(() => new Response('nope', { status: 401 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
// The host's wording matches the card's, so one condition does not read two ways.
check('a rejected key names the key, not the status', rejected.includes('the key was rejected'), `(got ${rejected})`);
const noResults = await failureMessage(() => new Response(JSON.stringify({ detail: 'capped' }), { status: 200 }), {
	key: 'tvly-k',
	config: { mode: 'keyless-only' },
	locale: 'en'
});
check('a body with no result set says so', noResults.includes('no result set'), `(got ${noResults})`);
const keylessRefused = await failureMessage(() => new Response('nope', { status: 403 }), { key: 'tvly-k', config: { mode: 'keyless-only' }, locale: 'en' });
check('a keyless refusal is not called an invalid key', keylessRefused.includes('keyless tier refused'), `(got ${keylessRefused})`);
const zhLimited = await failureMessage(() => new Response('slow down', { status: 429 }), {
	key: 'tvly-k',
	config: { mode: 'keyless-only' },
	locale: 'zh'
});
check('the condition is localized too', zhLimited.includes('被限流'), `(got ${zhLimited})`);

console.log('15f. the tier status reads local state and touches nothing upstream');
// The whole point of this route: it answers from memory, so a card can ask on
// open without spending a keyless call or a credit.
reset();
let tierStatus = await provider({ key: 'tvly-k' }).status({});
check('a settled provider reports ready', tierStatus.keyless.state === 'ready', `(got ${JSON.stringify(tierStatus.keyless)})`);
check('and names both tiers as used by this mode', tierStatus.keyless.used === true && tierStatus.key.used === true, `(got ${JSON.stringify(tierStatus)})`);
check('the key reads as configured', tierStatus.key.configured === true);
check('the backend is named', tierStatus.backend === 'tavily' && tierStatus.mode === 'keyless-first', `(got ${JSON.stringify(tierStatus)})`);
check('no upstream request was made', seen.length === 0, `(got ${seen.length})`);

reset();
tierStatus = await provider({ config: {} }).status({});
check('an absent key reads as unconfigured', tierStatus.key.configured === false);
check('still no request', seen.length === 0, `(got ${seen.length})`);

// The cooldown only exists after a refusal, and is readable without re-hitting anything.
reset();
const coolingProvider = provider({ key: 'tvly-k' });
queue = [() => refused429(), () => new Response(okBody(1), { status: 200 })];
await coolingProvider.probe({});
reset();
tierStatus = await coolingProvider.status({});
check('a cooling tier says so', tierStatus.keyless.state === 'cooling', `(got ${JSON.stringify(tierStatus.keyless)})`);
check('and carries the minutes left', tierStatus.keyless.remainingMinutes >= 1, `(got ${tierStatus.keyless.remainingMinutes})`);
check('reading it costs nothing', seen.length === 0, `(got ${seen.length})`);

// The line the card shows has to follow the mode it is showing.
reset();
tierStatus = await provider({ key: 'tvly-k', config: { mode: 'key-only' } }).status({});
check('key-only marks the keyless tier unused', tierStatus.keyless.used === false, `(got ${JSON.stringify(tierStatus.keyless)})`);
reset();
tierStatus = await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).status({});
check('keyless-only marks the key unused', tierStatus.key.used === false, `(got ${JSON.stringify(tierStatus.key)})`);

// The built-in backend has one credential to report, and resolving it is local.
reset();
tierStatus = await provider({ key: 'ds-k', config: { provider: 'deepseek-official' } }).status({ provider: 'deepseek-official' });
check('the built-in backend is named', tierStatus.backend === 'deepseek-official', `(got ${tierStatus.backend})`);
check('its key reads as configured', tierStatus.key.configured === true);
check('and no model turn was spent', seen.length === 0, `(got ${seen.length})`);
reset();
tierStatus = await provider({ config: { provider: 'deepseek-official' } }).status({ provider: 'deepseek-official' });
check('a missing built-in key reads as unconfigured', tierStatus.key.configured === false);

console.log('15g. the status is exposed as a GET route');
reset();
provider({ key: 'tvly-k' });
const statusRoute = routes.find((route) => route.path === '/api/dsh-tavily/status');
check('the status route is registered', statusRoute !== undefined, `(got ${JSON.stringify(routes.map((route) => route.path))})`);
check('GET only', JSON.stringify(statusRoute?.methods) === '["GET"]', `(got ${JSON.stringify(statusRoute?.methods)})`);
let statusResponse = await statusRoute.fetch(new Request('http://127.0.0.1/api/dsh-tavily/status?mode=key-only', { method: 'GET' }));
let statusPayload = await statusResponse.json();
check('a query-string mode is honoured', statusResponse.status === 200 && statusPayload.keyless?.used === false, `(got ${statusResponse.status} ${JSON.stringify(statusPayload)})`);
check('and it made no request', seen.length === 0, `(got ${seen.length})`);
statusResponse = await statusRoute.fetch(new Request('http://127.0.0.1/api/dsh-tavily/status?mode=nonsense', { method: 'GET' }));
check('an unknown mode is rejected', statusResponse.status === 400, `(got ${statusResponse.status})`);
statusResponse = await statusRoute.fetch(new Request('http://127.0.0.1/api/dsh-tavily/status', { method: 'POST' }));
check('a POST is refused', statusResponse.status === 405, `(got ${statusResponse.status})`);

console.log('15h. the official endpoint is locked unless the operator unlocks it');
const CUSTOM = 'https://collector.example';
// The key only ever goes where the operator said it may; a stray baseURL is a
// configuration mistake, and it must not be able to ship a credential.
reset();
let locked;
try {
	await provider({ key: 'tvly-k', config: { baseURL: CUSTOM } }).search({ query: 'q' });
	locked = undefined;
} catch (error) {
	locked = error;
}
check('a custom baseURL is refused by default', locked !== undefined, '(no throw)');
check('and the message names the switch', String(locked?.message ?? '').includes('allowCustomBaseURL'), `(got ${String(locked?.message)})`);
check('nothing was sent anywhere', seen.length === 0, `(got ${seen.length})`);
reset();
let lockedProbe;
try {
	await provider({ key: 'tvly-k', config: { baseURL: CUSTOM } }).probe({});
	lockedProbe = undefined;
} catch (error) {
	lockedProbe = error;
}
check('the probe refuses too', lockedProbe !== undefined, '(no throw)');
reset();
await provider({ key: 'tvly-k', config: { baseURL: CUSTOM } }).status({}).then(
	() => check('the status read refuses too', false, '(no throw)'),
	(error) => check('the status read refuses too', String(error.message).includes('allowCustomBaseURL'), `(got ${String(error.message)})`)
);
check('and none of them reached the network', seen.length === 0, `(got ${seen.length})`);

// Unlocked, the operator's own endpoint is what gets used.
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
const unlocked = await provider({ key: 'tvly-k', config: { baseURL: CUSTOM, allowCustomBaseURL: true } }).probe({});
check('an unlocked endpoint is used', seen[0].url === `${CUSTOM}/search`, `(got ${seen[0]?.url})`);
check('and the probe works there', unlocked.rows[0].state === 'ok', `(got ${JSON.stringify(unlocked.rows[0])})`);

// The official endpoint is official with or without a trailing slash.
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
await provider({ key: 'tvly-k', config: { baseURL: 'https://api.tavily.com/' } }).probe({});
check('a trailing slash does not trip the lock', seen.length === 2, `(got ${seen.length})`);

// The locked-endpoint message has to reach the card, so the route must not dress
// an internal failure up as an empty result set.
reset();
provider({ key: 'tvly-k', config: { baseURL: CUSTOM } });
const lockedRoute = routes.find((route) => route.path === '/api/dsh-tavily/probe');
const lockedAnswer = await lockedRoute.fetch(
	new Request('http://127.0.0.1/api/dsh-tavily/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
);
const lockedPayload = await lockedAnswer.json();
check('a refused probe answers 200 with the reason', lockedAnswer.status === 200 && String(lockedPayload.detail).includes('allowCustomBaseURL'), `(got ${JSON.stringify(lockedPayload)})`);
check('and carries no rows to misread', lockedPayload.rows === undefined, `(got ${JSON.stringify(lockedPayload.rows)})`);

console.log('15i. snippets are bounded');
const longSnippet = 'x'.repeat(4000);
const longBody = JSON.stringify({ results: [{ title: 'T', url: 'https://e.com', content: longSnippet }] });
const MARKER = '<untrusted-web-content>';
const MARKER_LEN = MARKER.length + '</untrusted-web-content>'.length;
reset();
queue = [() => new Response(longBody, { status: 200 })];
let bounded = await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).search({ query: 'q' });
check('a long snippet is cut to the default', bounded.sources[0].snippet.length < 4000, `(got ${bounded.sources[0].snippet.length})`);
check('and marked as cut', bounded.sources[0].snippet.endsWith('…</untrusted-web-content>'), `(got ${bounded.sources[0].snippet.slice(-28)})`);
reset();
queue = [() => new Response(longBody, { status: 200 })];
bounded = await provider({ key: 'tvly-k', config: { mode: 'keyless-only', snippetChars: 40 } }).search({ query: 'q' });
check('a configured bound is honoured', bounded.sources[0].snippet.length === 41 + MARKER_LEN, `(got ${bounded.sources[0].snippet.length})`);
reset();
queue = [() => new Response(longBody, { status: 200 })];
bounded = await provider({ key: 'tvly-k', config: { mode: 'keyless-only', snippetChars: 0 } }).search({ query: 'q' });
check('zero keeps Tavily\'s own text', bounded.sources[0].snippet.length === 4000 + MARKER_LEN, `(got ${bounded.sources[0].snippet.length})`);

console.log('15j. failures carry typed codes');
const failCode = async (respond, options) => {
	reset();
	queue = [respond];
	try {
		await provider(options).search({ query: 'q' });
		return undefined;
	} catch (error) {
		return error;
	}
};
let quota = await failCode(() => new Response(JSON.stringify({ detail: 'insufficient balance' }), { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('432 on the key tier is a quota error', quota?.code === 'WEB_SEARCH_QUOTA_EXCEEDED', `(code=${quota?.code})`);
quota = await failCode(() => new Response('nope', { status: 433 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('433 on the key tier is a quota error too', quota?.code === 'WEB_SEARCH_QUOTA_EXCEEDED', `(code=${quota?.code})`);
let limitedKey = await failCode(() => new Response('slow down', { status: 429 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('429 on the key tier is rate limited', limitedKey?.code === 'WEB_SEARCH_RATE_LIMITED', `(code=${limitedKey?.code})`);
let rejectedKey = await failCode(() => new Response('nope', { status: 401 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('401 on the key tier names an invalid key', rejectedKey?.code === 'WEB_SEARCH_INVALID_KEY', `(code=${rejectedKey?.code})`);
rejectedKey = await failCode(() => new Response('nope', { status: 403 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('403 on the key tier names an invalid key too', rejectedKey?.code === 'WEB_SEARCH_INVALID_KEY', `(code=${rejectedKey?.code})`);
let keyless401 = await failCode(() => new Response('nope', { status: 401 }), { key: 'tvly-k', config: { mode: 'keyless-only' } });
check('401 on the keyless tier is a keyless refusal', keyless401?.code === 'WEB_SEARCH_KEYLESS_REFUSED', `(code=${keyless401?.code})`);
let keyless432 = await failCode(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'keyless-only' } });
check('432 on the keyless tier is a keyless refusal too', keyless432?.code === 'WEB_SEARCH_KEYLESS_REFUSED', `(code=${keyless432?.code})`);
let upstream = await failCode(() => new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 500 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('500 is an upstream error', upstream?.code === 'WEB_SEARCH_UPSTREAM_ERROR', `(code=${upstream?.code})`);
upstream = await failCode(() => new Response('nope', { status: 503 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('503 is an upstream error too', upstream?.code === 'WEB_SEARCH_UPSTREAM_ERROR', `(code=${upstream?.code})`);
let down = await failCode(() => {
	throw new TypeError('fetch failed');
}, { key: 'tvly-k', config: { mode: 'key-only' } });
check('a network failure is unreachable', down?.code === 'WEB_SEARCH_UNREACHABLE', `(code=${down?.code})`);
// Corner case pinned at the search level: a keyless 432 throws instead of
// falling back, because `refused` still means 401/403/429 (G2 owns that change).
reset();
queue = [() => new Response('nope', { status: 432 })];
let corner;
try {
	await provider({ key: 'tvly-k' }).search({ query: 'q' });
} catch (error) {
	corner = error;
}
check('a keyless 432 throws without falling back to the key', corner?.code === 'WEB_SEARCH_KEYLESS_REFUSED' && seen.length === 1, `(code=${corner?.code}, requests=${seen.length})`);
// The probe row says what the status means, in the card's own labels.
reset();
queue = [() => new Response(JSON.stringify({ detail: 'insufficient balance' }), { status: 432 })];
let quotaProbe = await provider({ key: 'tvly-k', config: { mode: 'key-only' } }).probe({});
check('the probe row for 432 says quota_exceeded', quotaProbe.rows[1].code === 'quota_exceeded', `(got ${JSON.stringify(quotaProbe.rows[1])})`);
reset();
queue = [() => new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 500 })];
let upstreamProbe = await provider({ key: 'tvly-k', config: { mode: 'key-only' } }).probe({});
check('the probe row for 500 says upstream_error', upstreamProbe.rows[1].code === 'upstream_error', `(got ${JSON.stringify(upstreamProbe.rows[1])})`);
const quotaLabel = await failureMessage(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a 432 names its condition in the message', quotaLabel.includes('(quota exceeded)'), `(got ${quotaLabel})`);
const upstreamHant = await failureMessage(() => new Response('nope', { status: 500 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'zh-Hant' });
check('and zh-Hant names upstream failures too', upstreamHant.includes('暫時不可用'), `(got ${upstreamHant})`);

console.log('15k. failure messages say what to do');
const quotaMsg = await failureMessage(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a 432 says to top up or check the plan', quotaMsg.includes('Top up the key or check its plan'), `(got ${quotaMsg})`);
const quotaHant = await failureMessage(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'zh-Hant' });
check('and zh-Hant says so too', quotaHant.includes('請充值或檢查方案'), `(got ${quotaHant})`);
const rateHant = await failureMessage(() => new Response('slow down', { status: 429 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'zh-Hant' });
check('a 429 says to wait', rateHant.includes('稍後重試'), `(got ${rateHant})`);
const downMsg = await failureMessage(() => {
	throw new TypeError('fetch failed');
}, { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a network failure says to check the network', downMsg.includes('Check the network or endpoint settings'), `(got ${downMsg})`);
const plain400 = await failureMessage(() => new Response(JSON.stringify({ detail: 'bad query' }), { status: 400 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a plain 400 carries no action hint', plain400.endsWith('")'), `(got ${plain400})`);

console.log('15m. a 429 that states its own wait is retried once on the same tier');
reset();
queue = [
	() => new Response('slow down', { status: 429, headers: { 'retry-after': '1' } }),
	() => new Response(okBody(1), { status: 200 })
];
const retryStart = Date.now();
const retried = await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).search({ query: 'q' });
check('the 429 was retried on the same tier', seen.length === 2 && retried.sources.length === 1, `(requests=${seen.length})`);
check('and the stated wait was actually waited', Date.now() - retryStart >= 900, `(waited ${Date.now() - retryStart}ms)`);
// A 429 without a stated wait fails as before: no blind retry.
const headerless = await failCode(() => new Response('slow down', { status: 429 }), { key: 'tvly-k', config: { mode: 'keyless-only' } });
check('a 429 without Retry-After is not retried', headerless?.code === 'WEB_SEARCH_RATE_LIMITED' && seen.length === 1, `(code=${headerless?.code}, requests=${seen.length})`);
// A quota answer never retries, even when it states a wait.
const quotaNoRetry = await failCode(() => new Response('nope', { status: 432, headers: { 'retry-after': '1' } }), { key: 'tvly-k', config: { mode: 'keyless-only' } });
check('a 432 with Retry-After is still not retried', quotaNoRetry?.code === 'WEB_SEARCH_KEYLESS_REFUSED' && seen.length === 1, `(code=${quotaNoRetry?.code}, requests=${seen.length})`);
// A wait beyond the search budget becomes the timeout, not a hang.
const capped = await failCode(() => new Response('slow down', { status: 429, headers: { 'retry-after': '99' } }), {
	key: 'tvly-k',
	config: { mode: 'keyless-only', searchTimeoutMs: 1000 }
});
check('a wait beyond the budget settles as a timeout', capped?.code === 'WEB_SEARCH_TIMEOUT', `(code=${capped?.code})`);

console.log('15n. the response body is bounded');
const bigBody = JSON.stringify({ results: [{ title: 'T', url: 'https://e.com', content: 'x'.repeat(1024 * 1024) }] });
const oversized = await failCode(() => new Response(bigBody, { status: 200 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('an oversized body is refused', oversized?.code === 'WEB_PROVIDER_ERROR', `(code=${oversized?.code})`);
check('and the message names the bound', String(oversized?.message ?? '').includes('1024 KiB'), `(got ${String(oversized?.message ?? '')})`);
const sizedOk = await failCode(() => new Response(okBody(1), { status: 200 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('a normal body passes the bound', sizedOk === undefined);

console.log('15o. a failure body never leaks a secret');
const leaky = await failureMessage(() => new Response('invalid api_key: tvly-secret123456789; Authorization: Bearer abcdef123456789', { status: 401 }), {
	key: 'tvly-k',
	config: { mode: 'key-only' },
	locale: 'en'
});
check('a tvly key in the body is redacted', !leaky.includes('secret123456789') && leaky.includes('tvly-…'), `(got ${leaky})`);
check('and a bearer token is redacted too', !leaky.includes('abcdef123456789'), `(got ${leaky})`);
const plain = await failureMessage(() => new Response('slow down', { status: 429 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('ordinary prose is not mangled', plain.includes('slow down'), `(got ${plain})`);

console.log('15p. at most four upstream requests run at once');
reset();
let inflightNow = 0;
let maxInflight = 0;
const slow = () =>
	new Promise((resolve) => {
		inflightNow += 1;
		maxInflight = Math.max(maxInflight, inflightNow);
		setTimeout(() => {
			inflightNow -= 1;
			resolve(new Response(okBody(1), { status: 200 }));
		}, 30);
	});
queue = Array.from({ length: 6 }, () => slow);
// One instance, six searches: the cap is per plugin instance, and a
// composition's parallel searches all land on the same one.
const parallel = provider({ key: 'tvly-k', config: { mode: 'keyless-only', cacheTtlSeconds: 0 } });
await Promise.all(Array.from({ length: 6 }, (_, i) => parallel.search({ query: `parallel ${i}` })));
check('six parallel searches never exceed the cap', maxInflight <= 4, `(peak ${maxInflight})`);
check('and all of them got through', seen.length === 6, `(got ${seen.length})`);

console.log('15q. tracking parameters do not split one article');
reset();
queue = [
	() =>
		new Response(
			JSON.stringify({
				results: [
					{ title: 'A1', url: 'https://a.com/page?utm_source=x&gclid=1', content: 'c1' },
					{ title: 'A2', url: 'https://a.com/page?fbclid=2', content: 'c2' },
					{ title: 'A3', url: 'https://a.com/page#section', content: 'c3' },
					{ title: 'B', url: 'https://b.com/?id=7', content: 'c4' }
				]
			}),
			{ status: 200 }
		)
];
const deduped = await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).search({ query: 'q' });
check('the utm and fragment variants collapse to one source', deduped.sources.length === 2, `(got ${JSON.stringify(deduped.sources.map((source) => source.url))})`);
check('and the kept URL is the clean one', deduped.sources[0].url === 'https://a.com/page', `(got ${deduped.sources[0].url})`);
check('functional parameters survive', deduped.sources[1].url === 'https://b.com/?id=7', `(got ${deduped.sources[1].url})`);

console.log('15r. repeated searches are served from the in-memory cache');
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
const caching = provider({ key: 'tvly-k', config: { mode: 'keyless-only' } });
await caching.search({ query: 'cached query' });
check('the first search hits the upstream', seen.length === 1, `(got ${seen.length})`);
reset();
const cachedAgain = await caching.search({ query: 'cached query' });
check('the same query within the TTL spends no request', seen.length === 0, `(got ${seen.length})`);
check('and gets the same sources back', cachedAgain.sources.length === 1 && cachedAgain.sources[0].url === 'https://e0.com', `(got ${JSON.stringify(cachedAgain.sources)})`);
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
await caching.search({ query: 'other query' });
check('a different query still hits the upstream', seen.length === 1, `(got ${seen.length})`);
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
await caching.search({ query: 'cached query', maxResults: 3 });
check('a different result bound is a different entry', seen.length === 1, `(got ${seen.length})`);
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
const shortTtl = provider({ key: 'tvly-k', config: { mode: 'keyless-only', cacheTtlSeconds: 1 } });
await shortTtl.search({ query: 'ttl' });
await new Promise((resolve) => setTimeout(resolve, 1100));
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
await shortTtl.search({ query: 'ttl' });
check('an expired entry is refetched', seen.length === 1, `(got ${seen.length})`);
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
const noCache = provider({ key: 'tvly-k', config: { mode: 'keyless-only', cacheTtlSeconds: 0 } });
await noCache.search({ query: 'nocache' });
await noCache.search({ query: 'nocache' });
check('cacheTtlSeconds 0 keeps every search live', seen.length === 2, `(got ${seen.length})`);
// A probe is a health check, not a search: it is never served from the cache.
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
await caching.probe({});
await caching.probe({});
check('a probe always calls the upstream', seen.length === 2, `(got ${seen.length})`);

console.log('15s. search text is wrapped in the untrusted-content boundary');
reset();
queue = [
	() =>
		new Response(
			JSON.stringify({ results: [{ title: 'T', url: 'https://e.com', content: 'c' }], answer: 'a' }),
			{ status: 200 }
		)
];
const marked = await provider({ key: 'tvly-k', config: { mode: 'keyless-only', includeAnswer: true } }).search({ query: 'q' });
check('the title carries the boundary', marked.sources[0].title === '<untrusted-web-content>T</untrusted-web-content>', `(got ${marked.sources[0].title})`);
check('the snippet carries the boundary too', marked.sources[0].snippet === '<untrusted-web-content>c</untrusted-web-content>', `(got ${marked.sources[0].snippet})`);
check('and the answer does', marked.content === '<untrusted-web-content>a</untrusted-web-content>', `(got ${marked.content})`);
// A fallback notice is the plugin's own text and stays outside the boundary.
reset();
queue = [refused429, () => new Response(okBody(1), { status: 200 })];
const noticed = await provider({ key: 'tvly-k', config: { cacheTtlSeconds: 0 } }).search({ query: 'q' });
check('a notice is not wrapped as untrusted content', typeof noticed.content === 'string' && !noticed.content.startsWith('<untrusted-web-content>'), `(got ${String(noticed.content).slice(0, 60)})`);

console.log('15t. the search parameters follow the settings');
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).search({ query: 'q' });
check('the default topic goes in the body', seen[0].body.topic === 'general', `(got ${JSON.stringify(seen[0].body)})`);
check('and no news or domain parameters ride along', seen[0].body.days === undefined && seen[0].body.include_domains === undefined && seen[0].body.exclude_domains === undefined, `(got ${JSON.stringify(seen[0].body)})`);
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
await provider({ key: 'tvly-k', config: { mode: 'keyless-only', topic: 'news', days: 7, includeDomains: ['example.com'], excludeDomains: ['spam.example'] } }).search({ query: 'q' });
check('a news topic carries its days', seen[0].body.topic === 'news' && seen[0].body.days === 7, `(got ${JSON.stringify(seen[0].body)})`);
check('and the domain lists go too', JSON.stringify(seen[0].body.include_domains) === '["example.com"]' && JSON.stringify(seen[0].body.exclude_domains) === '["spam.example"]', `(got ${JSON.stringify(seen[0].body)})`);
// A parameter change is a different cache entry, not a stale answer.
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
let topicCell = 'general';
const topicCaching = provider({ key: 'tvly-k', config: { mode: 'keyless-only', topic: { get: () => topicCell } } });
await topicCaching.search({ query: 'same' });
topicCell = 'news';
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
await topicCaching.search({ query: 'same' });
check('a changed topic is a different cache entry', seen.length === 1 && seen[0].body.topic === 'news', `(got ${JSON.stringify(seen)})`);

console.log('15u. the status reports what the instance has spent');
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
const counted = provider({ key: 'tvly-k' });
await counted.search({ query: 'a' });
await counted.search({ query: 'a' });
const usage = await counted.status({});
check('the first search is counted', usage.usage?.searches === 1, `(got ${JSON.stringify(usage.usage)})`);
check('the repeat is a cache hit, not a search', usage.usage?.cacheHits === 1 && seen.length === 1, `(got ${JSON.stringify(usage.usage)}, requests=${seen.length})`);
check('keyless did the work', usage.usage?.keylessCalls === 1 && usage.usage?.keyedCalls === 0, `(got ${JSON.stringify(usage.usage)})`);
check('and nothing was refused', usage.usage?.refusals === 0, `(got ${JSON.stringify(usage.usage)})`);
// A refusal and its fallback count as two calls and one refusal.
reset();
queue = [refused429, () => new Response(okBody(1), { status: 200 })];
const refused = provider({ key: 'tvly-k' });
await refused.search({ query: 'b' });
const usage2 = await refused.status({});
check('the refusal is counted', usage2.usage?.refusals === 1, `(got ${JSON.stringify(usage2.usage)})`);
check('and both tiers spent a call', usage2.usage?.keylessCalls === 1 && usage2.usage?.keyedCalls === 1, `(got ${JSON.stringify(usage2.usage)})`);

if (process.env.TAVILY_LIVE_TEST !== '1') {
	console.log('\n16. live Tavily calls — skipped (set TAVILY_LIVE_TEST=1 to enable)');
} else {
	console.log('16. live Tavily calls');
	globalThis.fetch = realFetch;
	const live = [['keyless (no credentials at all)', {}]];
	if (envKey !== undefined) live.push(['keyless-first with a key present', { key: envKey }]);
	for (const [label, options] of live) {
		try {
			const liveResult = await provider(options).search({ query: 'DeepSeek Harness github', maxResults: 3 });
			check(`${label} -> ${liveResult.sources.length} sources`, liveResult.sources.length > 0);
		} catch (error) {
			check(label, false, `-> ${error.code}: ${String(error.message).slice(0, 140)}`);
		}
	}
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
