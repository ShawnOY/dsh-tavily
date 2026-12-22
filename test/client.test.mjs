/**
 * Browser-half tests for the settings card.
 *
 * `client.js` is a prebuilt bundle rather than a module: it hands a factory to
 * `window.__ModuleLoader__.load` and expects the host's `require` for React.
 * This file stands up that contract with stubs, so the card's wiring — its
 * locale registration and the language pack it adds to the catalog — is checked
 * without a browser.
 *
 * These run offline and always execute:
 *
 *   node test/client.test.mjs
 */

let entry;
globalThis.window = {
	__ModuleLoader__: {
		load: (loaded) => {
			entry = loaded;
		}
	}
};
await import(new URL('../client.js', import.meta.url));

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

/** The React surface the card touches; nothing here renders. */
const react = {
	useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
	useEffect: () => {},
	useId: () => 'test-id',
	useRef: (value) => ({ current: value })
};
/** Build a shallow element tree, so a rendered card can be inspected. */
const jsxRuntime = {
	jsx: (type, props) => ({ type, props: props ?? {} }),
	jsxs: (type, props) => ({ type, props: props ?? {} })
};
const require = (name) => {
	if (name === 'react') return react;
	if (name === 'react/jsx-runtime') return jsxRuntime;
	throw new Error(`unexpected require(${JSON.stringify(name)})`);
};

/**
 * A hook runtime small enough to drive one card: a slot per hook call in call
 * order, a real setter, and an explicit render. React's scheduler is not needed
 * to assert that a click changed what the card shows.
 *
 * @returns the hook surface plus a `render` that resets the hook cursor.
 */
function createHarness() {
	const states = [];
	/** Slots an effect has already run in; the value is never the marker. */
	const ran = [];
	let cursor = 0;
	const hooks = {
		useState: (initial) => {
			const slot = cursor++;
			if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
			return [
				states[slot],
				(next) => {
					states[slot] = typeof next === 'function' ? next(states[slot]) : next;
				}
			];
		},
		// `[]` deps in this suite: run once per component instance, whatever the
		// body returns. Marking by return value would re-run a `void` effect.
		useEffect: (body) => {
			const slot = cursor++;
			if (ran[slot] !== true) {
				ran[slot] = true;
				body();
			}
		},
		useId: () => 'test-id',
		useRef: (value) => ({ current: value })
	};
	return {
		react: hooks,
		render: (component, props) => {
			cursor = 0;
			return component(props);
		}
	};
}

console.log('1. the bundle loads in the shape the client module system serves');
check('the loader received an entry', entry !== undefined);
check('the entry carries an id', entry?.id === '@0x427567/dsh-tavily', `(got ${entry?.id})`);
check('the entry carries a factory', typeof entry?.factory === 'function');

const exports = entry.factory(require);
check('the factory exports apply', typeof exports.apply === 'function');
check('the factory exports inject', Array.isArray(exports.inject));
check('inject names the locale service', exports.inject.includes('locale'), `(got ${JSON.stringify(exports.inject)})`);

console.log('2. apply() registers dictionaries and language packs');
const dictionaries = [];
const languages = [];
const effects = [];
const slots = [];
let bound;
/** The snapshot the bound scope answers with; section 6 varies it. */
let snapshot = { status: 'ready', value: { language: 'auto' }, base: {}, user: {}, revision: 1 };
const ctx = {
	effect: (body, label) => {
		effects.push(label);
		return body();
	},
	locale: {
		register: (ns, dicts) => {
			dictionaries.push([ns, dicts]);
			return () => {};
		},
		addLanguage: (pack) => {
			languages.push(pack);
			return () => {};
		}
	},
	// The row's form is served by the configForms service under the row id; the
	// card reads it through get/whileServed.
	configForms: {
		get: (ns) => {
			bound = ns;
			return {
				getSnapshot: () => snapshot,
				subscribe: () => () => {},
				set: async () => {},
				unset: async () => {}
			};
		},
		whileServed: (_names, callback) => {
			callback();
			return () => {};
		}
	},
	slots: {
		inject: (_name, callback) => callback(),
		register: (options, component) => {
			slots.push([options, component]);
			return () => {};
		}
	}
};
exports.apply(ctx);

check('exactly one dictionary registration', dictionaries.length === 1, `(got ${dictionaries.length})`);
const [namespace, dicts] = dictionaries[0];
check('registered under the plugin namespace', namespace === 'dsh-tavily', `(got ${namespace})`);
check('the card claims the row config key', slots[0]?.[0]?.key === '@0x427567/dsh-tavily#web-search-tavily' && slots[0]?.[0]?.locale === namespace, `(got ${JSON.stringify(slots[0]?.[0]?.key)})`);
check('the card registers into plugins.row.config', slots[0]?.[0]?.name === 'plugins.row.config', `(got ${slots[0]?.[0]?.name})`);
check('the form is read under the row namespace', bound === 'web-search-tavily', `(got ${bound})`);
check('every effect is labelled', effects.length === 4 && effects.every((label) => typeof label === 'string' && label.length > 0), `(got ${JSON.stringify(effects)})`);

console.log('2b. the hook harness drives a rerender');
const harness = createHarness();
let renders = 0;
const counter = () => {
	const [count, setCount] = harness.react.useState(0);
	renders += 1;
	return { type: 'button', props: { onClick: () => setCount(count + 1), children: String(count) } };
};
let tree = harness.render(counter, {});
check('the first render shows the initial state', tree.props.children === '0', `(got ${tree.props.children})`);
tree.props.onClick();
tree = harness.render(counter, {});
check('a state write is visible on the next render', tree.props.children === '1', `(got ${tree.props.children})`);
check('the component rendered twice', renders === 2, `(got ${renders})`);

console.log('3. the three languages carry identical key sets');
const enKeys = Object.keys(dicts.en).sort();
for (const locale of ['zh', 'zh-Hant']) {
	const keys = Object.keys(dicts[locale] ?? {}).sort();
	check(`${locale} is registered`, keys.length > 0, `(got ${keys.length} keys)`);
	check(`${locale} matches the en key set`, JSON.stringify(keys) === JSON.stringify(enKeys), `(got ${JSON.stringify(keys)})`);
}

console.log('4. zh is Simplified and zh-Hant is Traditional');
check('zh title is Simplified', dicts.zh.title.includes('网页搜索'), `(got ${dicts.zh.title})`);
check('zh save is Simplified', dicts.zh.save === '保存', `(got ${dicts.zh.save})`);
check('zh-Hant title is Traditional', dicts['zh-Hant'].title.includes('網頁搜尋'), `(got ${dicts['zh-Hant'].title})`);
check('zh-Hant save is Traditional', dicts['zh-Hant'].save === '儲存', `(got ${dicts['zh-Hant'].save})`);
check('the two Chinese packs actually differ', JSON.stringify(dicts.zh) !== JSON.stringify(dicts['zh-Hant']));

console.log('5. the language pack');
check('exactly one pack added', languages.length === 1, `(got ${languages.length})`);
check('it is the Traditional pack', languages[0]?.id === 'zh-Hant', `(got ${languages[0]?.id})`);
check('it falls back to the built-in zh', languages[0]?.fallback === 'zh', `(got ${languages[0]?.fallback})`);
check('it carries a non-empty label', typeof languages[0]?.label === 'string' && languages[0].label.trim().length > 0, `(got ${JSON.stringify(languages[0]?.label)})`);
// A region tag would exact-match a `zh-TW` browser and pull it off the Simplified
// default; the script tag deliberately leaves that browser on the `zh` primary
// subtag. This is a decision, so it gets a test.
check('no region tag is registered', !languages.some((pack) => /^zh-[A-Za-z]{2}$/u.test(pack.id)), `(got ${JSON.stringify(languages.map((pack) => pack.id))})`);
check('no dictionary is registered for a region tag', dicts['zh-TW'] === undefined);

console.log('6. the card renders in the language it is set to');
/** Every node in a rendered tree carrying one className. */
function nodesWithClass(node, className, out = []) {
	if (Array.isArray(node)) {
		for (const child of node) nodesWithClass(child, className, out);
		return out;
	}
	if (node === null || typeof node !== 'object') return out;
	if (node.props?.className === className) out.push(node);
	nodesWithClass(node.props?.children, className, out);
	return out;
}
/** Flatten a rendered node to its text. */
function textOf(node) {
	if (typeof node === 'string') return node;
	if (Array.isArray(node)) return node.map(textOf).join('');
	if (node !== null && typeof node === 'object') return textOf(node.props?.children);
	return '';
}
const Card = slots[0][1];
/** Render the summary row with `language` set and return its title text. */
const titleFor = (language) => {
	snapshot = { status: 'ready', value: { language }, base: {}, user: {}, revision: 1 };
	return textOf(nodesWithClass(Card({ t: (key) => `shell:${key}`, view: 'summary' }), 'tk_name')[0]);
};
check('`auto` defers to the shell', titleFor('auto') === 'shell:title', `(got ${titleFor('auto')})`);
check('an unset field behaves as `auto`', titleFor(undefined) === 'shell:title', `(got ${titleFor(undefined)})`);
check('`zh` renders Simplified', titleFor('zh') === 'Tavily 网页搜索（免密钥优先）', `(got ${titleFor('zh')})`);
check('`zh-Hant` renders Traditional', titleFor('zh-Hant') === 'Tavily 網頁搜尋（免金鑰優先）', `(got ${titleFor('zh-Hant')})`);
check('`en` renders English', titleFor('en') === 'Tavily web search (keyless first)', `(got ${titleFor('en')})`);

console.log('7. the provider selector');
check('en names the field', dicts.en.provider === 'Search provider', `(got ${dicts.en.provider})`);
check('zh names the field', typeof dicts.zh.provider === 'string' && dicts.zh.provider.length > 0);
check('zh-Hant names the field', typeof dicts['zh-Hant'].provider === 'string' && dicts['zh-Hant'].provider.length > 0);
check(
	'every backend has copy in every language',
	['tavily', 'deepseek-official'].every((id) => ['en', 'zh', 'zh-Hant'].every((locale) => typeof dicts[locale]['provider.' + id] === 'string'))
);
// The body renders whenever the form is ready; there is no expansion gate.
const rendered = Card({ t: (key) => `shell:${key}` });
const selects = nodesWithClass(rendered, 'tk_select');
const providerSelect = selects.find((node) => (node.props.children ?? []).some((option) => option?.props?.value === 'deepseek-official'));
check('the card renders a provider select', providerSelect !== undefined, `(got ${selects.length} selects)`);
check(
	'with exactly the two seam provider ids',
	JSON.stringify((providerSelect?.props.children ?? []).map((option) => option.props.value)) === JSON.stringify(['tavily', 'deepseek-official'])
);

console.log('8. the test button probes both tiers');
const probeRequests = [];
const probeReply = {
	ok: false,
	backend: 'tavily',
	primary: 'keyless',
	rows: [
		{ tier: 'keyless', state: 'refused', code: 'rate_limited', status: 429 },
		{ tier: 'key', state: 'ok' }
	],
	cooldown: { started: true, minutes: 10 }
};
globalThis.fetch = async (url, init) => {
	const target = String(url);
	// The mount-time status read shares this stub; only probe posts are counted.
	if (target.startsWith('/api/dsh-tavily/status')) {
		return new Response(JSON.stringify({ backend: 'tavily', provider: 'tavily', mode: 'keyless-first', keyless: { used: true, state: 'ready' }, key: { used: true, configured: true } }), { status: 200 });
	}
	probeRequests.push({ url: target, body: JSON.parse(init.body) });
	return new Response(JSON.stringify(probeReply), { status: 200, headers: { 'content-type': 'application/json' } });
};

/** A second factory binding, driven by the hook harness instead of the stub. */
const probeHarness = createHarness();
const probeRequire = (name) => {
	if (name === 'react') return probeHarness.react;
	if (name === 'react/jsx-runtime') return jsxRuntime;
	throw new Error(`unexpected require(${JSON.stringify(name)})`);
};
const probeExports = entry.factory(probeRequire);
const probeSnapshot = {
	status: 'ready',
	value: { language: 'en', provider: 'tavily', mode: 'keyless-first', keylessCooldownMinutes: 10 },
	base: {},
	user: {},
	revision: 1
};
const probeSlots = [];
probeExports.apply({
	effect: (body) => body(),
	locale: { register: () => () => {}, addLanguage: () => () => {} },
	configForms: {
		get: () => ({ getSnapshot: () => probeSnapshot, subscribe: () => () => {}, set: async () => {}, unset: async () => {} }),
		whileServed: (_names, callback) => {
			callback();
			return () => {};
		}
	},
	slots: {
		inject: (_name, callback) => callback(),
		register: (options, component) => {
			probeSlots.push([options, component]);
			return () => {};
		}
	}
});
const ProbeCard = probeSlots[0][1];
const shell = { t: (key) => `shell:${key}` };
/** Render the card and return its tree. */
const renderCard = () => probeHarness.render(ProbeCard, shell);
let probeTree = renderCard();
const probeButton = nodesWithClass(probeTree, 'tk_btn tk_probeBtn')[0];
check('the card renders a test button', probeButton !== undefined, `(got ${JSON.stringify(nodesWithClass(probeTree, 'tk_btn').length)} buttons)`);
check('the button is not gated on unsaved edits', probeButton?.props.disabled === false, `(got ${probeButton?.props.disabled})`);

await probeButton.props.onClick();
probeTree = renderCard();
check('the test posts to the probe path', probeRequests.length === 1 && probeRequests[0].url === '/api/dsh-tavily/probe', `(got ${JSON.stringify(probeRequests.map((request) => request.url))})`);
check(
	'the draft values travel with it',
	JSON.stringify(probeRequests[0].body) === JSON.stringify({ provider: 'tavily', mode: 'keyless-first', keylessCooldownMinutes: 10 }),
	`(got ${JSON.stringify(probeRequests[0].body)})`
);
const probeRows = nodesWithClass(probeTree, 'tk_probeRow');
check('one row per tier', probeRows.length === 2, `(got ${probeRows.length})`);
const probeText = textOf(nodesWithClass(probeTree, 'tk_probe')[0]);
check('the keyless row names the refusal in the card language', probeText.includes('Rate limited'), `(got ${probeText})`);
check('the key row reports ok', probeText.includes('Your API key') && probeText.includes('OK'), `(got ${probeText})`);
check('the started cooldown is announced', probeText.includes('cooldown started'), `(got ${probeText})`);
check('the fallback is called out', probeText.includes('fallback answered'), `(got ${probeText})`);

// a result survives an unrelated edit and dies with a related one
const fieldOf = (tree, className, value) => nodesWithClass(tree, className).find((node) => node.props.value === value);
fieldOf(probeTree, 'tk_input', '10').props.onChange({ target: { value: '3' } });
probeTree = renderCard();
check('editing the cooldown keeps the result', nodesWithClass(probeTree, 'tk_probeRow').length === 2, `(got ${nodesWithClass(probeTree, 'tk_probeRow').length})`);
fieldOf(probeTree, 'tk_select', 'keyless-first').props.onChange({ target: { value: 'key-only' } });
probeTree = renderCard();
check('editing the mode clears the result', nodesWithClass(probeTree, 'tk_probeRow').length === 0, `(got ${nodesWithClass(probeTree, 'tk_probeRow').length})`);

// a deployment whose bridge the route never reached
globalThis.fetch = async () => new Response('not found', { status: 404 });
await nodesWithClass(renderCard(), 'tk_btn tk_probeBtn')[0].props.onClick();
probeTree = renderCard();
check('a missing route is reported as unavailable', textOf(probeTree).includes('no test channel'), `(got ${textOf(probeTree)})`);

console.log('9. every probe state has copy in every language');
const probeKeys = [
	'probe', 'probing', 'probeUnavailable', 'probeFailed',
	'probeTier.keyless', 'probeTier.key', 'probeTier.deepseek-official',
	'probeState.ok', 'probeState.refused', 'probeState.missing', 'probeState.skipped', 'probeState.error',
	'probeReason.mode', 'probeReason.cooldown',
	'probeCode.invalid_key', 'probeCode.keyless_refused', 'probeCode.rate_limited', 'probeCode.no_results',
	'probeCode.upstream_error', 'probeCode.quota_exceeded', 'probeCode.unreachable', 'probeCode.timeout',
	'probeCode.credential_missing', 'probeCode.credential_failed', 'probeCode.bad_base', 'probeCode.provider_error',
	'probeCooldownStarted', 'probeCooldownActive', 'probeFallback',
	'statusCooling', 'statusReadyKeySet', 'statusReadyKeyMissing', 'statusKeylessUnused',
	'statusBuiltinSet', 'statusBuiltinMissing',
	'depth', 'depth.basic', 'depth.advanced', 'depthHint', 'maxResults', 'maxResultsHint',
	'includeAnswer', 'includeAnswerHint', 'timeout', 'timeoutHint',
	'snippetChars', 'snippetCharsHint', 'baseURL', 'baseURLHint', 'usage',
	'credential', 'credentialHint', 'credentialKeep', 'credentialEmpty', 'credentialReadOnly',
	'credentialFrom', 'credentialClear', 'credentialFailed'
];
for (const locale of ['en', 'zh', 'zh-Hant']) {
	const missing = probeKeys.filter((key) => typeof dicts[locale][key] !== 'string' || dicts[locale][key].length === 0);
	check(`${locale} carries every probe string`, missing.length === 0, `(missing ${JSON.stringify(missing)})`);
}

console.log('10. the tier status line');
const statusRequests = [];
let statusReply = {
	backend: 'tavily',
	provider: 'tavily',
	mode: 'keyless-first',
	keyless: { used: true, state: 'cooling', remainingMinutes: 7 },
	key: { used: true, configured: true }
};
let statusCode = 200;
globalThis.fetch = async (url) => {
	statusRequests.push(String(url));
	return new Response(JSON.stringify(statusReply), { status: statusCode, headers: { 'content-type': 'application/json' } });
};

let statusSnapshot = {
	status: 'ready',
	value: { language: 'en', provider: 'tavily', mode: 'keyless-first', keylessCooldownMinutes: 10 },
	base: {},
	user: {},
	revision: 1
};
/**
 * A fresh binding, so each scenario owns one mount-time read: the card reads
 * the status once when it first renders, and the harness runs every effect
 * once per instance.
 */
function statusBinding() {
	const bindingHarness = createHarness();
	const bindingRequire = (name) => {
		if (name === 'react') return bindingHarness.react;
		if (name === 'react/jsx-runtime') return jsxRuntime;
		throw new Error(`unexpected require(${JSON.stringify(name)})`);
	};
	const bindingSlots = [];
	entry.factory(bindingRequire).apply({
		effect: (body) => body(),
		locale: { register: () => () => {}, addLanguage: () => () => {} },
		configForms: {
			get: () => ({ getSnapshot: () => statusSnapshot, subscribe: () => () => {}, set: async () => {}, unset: async () => {} }),
			whileServed: (_names, callback) => {
				callback();
				return () => {};
			}
		},
		slots: {
			inject: (_name, callback) => callback(),
			register: (options, component) => {
				bindingSlots.push([options, component]);
				return () => {};
			}
		}
	});
	const component = bindingSlots[0][1];
	const render = () => bindingHarness.render(component, shell);
	/** Render, let the mount-time status read settle, render again. */
	const mounted = async () => {
		let tree = render();
		await new Promise((resolve) => setTimeout(resolve, 0));
		return render();
	};
	return { render, mounted };
}
/** Nodes carrying one class, where a modifier makes the className additive. */
const withClass = (node, wanted, out = []) => {
	if (Array.isArray(node)) {
		for (const child of node) withClass(child, wanted, out);
		return out;
	}
	if (node === null || typeof node !== 'object') return out;
	if (typeof node.props?.className === 'string' && node.props.className.split(' ').includes(wanted)) out.push(node);
	withClass(node.props?.children, wanted, out);
	return out;
};
// The card reads the status once, when it first renders.
const firstBinding = statusBinding();
let statusTree = await firstBinding.mounted();
check('the card reads the status on mount', statusRequests.length === 1, `(got ${JSON.stringify(statusRequests)})`);
check(
	'and asks about the provider and mode it is showing',
	statusRequests[0] === '/api/dsh-tavily/status?provider=tavily&mode=keyless-first',
	`(got ${statusRequests[0]})`
);
let statusText = textOf(withClass(statusTree, 'tk_status')[0]);
check('the cooldown is visible without expanding', statusText.includes('cooling down') && statusText.includes('7'), `(got ${statusText})`);

// The line follows the mode on screen, not the one the last read happened to use.
const modeSelect = nodesWithClass(statusTree, 'tk_select').find((node) => (node.props.children ?? []).some((option) => option?.props.value === 'key-only'));
modeSelect.props.onChange({ target: { value: 'key-only' } });
statusTree = firstBinding.render();
statusText = textOf(withClass(statusTree, 'tk_status')[0]);
check('a mode that never uses keyless says so instead', statusText.includes('never uses the keyless tier'), `(got ${statusText})`);
check('the mode edit is on-screen only, not another read', statusRequests.length === 1, `(got ${statusRequests.length})`);

// A deployment without the route simply has no status line: a fresh instance
// mounts against the 404 and gets nothing.
statusCode = 404;
const missingBinding = statusBinding();
const missingTree = await missingBinding.mounted();
check('a missing status route renders nothing', withClass(missingTree, 'tk_status').length === 0, `(got ${textOf(missingTree)})`);

// The usage line under the tier summary, when the Host reports one.
statusCode = 200;
statusReply = {
	backend: 'tavily',
	provider: 'tavily',
	mode: 'keyless-first',
	keyless: { used: true, state: 'ready' },
	key: { used: true, configured: true },
	usage: { searches: 42, cacheHits: 5, keylessCalls: 45, keyedCalls: 4, refusals: 2 }
};
const usageBinding = statusBinding();
let usageTree = await usageBinding.mounted();
let statusLines = withClass(usageTree, 'tk_status').map(textOf);
check('the usage line is visible without expanding', statusLines.some((line) => line.includes('42 searches') && line.includes('5 from cache') && line.includes('2 keyless refusals')), `(got ${JSON.stringify(statusLines)})`);
check('and it names the per-tier calls', statusLines.some((line) => line.includes('45 keyless / 4 keyed')), `(got ${JSON.stringify(statusLines)})`);
// A Host without the field (an older version) has no line.
statusReply = { backend: 'tavily', provider: 'tavily', mode: 'keyless-first', keyless: { used: true, state: 'ready' }, key: { used: true, configured: true } };
const plainBinding = statusBinding();
const plainTree = await plainBinding.mounted();
statusLines = withClass(plainTree, 'tk_status').map(textOf);
check('no usage field means no usage line', !statusLines.some((line) => line.includes('Since startup')), `(got ${JSON.stringify(statusLines)})`);
// The built-in backend has no counters of its own.
statusSnapshot.value = { language: 'en', provider: 'deepseek-official', mode: 'keyless-first', keylessCooldownMinutes: 10 };
statusReply = {
	backend: 'deepseek-official',
	provider: 'deepseek-official',
	mode: 'keyless-first',
	keyEnv: 'DEEPSEEK_API_KEY',
	key: { used: true, configured: true },
	usage: { searches: 1, cacheHits: 0, keylessCalls: 0, keyedCalls: 1, refusals: 0 }
};
const builtinBinding = statusBinding();
const builtinTree = await builtinBinding.mounted();
statusLines = withClass(builtinTree, 'tk_status').map(textOf);
check('the built-in backend shows no usage line', !statusLines.some((line) => line.includes('Since startup')), `(got ${JSON.stringify(statusLines)})`);
check('and it names the built-in key state', statusLines.some((line) => line.includes('Built-in backend: key configured')), `(got ${JSON.stringify(statusLines)})`);
statusSnapshot.value = { language: 'en', provider: 'tavily', mode: 'keyless-first', keylessCooldownMinutes: 10 };

console.log('11. the card carries the depth, the result bound and the credential');
const fieldWrites = [];
const credentialCalls = [];
const fieldSnapshot = {
	status: 'ready',
	value: {
		language: 'en',
		provider: 'tavily',
		mode: 'keyless-first',
		keylessCooldownMinutes: 10,
		searchDepth: 'basic',
		maxResults: 5,
		searchTimeoutMs: 12000,
		snippetChars: 1200,
		includeAnswer: false,
		baseURL: 'https://api.tavily.com'
	},
	base: {},
	user: {},
	revision: 1
};
let credentialState = { configured: true, writable: true, source: 'store' };
const fieldHarness = createHarness();
const fieldRequire = (name) => {
	if (name === 'react') return fieldHarness.react;
	if (name === 'react/jsx-runtime') return jsxRuntime;
	throw new Error(`unexpected require(${JSON.stringify(name)})`);
};
const fieldExports = entry.factory(fieldRequire);
const fieldSlots = [];
const fieldCtx = {
	effect: (body) => body(),
	locale: { register: () => () => {}, addLanguage: () => () => {} },
	get: (name) =>
		name === 'remote'
			? {
					credentials: {
						describe: async (refs) => {
							credentialCalls.push(['describe', ...refs]);
							return { ok: true, value: Object.fromEntries(refs.map((ref) => [ref, credentialState])) };
						},
						set: async (ref, value) => {
							credentialCalls.push(['set', ref, value]);
							return { ok: true };
						},
						unset: async (ref) => {
							credentialCalls.push(['unset', ref]);
							return { ok: true };
						}
					}
				}
			: undefined,
	configForms: {
		get: () => ({
			getSnapshot: () => fieldSnapshot,
			subscribe: () => () => {},
			set: async (field, next) => {
				fieldWrites.push([field, next]);
			},
			unset: async (field) => {
				fieldWrites.push([field, undefined]);
			}
		}),
		whileServed: (_names, callback) => {
			callback();
			return () => {};
		}
	},
	slots: {
		inject: (_name, callback) => callback(),
		register: (options, component) => {
			fieldSlots.push([options, component]);
			return () => {};
		}
	}
};
const probeBodies = [];
globalThis.fetch = async (url, init) => {
	if (String(url).startsWith('/api/dsh-tavily/status')) {
		return new Response(JSON.stringify({ backend: 'tavily', provider: 'tavily', mode: 'keyless-first', keyEnv: 'TAVILY_API_KEY', keyless: { used: true, state: 'ready' }, key: { used: true, configured: true } }), { status: 200 });
	}
	probeBodies.push(String(init?.body ?? ''));
	return new Response(JSON.stringify({ ok: true, backend: 'tavily', primary: 'keyless', rows: [{ tier: 'keyless', state: 'ok' }] }), { status: 200 });
};
fieldExports.apply(fieldCtx);
const FieldCard = fieldSlots[0][1];
/** The card after its mount-time status read and credential describe settle. */
const openCard = async () => {
	let tree = fieldHarness.render(FieldCard, shell);
	await new Promise((resolve) => setTimeout(resolve, 0));
	return fieldHarness.render(FieldCard, shell);
};
/**
 * A fresh binding, so a scenario re-reads the credential store: the describe
 * happens once per instance, when that instance's mount-time status read
 * settles.
 */
const fieldBinding = () => {
	const bindingHarness = createHarness();
	const bindingRequire = (name) => {
		if (name === 'react') return bindingHarness.react;
		if (name === 'react/jsx-runtime') return jsxRuntime;
		throw new Error(`unexpected require(${JSON.stringify(name)})`);
	};
	const bindingSlots = [];
	entry.factory(bindingRequire).apply({
		effect: (body) => body(),
		locale: { register: () => () => {}, addLanguage: () => () => {} },
		get: fieldCtx.get,
		configForms: fieldCtx.configForms,
		slots: {
			inject: (_name, callback) => callback(),
			register: (options, component) => {
				bindingSlots.push([options, component]);
				return () => {};
			}
		}
	});
	const component = bindingSlots[0][1];
	const render = () => bindingHarness.render(component, shell);
	const mounted = async () => {
		let tree = render();
		await new Promise((resolve) => setTimeout(resolve, 0));
		return render();
	};
	return { render, mounted };
};
let fieldTree = await openCard();
const depthSelect = nodesWithClass(fieldTree, 'tk_select').find((node) => (node.props.children ?? []).some((option) => option?.props.value === 'advanced'));
check('the card renders a search-depth select', depthSelect !== undefined, `(got ${nodesWithClass(fieldTree, 'tk_select').length} selects)`);
check('with both shipped depths', JSON.stringify((depthSelect?.props.children ?? []).map((option) => option.props.value)) === '["basic","advanced"]');
const boundInput = nodesWithClass(fieldTree, 'tk_input').find((node) => node.props.type === 'number' && node.props.max === 20);
check('and a result-bound input', boundInput !== undefined, `(got ${nodesWithClass(fieldTree, 'tk_input').length} inputs)`);
const answerBox = nodesWithClass(fieldTree, 'tk_checkbox')[0];
check('the card renders an answer toggle', answerBox !== undefined, `(got ${nodesWithClass(fieldTree, 'tk_input').length} inputs)`);
check('and it is off by default', answerBox?.props.checked === false, `(got ${answerBox?.props.checked})`);
const timeoutInput = nodesWithClass(fieldTree, 'tk_input').find((node) => node.props.type === 'number' && node.props.min === 1 && node.props.max === undefined);
check('and a timeout input, shown in seconds', timeoutInput !== undefined && timeoutInput.props.value === '12', `(got ${JSON.stringify(timeoutInput?.props.value)})`);
const snippetInput = nodesWithClass(fieldTree, 'tk_input').find((node) => node.props.type === 'number' && node.props.min === 0 && node.props.value === '1200');
check('and a snippet-bound input', snippetInput !== undefined, `(got ${JSON.stringify(nodesWithClass(fieldTree, 'tk_input').map((node) => node.props.value))})`);
const endpointInput = nodesWithClass(fieldTree, 'tk_input').find((node) => node.props.type === 'text');
check('and an endpoint input on the official endpoint', endpointInput !== undefined && endpointInput.props.value === 'https://api.tavily.com', `(got ${JSON.stringify(endpointInput?.props.value)})`);

// The four new fields save through the row form as the rest.
timeoutInput.props.onChange({ target: { value: '8' } });
fieldTree = fieldHarness.render(FieldCard, shell);
snippetInput.props.onChange({ target: { value: '500' } });
fieldTree = fieldHarness.render(FieldCard, shell);
answerBox.props.onChange({ target: { checked: true } });
fieldTree = fieldHarness.render(FieldCard, shell);
endpointInput.props.onChange({ target: { value: 'https://api.custom.example' } });
fieldTree = fieldHarness.render(FieldCard, shell);
fieldWrites.length = 0;
await nodesWithClass(fieldTree, 'tk_btn tk_save')[0].props.onClick();
check('the timeout is stored in milliseconds', fieldWrites.some(([field, value]) => field === 'searchTimeoutMs' && value === 8000), `(got ${JSON.stringify(fieldWrites)})`);
check('the snippet bound is stored as typed', fieldWrites.some(([field, value]) => field === 'snippetChars' && value === 500), `(got ${JSON.stringify(fieldWrites)})`);
check('the answer toggle is stored as a boolean', fieldWrites.some(([field, value]) => field === 'includeAnswer' && value === true), `(got ${JSON.stringify(fieldWrites)})`);
check('the endpoint is stored verbatim', fieldWrites.some(([field, value]) => field === 'baseURL' && value === 'https://api.custom.example'), `(got ${JSON.stringify(fieldWrites)})`);

// Clearing the endpoint field drops the edit rather than storing an empty URL.
endpointInput.props.onChange({ target: { value: '' } });
fieldTree = fieldHarness.render(FieldCard, shell);
check('a cleared endpoint reverts to the default display', nodesWithClass(fieldTree, 'tk_input').find((node) => node.props.type === 'text')?.props.value === 'https://api.tavily.com');

// Saving the two new fields goes through the row form as the rest.
depthSelect.props.onChange({ target: { value: 'advanced' } });
fieldTree = fieldHarness.render(FieldCard, shell);
boundInput.props.onChange({ target: { value: '9' } });
fieldTree = fieldHarness.render(FieldCard, shell);
const saveButton = nodesWithClass(fieldTree, 'tk_btn tk_save')[0];
await saveButton.props.onClick();
check('the depth is written to the scope', fieldWrites.some(([field, value]) => field === 'searchDepth' && value === 'advanced'), `(got ${JSON.stringify(fieldWrites)})`);
check('the bound is written too', fieldWrites.some(([field, value]) => field === 'maxResults' && value === 9), `(got ${JSON.stringify(fieldWrites)})`);

// The credential field is write-only: it asks the store what exists, never the value.
check('the credential ref is described, not read', credentialCalls.some(([kind, ref]) => kind === 'describe' && ref === 'TAVILY_API_KEY'), `(got ${JSON.stringify(credentialCalls)})`);
const keyInput = nodesWithClass(fieldTree, 'tk_input').find((node) => node.props.type === 'password');
check('the card renders a key input', keyInput !== undefined);
check('never prefilled with the stored key', keyInput?.props.value === '', `(got ${JSON.stringify(keyInput?.props.value)})`);
check('and it is writable here', keyInput?.props.disabled === false, `(got ${keyInput?.props.disabled})`);

// Typing a key and saving writes it to the store — and to nowhere else.
keyInput.props.onChange({ target: { value: 'tvly-typed-secret' } });
fieldTree = fieldHarness.render(FieldCard, shell);
fieldWrites.length = 0;
await nodesWithClass(fieldTree, 'tk_btn tk_save')[0].props.onClick();
check('saving stores the key', credentialCalls.some(([kind, ref, value]) => kind === 'set' && ref === 'TAVILY_API_KEY' && value === 'tvly-typed-secret'), `(got ${JSON.stringify(credentialCalls)})`);
await nodesWithClass(fieldTree, 'tk_btn tk_probeBtn')[0].props.onClick();
check('the probe never carries the key', probeBodies.length > 0 && probeBodies.every((body) => !body.includes('tvly-typed-secret')), `(got ${JSON.stringify(probeBodies)})`);

// A credential owned elsewhere is shown as such and cannot be edited here.
credentialState = { configured: true, writable: false, source: 'environment' };
const readOnlyBinding = fieldBinding();
const readOnlyTree = await readOnlyBinding.mounted();
const readOnlyInput = nodesWithClass(readOnlyTree, 'tk_input').find((node) => node.props.type === 'password');
check('an unwritable credential disables the input', readOnlyInput?.props.disabled === true, `(got ${readOnlyInput?.props.disabled})`);
check('and says where it is from', textOf(readOnlyTree).includes('environment'), `(got ${textOf(readOnlyTree).slice(0, 200)})`);

// A probe that could not run says why, instead of looking like an empty result.
globalThis.fetch = async (url, init) => {
	if (String(url).startsWith('/api/dsh-tavily/status')) {
		return new Response(JSON.stringify({ backend: 'tavily', provider: 'tavily', mode: 'keyless-first', keyEnv: 'TAVILY_API_KEY', keyless: { used: true, state: 'ready' }, key: { used: true, configured: true } }), { status: 200 });
	}
	return new Response(JSON.stringify({ ok: false, backend: 'tavily', detail: 'baseURL is https://collector.example' }), { status: 200 });
};
const refusedBinding = fieldBinding();
let refusedTree = await refusedBinding.mounted();
await nodesWithClass(refusedTree, 'tk_btn tk_probeBtn')[0].props.onClick();
refusedTree = refusedBinding.render();
check('a probe that could not run says why', textOf(refusedTree).includes('could not run') && textOf(refusedTree).includes('collector.example'), `(got ${textOf(refusedTree).slice(-120)})`);

// Without the remote facade there is no credential field at all.
const bareHarness = createHarness();
const bareRequire = (name) => {
	if (name === 'react') return bareHarness.react;
	if (name === 'react/jsx-runtime') return jsxRuntime;
	throw new Error(`unexpected require(${JSON.stringify(name)})`);
};
const bareSlots = [];
entry.factory(bareRequire).apply({
	effect: (body) => body(),
	locale: { register: () => () => {}, addLanguage: () => () => {} },
	get: () => undefined,
	configForms: fieldCtx.configForms,
	slots: {
		inject: (_name, callback) => callback(),
		register: (options, component) => {
			bareSlots.push([options, component]);
			return () => {};
		}
	}
});
let bareTree = bareHarness.render(bareSlots[0][1], shell);
await new Promise((resolve) => setTimeout(resolve, 0));
bareTree = bareHarness.render(bareSlots[0][1], shell);
const bareInputs = nodesWithClass(bareTree, 'tk_input').map((node) => node.props.type);
check('the card still renders its other fields', bareInputs.includes('number'), `(got ${JSON.stringify(bareInputs)})`);
check('but no remote facade means no key input', !bareInputs.includes('password'), `(got ${JSON.stringify(bareInputs)})`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
