/**
 * Tavily-backed search provider for the DeepSeek Harness web capability seam
 * (`ctx.web`): registers the provider id `tavily`, which a composition selects
 * with `searchProvider: tavily` on the `@deepseek-ai/dsh-web` row.
 *
 * Tavily answers `/search` with the result list itself (title, url, content,
 * optional published date), so one search is one HTTP request: no auxiliary
 * model turn, and no scraping results out of provider prose.
 *
 * Credential use is governed by `mode`. The default `keyless-first` sends
 * `x-tavily-access-mode: keyless` and no `authorization` header, reaching for
 * the stored key only once the keyless tier refuses the call — at which point
 * that tier is cooled down and the fallback is reported in the result rather
 * than happening silently. `key-first` inverts that, `keyless-only` never sends
 * the key, and `key-only` requires one.
 *
 * `mode` and the cooldown are also editable from the row's own settings form:
 * the settings service projects this package's `Config` schema under the row id
 * (`web-search-tavily`), and every field is volatile, so an edit reaches the
 * next search without remounting the plugin.
 *
 * Everything this module writes into a transcript — the fallback notice, the
 * cooldown warning, and its own error messages — is localized through
 * {@link MESSAGES}. A search follows the per-plugin `language` field when it
 * names a language; otherwise the Host reads the harness locale preference
 * best-effort from the settings service — once per plugin instance, because the
 * service now describes plugin entries rather than serving arbitrary
 * namespaces — and falls back to {@link DEFAULT_NOTICE_LOCALE} when that
 * preference does not resolve. Simplified Chinese (`zh`) and English are the
 * languages the harness itself ships; Traditional Chinese (`zh-Hant`) is a pack
 * this package adds.
 *
 * @module @0x427567/dsh-tavily
 */
import z from '@deepseek-ai/schemastery';
import { credentialRef, isCredentialRefName } from '@deepseek-ai/dsh-credentials';
import { WebError } from '@deepseek-ai/dsh-web';
import { deadline, timeoutOf } from '@deepseek-ai/dsh-timeout';
import {
	DeepSeekSearchProvider,
	DEEPSEEK_DEFAULT_API_VERSION,
	DEEPSEEK_DEFAULT_BASE_URL,
	DEEPSEEK_DEFAULT_MAX_TOKENS,
	DEEPSEEK_DEFAULT_MAX_USES,
	DEEPSEEK_DEFAULT_MODEL
} from '@deepseek-ai/dsh-web-search-deepseek';

/** Cordis plugin name used by loader diagnostics. */
const name = 'web-search-tavily';
/** The web seam this provider registers into. */
const inject = ['web'];
/** Stable id this provider registers under. */
const TAVILY_PROVIDER_ID = 'tavily';
/** Provider id of the search backend the shipped `dsh-base` bundle registers. */
const BUILTIN_PROVIDER_ID = 'deepseek-official';
/** Backends the `provider` field accepts; each value is a seam provider id. */
const PROVIDER_VALUES = [TAVILY_PROVIDER_ID, BUILTIN_PROVIDER_ID];
/** Credential ref the shipped DeepSeek search provider reads by default. */
const BUILTIN_API_KEY_ENV = 'DEEPSEEK_API_KEY';
/** Environment override for the shipped provider's endpoint. */
const BUILTIN_BASE_URL_ENV = 'DEEPSEEK_SEARCH_BASE_URL';
/** Credential reference resolved per search. */
const DEFAULT_API_KEY_ENV = 'TAVILY_API_KEY';
/**
 * Name grammar a credential reference must match. The Config schema states it so
 * a typo is a load-time validation error, where a bare `TypeError` out of
 * `credentialRef` would surface much later as a failed search.
 */
const CREDENTIAL_REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Tavily's public API base; `/search` is appended. */
const DEFAULT_BASE_URL = 'https://api.tavily.com';
/** `basic` costs one credit per search; `advanced` costs more for richer snippets. */
const DEFAULT_SEARCH_DEPTH = 'basic';
/** Result bound applied when the caller sets none. */
const DEFAULT_MAX_RESULTS = 5;
/**
 * How long one search may take before this plugin gives up. The seam has no
 * timeout of its own, and a fetch with no deadline is a search that can hang a
 * turn; the shipped fetch provider names its own the same way.
 */
const DEFAULT_SEARCH_TIMEOUT_MS = 12000;
/** The code this plugin stamps on its own deadline, so a timeout is not a cancel. */
const SEARCH_TIMEOUT_CODE = 'WEB_SEARCH_TIMEOUT';
const SEARCH_QUOTA_CODE = 'WEB_SEARCH_QUOTA_EXCEEDED';
const SEARCH_RATE_LIMITED_CODE = 'WEB_SEARCH_RATE_LIMITED';
const SEARCH_INVALID_KEY_CODE = 'WEB_SEARCH_INVALID_KEY';
const SEARCH_KEYLESS_REFUSED_CODE = 'WEB_SEARCH_KEYLESS_REFUSED';
const SEARCH_UPSTREAM_CODE = 'WEB_SEARCH_UPSTREAM_ERROR';
const SEARCH_UNREACHABLE_CODE = 'WEB_SEARCH_UNREACHABLE';
/** Default bound on one source's snippet; `0` keeps Tavily's own text as-is. */
const DEFAULT_SNIPPET_CHARS = 1200;
/** Try the keyless tier first; fall back to the key when that tier refuses. */
const MODE_KEYLESS_FIRST = 'keyless-first';
/** Use the key whenever one resolves; keyless only when none does. */
const MODE_KEY_FIRST = 'key-first';
/** Never send the key. */
const MODE_KEYLESS_ONLY = 'keyless-only';
/** Require a key; never use the keyless tier. */
const MODE_KEY_ONLY = 'key-only';
/** Minutes a refused keyless tier is skipped before it is tried again. */
const DEFAULT_KEYLESS_COOLDOWN_MINUTES = 10;
/** Accepted `mode` values; the Config union and the probe body share this list. */
const MODE_VALUES = [MODE_KEYLESS_FIRST, MODE_KEY_FIRST, MODE_KEYLESS_ONLY, MODE_KEY_ONLY];
/** Exact Fetch route the settings card POSTs to; mounted on the `/api` bridge. */
const PROBE_PATH = '/api/dsh-tavily/probe';
/** Upper bound on a probe request body, in bytes. */
const PROBE_BODY_LIMIT = 2048;
/**
 * Exact Fetch route the settings card reads tier status from. Read-only and
 * upstream-free, so opening a card costs nothing.
 */
const STATUS_PATH = '/api/dsh-tavily/status';
/** The one query a probe sends; stable and short so a probe is cheap to read in a log. */
const PROBE_QUERY = 'dsh-tavily probe';
/** Attribution header sent on every request, matching the harness's own identity. */
const USER_AGENT = 'deepseek-harness/0.0.1';
/** Settings namespace owned by the harness locale plugin; read here, never written. */
const LOCALE_SETTINGS_NAMESPACE = 'locale';
/** Field in that namespace carrying the explicit language preference. */
const LOCALE_PREFERENCE_FIELD = 'preference';
/** Language the copy falls back to when no preference resolves. */
const DEFAULT_NOTICE_LOCALE = 'zh';
/** Languages this package writes its Host-side copy in. */
const NOTICE_LOCALES = ['zh', 'zh-Hant', 'en'];
/** `language` value that defers to the harness-wide preference. */
const LANGUAGE_AUTO = 'auto';
/** Values the per-plugin `language` field accepts. */
const LANGUAGE_VALUES = [LANGUAGE_AUTO, ...NOTICE_LOCALES];
/** Upper bound on one response body this plugin will parse, in bytes. */
const MAX_RESPONSE_BYTES = 1024 * 1024;
/** How long a 429's own `Retry-After` may make this plugin wait, in ms. */
const RETRY_AFTER_CAP_MS = 5000;
/** How many upstream requests one plugin instance may have in flight at once. */
const MAX_INFLIGHT_REQUESTS = 4;
/** How long one successful search is kept for a repeat query, in seconds; `0` turns the cache off. */
const DEFAULT_CACHE_TTL_SECONDS = 300;
/** The LRU bound on cached searches. */
const CACHE_MAX_ENTRIES = 100;
/** The Tavily topics this plugin can ask for. */
const TOPIC_VALUES = ['general', 'news'];
/** The topic every search asks for unless the operator picks another. */
const DEFAULT_TOPIC = 'general';
/** How far back a news search reaches, in days; sent only for `topic: news`. */
const DEFAULT_NEWS_DAYS = 3;
/** Tavily's ceiling on `days`. */
const MAX_NEWS_DAYS = 365;
/** The boundary search text is wrapped in, so a model reads it as data, not instructions. */
const UNTRUSTED_OPEN = '<untrusted-web-content>';
const UNTRUSTED_CLOSE = '</untrusted-web-content>';

/**
 * Host-side copy, keyed by language.
 *
 * The search notice and the cooldown warning are the strings a user reads in the
 * tool output; the diagnostics are translated too, so an error surfaced in the
 * same transcript does not switch languages halfway through a session.
 *
 * `zh` is Simplified — the harness's own Chinese — and `zh-Hant` is Traditional,
 * a separate pack rather than a variant of the same one. `en` is last because
 * every other chain ends there.
 *
 * Entries are functions where a value is interpolated, so a translation can put
 * the placeholder where its own grammar wants it instead of inheriting English
 * word order.
 */
const MESSAGES = {
	zh: {
		aborted: () => 'Tavily 搜索已取消。',
		requestFailed: (endpoint, error, action = '') => `Tavily 搜索请求 ${JSON.stringify(endpoint)} 失败：${String(error)}${action === '' ? '' : `。${action}`}`,
		httpFailed: (status, condition, detail, endpoint, action = '') =>
			`Tavily 搜索失败（HTTP ${status}${condition === undefined ? '' : `，${condition}`}）${detail === undefined ? '' : `：${detail}`}（端点 ${JSON.stringify(endpoint)}）${action === '' ? '' : `。${action}`}`,
		searchTimeout: (seconds, endpoint) => `Tavily 搜索超过 ${seconds} 秒仍未回应，已放弃（端点 ${JSON.stringify(endpoint)}）。`,
		endpointLocked: (baseURL) => `本插件只允许官方 Tavily 端点，但 baseURL 被设成 ${JSON.stringify(baseURL)}；密钥会被送到那里。若这是你要的，请在设置里把 allowCustomBaseURL 设为 true。`,
		unprocessableBody: (error) => `Tavily 返回的响应内容无法解析：${String(error)}`,
		noResultSet: (detail) => `Tavily 没有返回结果集${detail}`,
		missingApiKey: (apiKeyEnv, mode) => `模式 "${mode}" 需要密钥，但凭据 "${apiKeyEnv}" 没有解析到值。请在 ~/.dsh/.credentials.yaml 的 refs 中提供，或在启动 Harness 的环境变量里设置，或在 profile 补丁中为本插件填入字面 "apiKey"（会写入配置文件，不推荐）。`,
		credentialFailed: (error) => `Tavily 搜索凭据解析失败：${String(error)}`,
		bodyTooLarge: (maxKb, endpoint) => `Tavily 返回的响应超过 ${maxKb} KiB 上限，未予解析（端点 ${JSON.stringify(endpoint)}）。`,
		cacheServed: () => 'Tavily 搜索结果来自本插件的短期缓存，未向上游发起请求。',
		cooldownLog: (reason, minutes) => `Tavily 免密钥服务拒绝了请求（${reason}）；接下来 ${minutes} 分钟改用密钥。`,
		refusalNotice: (minutes) => `⚠️ Tavily 免密钥额度已用尽，这次改用密钥；接下来约 ${minutes} 分钟内直接使用密钥。`,
		cooldownNotice: (minutes) => `⚠️ Tavily 免密钥服务冷却中（约剩 ${minutes} 分钟），这次使用密钥。`,
		conditions: {
			invalid_key: '密钥被拒绝',
			keyless_refused: '免密钥层拒绝了请求',
			rate_limited: '被限流',
			no_results: '没有返回结果集',
			quota_exceeded: '余额不足',
			upstream_error: 'Tavily 暂时不可用',
			unreachable: '连不上'
		},
		actions: {
			quota_exceeded: '密钥余额不足或配额已用尽——请充值或检查方案。',
			rate_limited: '已达限流——稍后重试。',
			invalid_key: '密钥被拒绝——请检查密钥是否正确有效。',
			upstream_error: 'Tavily 暂时不可用——稍后重试。',
			unreachable: '连不上下游——请检查网络或端点设置。',
			keyless_refused: '免密钥额度已用尽——设置 API 密钥可继续搜索。'
		}
	},
	'zh-Hant': {
		aborted: () => 'Tavily 搜尋已取消。',
		requestFailed: (endpoint, error, action = '') => `Tavily 搜尋請求 ${JSON.stringify(endpoint)} 失敗：${String(error)}${action === '' ? '' : `。${action}`}`,
		httpFailed: (status, condition, detail, endpoint, action = '') =>
			`Tavily 搜尋失敗（HTTP ${status}${condition === undefined ? '' : `，${condition}`}）${detail === undefined ? '' : `：${detail}`}（端點 ${JSON.stringify(endpoint)}）${action === '' ? '' : `。${action}`}`,
		searchTimeout: (seconds, endpoint) => `Tavily 搜尋超過 ${seconds} 秒仍未回應，已放棄（端點 ${JSON.stringify(endpoint)}）。`,
		endpointLocked: (baseURL) => `本外掛只允許官方 Tavily 端點，但 baseURL 被設成 ${JSON.stringify(baseURL)}；金鑰會被送到那裡。若這是你要的，請在設定裡把 allowCustomBaseURL 設為 true。`,
		unprocessableBody: (error) => `Tavily 回傳的內容無法解析：${String(error)}`,
		noResultSet: (detail) => `Tavily 沒有回傳結果集${detail}`,
		missingApiKey: (apiKeyEnv, mode) => `模式 "${mode}" 需要金鑰，但憑證 "${apiKeyEnv}" 沒有解析到值。請寫入 ~/.dsh/.credentials.yaml 的 refs、在啟動 Harness 的環境變數中提供，或在 profile 補丁中為本外掛填入字面 "apiKey"（會寫入設定檔，不建議）。`,
		credentialFailed: (error) => `Tavily 搜尋憑證解析失敗：${String(error)}`,
		bodyTooLarge: (maxKb, endpoint) => `Tavily 回傳的響應超過 ${maxKb} KiB 上限，未予解析（端點 ${JSON.stringify(endpoint)}）。`,
		cacheServed: () => 'Tavily 搜尋結果來自本外掛的短期快取，未向上游發起請求。',
		cooldownLog: (reason, minutes) => `Tavily 免金鑰服務拒絕了請求（${reason}）；接下來 ${minutes} 分鐘改用金鑰。`,
		refusalNotice: (minutes) => `⚠️ Tavily 免金鑰額度已用盡，這次改用金鑰；接下來約 ${minutes} 分鐘內直接使用金鑰。`,
		cooldownNotice: (minutes) => `⚠️ Tavily 免金鑰服務冷卻中（約剩 ${minutes} 分鐘），這次使用金鑰。`,
		conditions: {
			invalid_key: '金鑰被拒絕',
			keyless_refused: '免金鑰層拒絕了請求',
			rate_limited: '被限流',
			no_results: '沒有回傳結果集',
			quota_exceeded: '餘額不足',
			upstream_error: 'Tavily 暫時不可用',
			unreachable: '連不上'
		},
		actions: {
			quota_exceeded: '金鑰餘額不足或配額已用盡——請充值或檢查方案。',
			rate_limited: '已達限流——稍後重試。',
			invalid_key: '金鑰被拒絕——請檢查金鑰是否正確有效。',
			upstream_error: 'Tavily 暫時不可用——稍後重試。',
			unreachable: '連不上下游——請檢查網路或端點設定。',
			keyless_refused: '免金鑰額度已用盡——設定 API 金鑰可繼續搜尋。'
		}
	},
	en: {
		aborted: () => 'Tavily search aborted.',
		requestFailed: (endpoint, error, action = '') => `Tavily search request to ${JSON.stringify(endpoint)} failed: ${String(error)}${action === '' ? '' : ` ${action}`}`,
		httpFailed: (status, condition, detail, endpoint, action = '') =>
			`Tavily search failed with HTTP ${status}${condition === undefined ? '' : ` (${condition})`}${detail === undefined ? '' : `: ${detail}`} (endpoint ${JSON.stringify(endpoint)})${action === '' ? '' : ` ${action}`}`,
		searchTimeout: (seconds, endpoint) => `Tavily search gave up after ${seconds} s with no response (endpoint ${JSON.stringify(endpoint)}).`,
		endpointLocked: (baseURL) => `This plugin only talks to the official Tavily endpoint, but baseURL is ${JSON.stringify(baseURL)} — a key would be sent there. Set allowCustomBaseURL: true if that is what you want.`,
		unprocessableBody: (error) => `Tavily returned a response we could not parse: ${String(error)}`,
		noResultSet: (detail) => `Tavily returned no result set${detail}`,
		missingApiKey: (apiKeyEnv, mode) => `Mode "${mode}" needs an API key, but the credential "${apiKeyEnv}" resolved to nothing; add it to ~/.dsh/.credentials.yaml under refs, export it in the environment that launched the harness, or set a literal "apiKey" in this plugin's profile-patch config (it lands in a config file, so prefer the store)`,
		credentialFailed: (error) => `Tavily search credential resolution failed: ${String(error)}`,
		bodyTooLarge: (maxKb, endpoint) => `Tavily's response exceeded the ${maxKb} KiB bound and was not parsed (endpoint ${JSON.stringify(endpoint)}).`,
		cacheServed: () => `Tavily result served from this plugin's short-lived cache; no upstream request was made.`,
		cooldownLog: (reason, minutes) => `Tavily keyless tier refused (${reason}); using the API key for the next ${minutes} minute(s).`,
		refusalNotice: (minutes) => `⚠️ Tavily's keyless quota is exhausted, so this search used the API key; the next ~${minutes} minute(s) go straight to the API key.`,
		cooldownNotice: (minutes) => `⚠️ Tavily keyless is cooling down (~${minutes} minute(s) left); this search used the API key.`,
		conditions: {
			invalid_key: 'the key was rejected',
			keyless_refused: 'the keyless tier refused it',
			rate_limited: 'rate limited',
			no_results: 'no result set came back',
			quota_exceeded: 'quota exceeded',
			upstream_error: 'Tavily is temporarily unavailable',
			unreachable: 'unreachable'
		},
		actions: {
			quota_exceeded: 'Top up the key or check its plan.',
			rate_limited: 'Retry later.',
			invalid_key: 'Check that the key is correct and valid.',
			upstream_error: 'Tavily is temporarily unavailable; retry later.',
			unreachable: 'Check the network or endpoint settings.',
			keyless_refused: 'Set an API key to keep searching.'
		}
	}
};

/**
 * Mark one schema field volatile. The settings service projects a row's schema
 * into a live form: a volatile field stays a live wrapper the plugin reads with
 * `.get()` per search, so editing it needs no remount, while a non-volatile
 * field would remount the row on every edit. The helper prefers the schema's
 * own `volatile()` (schemastery 3.20+) and falls back to the generic metadata
 * extra, so the package keeps loading on an older schemastery where the field
 * simply is not live-editable.
 *
 * @param schema - the field schema to mark.
 * @returns the marked schema.
 */
function volatileField(schema) {
	if (typeof schema?.volatile === 'function') return schema.volatile();
	if (typeof schema?.extra === 'function' && schema.meta?.volatile !== true) return schema.extra('volatile', true);
	return schema;
}

const Config = z.object({
	apiKey: volatileField(z.string().role('secret')),
	apiKeyEnv: volatileField(z.string().role('credential-ref').pattern(CREDENTIAL_REF_PATTERN).default(DEFAULT_API_KEY_ENV)),
	baseURL: volatileField(z.string().default(DEFAULT_BASE_URL)),
	searchDepth: volatileField(z.string().default(DEFAULT_SEARCH_DEPTH)),
	maxResults: volatileField(z.number().step(1).min(1).default(DEFAULT_MAX_RESULTS)),
	searchTimeoutMs: volatileField(z.number().step(1).min(1000).default(DEFAULT_SEARCH_TIMEOUT_MS)),
	snippetChars: volatileField(z.number().step(1).min(0).default(DEFAULT_SNIPPET_CHARS)),
	allowCustomBaseURL: volatileField(z.boolean().default(false)),
	includeAnswer: volatileField(z.boolean().default(false)),
	provider: volatileField(z.union(PROVIDER_VALUES).default(TAVILY_PROVIDER_ID)),
	mode: volatileField(z.union(MODE_VALUES).default(MODE_KEYLESS_FIRST)),
	keylessCooldownMinutes: volatileField(z.number().step(1).min(0).default(DEFAULT_KEYLESS_COOLDOWN_MINUTES)),
	cacheTtlSeconds: volatileField(z.number().step(1).min(0).default(DEFAULT_CACHE_TTL_SECONDS)),
	topic: volatileField(z.union(TOPIC_VALUES).default(DEFAULT_TOPIC)),
	days: volatileField(z.number().step(1).min(1).max(MAX_NEWS_DAYS).default(DEFAULT_NEWS_DAYS)),
	includeDomains: volatileField(z.array(z.string().min(1)).default([])),
	excludeDomains: volatileField(z.array(z.string().min(1)).default([])),
	language: volatileField(z.union(LANGUAGE_VALUES).default(LANGUAGE_AUTO))
});

/**
 * Map a locale preference onto the copy table that serves it, mirroring the
 * client's own lookup: an exact id wins, and the primary subtag is the last
 * resort before {@link DEFAULT_NOTICE_LOCALE}.
 *
 * @param preference - the raw `locale.preference` value, if any.
 * @returns a key of {@link MESSAGES}.
 */
function resolveNoticeLocale(preference) {
	if (typeof preference !== 'string' || preference.length === 0) return DEFAULT_NOTICE_LOCALE;
	const tag = preference.toLowerCase();
	const exact = NOTICE_LOCALES.find((locale) => locale.toLowerCase() === tag);
	if (exact !== undefined) return exact;
	// `zh-Hant` and `zh` share the primary subtag `zh`, so an unshipped `zh-*`
	// tag — `zh-TW`, `zh-HK`, a bare `zh-CN` — reaches the Simplified table,
	// which is what the client does with the same tag.
	const primary = tag.split('-')[0];
	return NOTICE_LOCALES.find((locale) => locale.toLowerCase() === primary) ?? DEFAULT_NOTICE_LOCALE;
}

/** Per-plugin-instance memo of the harness locale preference, so a search never
 * pays for a settings describe() more than once per instance. */
const localePreferenceMemo = new WeakMap();

/**
 * The harness-wide language preference, read best-effort. The settings service
 * now describes active plugin entries instead of serving arbitrary namespaces,
 * and the preference the browser half of `@deepseek-ai/dsh-client-locale`
 * stores is only listed when its namespace is such an entry; when it is not,
 * or no settings service exists, the read answers `undefined` and the notices
 * fall back. The read is memoized per plugin instance: a preference change is
 * picked up after the next restart, while the per-plugin `language` field stays
 * live for anyone who needs it immediately.
 *
 * @param ctx - plugin context whose optional settings service owns the document.
 * @returns the raw `locale.preference` value, or `undefined`.
 */
function harnessLocalePreference(ctx) {
	let memo = localePreferenceMemo.get(ctx);
	if (memo !== undefined) return memo.preference;
	let preference;
	try {
		const settings = ctx.get?.('settings');
		if (settings !== undefined && settings !== null && typeof settings.describe === 'function') {
			const descriptor = settings.describe().find((row) => row?.ns === LOCALE_SETTINGS_NAMESPACE);
			const value = descriptor?.value;
			if (value !== undefined && value !== null && typeof value[LOCALE_PREFERENCE_FIELD] === 'string') {
				preference = value[LOCALE_PREFERENCE_FIELD];
			}
		}
	} catch {
		preference = undefined;
	}
	memo = { preference };
	localePreferenceMemo.set(ctx, memo);
	return preference;
}

/**
 * The language this Host's copy is written in: the per-plugin `language` field
 * when it names one, otherwise the harness locale preference when it names a
 * language this package ships, otherwise {@link DEFAULT_NOTICE_LOCALE}. An
 * unknown tag (say `ja`, which the client does not ship either) falls back
 * rather than failing.
 *
 * @param ctx - plugin context whose optional settings service owns the document.
 * @param choice - the per-plugin `language` value; `auto` defers to the harness.
 * @returns a key of {@link MESSAGES}.
 */
function activeLocale(ctx, choice) {
	// A per-plugin choice is deliberate, so it wins over the harness-wide one.
	if (typeof choice === 'string' && choice !== LANGUAGE_AUTO) return resolveNoticeLocale(choice);
	return resolveNoticeLocale(harnessLocalePreference(ctx));
}

/** The copy table for one operation's snapshot. */
function messages(options) {
	return MESSAGES[options.locale] ?? MESSAGES[DEFAULT_NOTICE_LOCALE];
}

/**
 * Resolve one credential ref the way the harness does: the credentials service
 * first, then the environment that launched the harness.
 *
 * @param ctx - plugin context whose optional credentials service owns the store.
 * @param ref - the normalized credential reference to resolve.
 * @returns a thunk resolving the stored value, or `undefined` when nothing is.
 */
function credentialResolver(ctx, ref) {
	return async () => {
		const credentials = ctx.get('credentials');
		if (credentials !== undefined) return (await credentials.resolve(ref))?.value;
		const ambient = process.env[ref];
		return ambient !== undefined && ambient.length > 0 ? ambient : undefined;
	};
}

/**
 * One config field's current value. A volatile field arrives from the loader as
 * a live wrapper whose `.get()` reads it; a plain value — a test fixture, or a
 * field the schema does not mark volatile — is already the value itself.
 *
 * @param field - the raw config field.
 * @returns the field's current value.
 */
function val(field) {
	return typeof field?.get === 'function' ? field.get() : field;
}

/** Project one resolved config section into the options one search uses. */
function resolveOptions(ctx, config) {
	const apiKeyEnvName = val(config.apiKeyEnv) ?? DEFAULT_API_KEY_ENV;
	// A name outside the credential grammar has no reference to resolve, so it is
	// treated as "no key" rather than letting `resolveOptions` throw. The seam
	// calls `available()` while selecting a provider, where a raw `TypeError`
	// would escape the WebError taxonomy entirely; `Config` rejects the value up
	// front, so this is a backstop, not the guard.
	const apiKeyEnv = isCredentialRefName(apiKeyEnvName) ? credentialRef(apiKeyEnvName) : undefined;
	const literal = val(config.apiKey);
	const literalApiKey = literal !== undefined && literal.length > 0 ? literal : undefined;
	return {
		...(literalApiKey === undefined ? {} : { apiKey: literalApiKey }),
		...(apiKeyEnv === undefined ? {} : { resolveApiKey: credentialResolver(ctx, apiKeyEnv) }),
		apiKeyEnv,
		apiKeyEnvName,
		baseURL: val(config.baseURL) ?? DEFAULT_BASE_URL,
		searchDepth: val(config.searchDepth) ?? DEFAULT_SEARCH_DEPTH,
		maxResults: val(config.maxResults) ?? DEFAULT_MAX_RESULTS,
		searchTimeoutMs: val(config.searchTimeoutMs) ?? DEFAULT_SEARCH_TIMEOUT_MS,
		snippetChars: val(config.snippetChars) ?? DEFAULT_SNIPPET_CHARS,
		allowCustomBaseURL: val(config.allowCustomBaseURL) === true,
		includeAnswer: val(config.includeAnswer) ?? false,
		provider: val(config.provider) ?? TAVILY_PROVIDER_ID,
		mode: val(config.mode) ?? MODE_KEYLESS_FIRST,
		keylessCooldownMinutes: val(config.keylessCooldownMinutes) ?? DEFAULT_KEYLESS_COOLDOWN_MINUTES,
		cacheTtlSeconds: val(config.cacheTtlSeconds) ?? DEFAULT_CACHE_TTL_SECONDS,
		topic: val(config.topic) ?? DEFAULT_TOPIC,
		days: val(config.days) ?? DEFAULT_NEWS_DAYS,
		includeDomains: (val(config.includeDomains) ?? []).filter((domain) => typeof domain === 'string' && domain.length > 0),
		excludeDomains: (val(config.excludeDomains) ?? []).filter((domain) => typeof domain === 'string' && domain.length > 0),
		locale: activeLocale(ctx, val(config.language)),
		ctx
	};
}

/** Tavily's `published_date` is RFC-1123; the seam wants an ISO-8601 string. */
function toIsoTimestamp(value) {
	if (typeof value !== 'string' || value.length === 0) return undefined;
	const parsed = new Date(value);
	return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

/**
 * Bound one snippet, marking that it was cut so a model can tell a short page
 * from a truncated one. `0` keeps Tavily's own text.
 *
 * @param text - the snippet Tavily returned.
 * @param limit - the configured bound, or `0` for none.
 * @returns the snippet to put on the wire.
 */
function boundSnippet(text, limit) {
	if (limit <= 0 || text.length <= limit) return text;
	return `${text.slice(0, limit)}…`;
}

/** Wrap one piece of Tavily-sourced text in the boundary that marks it as data. */
function untrusted(text) {
	return `${UNTRUSTED_OPEN}${text}${UNTRUSTED_CLOSE}`;
}

/**
 * One result URL with its tracking ballast removed: the fragment and the
 * parameters that only carry attribution (`utm_*`, `gclid`, and friends). The
 * cleaned form is both what a source is stored under and the key two sources
 * are compared by, so the utm variants of one article stop taking up several
 * result slots. A URL that does not parse is kept as-is.
 *
 * @param raw - the URL as Tavily sent it.
 * @returns the cleaned URL, or the input when nothing was cleaned.
 */
function canonicalSourceUrl(raw) {
	let url;
	try {
		url = new URL(raw);
	} catch {
		return raw;
	}
	let changed = url.hash.length > 0;
	for (const key of [...url.searchParams.keys()]) {
		if (/^utm_[a-z0-9]+$/i.test(key) || /^(gclid|fbclid|msclkid|_gl|cmpid|s_kwcid|mkt_tok)$/i.test(key)) {
			url.searchParams.delete(key);
			changed = true;
		}
	}
	if (!changed) return raw;
	url.hash = '';
	return url.toString();
}

/**
 * Drop secret-shaped values out of a failure body before it reaches a message
 * that lands in a transcript. Tavily's own errors do not echo a key, but a
 * proxy or a misconfigured endpoint might.
 *
 * @param text - the failure body, already length-bounded.
 * @returns the text with key-like values masked.
 */
function redactSecrets(text) {
	return text
		.replace(/tvly-[A-Za-z0-9-]{4,}/g, 'tvly-…')
		.replace(/\bbearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'bearer …')
		.replace(
			/\b(api[_-]?key|apikey|access[_-]?token|auth[_-]?token|token|secret|password)\b(\s*[:=]\s*)(["']?)([A-Za-z0-9._~+/=-]{8,})\3/gi,
			(match, name, sep, quote) => `${name}${sep}${quote}…${quote}`
		);
}

/**
 * The endpoint as it may appear in a message: a URL that carries userinfo
 * would hand a credential to the transcript, so the message shows the host
 * without it. The request itself still goes to the endpoint as configured —
 * the endpoint lock decides what that may be.
 *
 * @param endpoint - the `/search` endpoint.
 * @returns the endpoint without userinfo, for messages.
 */
function displayEndpoint(endpoint) {
	let url;
	try {
		url = new URL(endpoint);
	} catch {
		return endpoint;
	}
	if (url.username === '' && url.password === '') return endpoint;
	url.username = '';
	url.password = '';
	return url.toString();
}

/**
 * The wait a 429 asks for, from its `Retry-After` header (seconds, or an
 * HTTP-date), capped so one retry cannot spend the whole search budget.
 * `undefined` means "no retry": the header is absent or unparseable.
 *
 * @param response - the 429 response.
 * @returns the wait in ms (possibly `0`), or `undefined`.
 */
function retryAfterMs(response) {
	const value = response.headers.get('retry-after')?.trim();
	if (value === undefined || value === '') return undefined;
	let ms;
	if (/^\d+$/.test(value)) ms = Number(value) * 1000;
	else {
		const when = Date.parse(value);
		if (Number.isNaN(when)) return undefined;
		ms = when - Date.now();
	}
	if (ms <= 0) return 0;
	return Math.min(ms, RETRY_AFTER_CAP_MS);
}

/**
 * Wait under the surrounding signal, so a deadline that expires during the
 * wait rejects like any other cancellation and is remapped by the caller.
 *
 * @param ms - how long to wait; `0` returns immediately.
 * @param signal - the surrounding abort signal.
 * @param options - the operation's snapshot, for the cancellation copy.
 * @returns a promise that resolves after the wait, or rejects on abort.
 */
function sleep(ms, signal, options) {
	if (ms <= 0) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			clearTimeout(timer);
			reject(searchAborted(options));
		};
		const timer = setTimeout(() => {
			if (signal !== undefined) signal.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		if (signal !== undefined) {
			if (signal.aborted) {
				clearTimeout(timer);
				reject(searchAborted(options));
				return;
			}
			signal.addEventListener('abort', onAbort, { once: true });
		}
	});
}

/**
 * A per-instance cap on concurrent upstream requests. A composition with N
 * parallel searches would otherwise send N requests at once and meet Tavily's
 * per-key limit on its own. A request that cannot take a slot waits for one;
 * the surrounding deadline bounds that wait, so the queue cannot grow without
 * limit.
 *
 * @param max - the in-flight cap.
 * @returns `{ acquire, release }`; `acquire` is awaited before a request and
 *   `release` after it.
 */
function createInflightLimiter(max) {
	let active = 0;
	const waiters = [];
	return {
		acquire(signal, options) {
			if (active < max) {
				active += 1;
				return Promise.resolve();
			}
			return new Promise((resolve, reject) => {
				let settled = false;
				const entry = {
					wake() {
						if (settled) return;
						settled = true;
						if (signal !== undefined) signal.removeEventListener('abort', onAbort);
						resolve();
					},
					cancel() {
						if (settled) return;
						settled = true;
						const index = waiters.indexOf(entry);
						if (index !== -1) waiters.splice(index, 1);
						reject(searchAborted(options));
					}
				};
				const onAbort = () => entry.cancel();
				waiters.push(entry);
				if (signal !== undefined) {
					if (signal.aborted) {
						onAbort();
						return;
					}
					signal.addEventListener('abort', onAbort, { once: true });
				}
			});
		},
		release() {
			const next = waiters.shift();
			if (next !== undefined) {
				next.wake();
				return;
			}
			active -= 1;
		}
	};
}

/**
 * The result bound one search asks for: the caller's when it names one,
 * otherwise the configured one.
 *
 * @param request - the seam's search request.
 * @param options - the operation's snapshot.
 * @returns the effective `max_results`.
 */
function requestedResults(request, options) {
	return Number.isInteger(request.maxResults) && request.maxResults > 0 ? request.maxResults : options.maxResults;
}

/** Map Tavily's response body onto the seam's search result. */
function mapTavilyResponse(payload, maxResults, snippetChars) {
	const items = Array.isArray(payload?.results) ? payload.results : [];
	const seen = new Set();
	const sources = [];
	for (const item of items) {
		const url = typeof item?.url === 'string' ? item.url : '';
		if (url.length === 0) continue;
		const clean = canonicalSourceUrl(url);
		if (seen.has(clean)) continue;
		seen.add(clean);
		const title = typeof item.title === 'string' && item.title.length > 0 ? untrusted(item.title) : undefined;
		const snippet =
			typeof item.content === 'string' && item.content.length > 0 ? untrusted(boundSnippet(item.content, snippetChars)) : undefined;
		const publishedAt = toIsoTimestamp(item.published_date);
		sources.push({
			url: clean,
			...(title === undefined ? {} : { title }),
			...(snippet === undefined ? {} : { snippet }),
			...(publishedAt === undefined ? {} : { publishedAt })
		});
	}
	const answer = typeof payload?.answer === 'string' && payload.answer.length > 0 ? untrusted(payload.answer) : undefined;
	return {
		...(answer === undefined ? {} : { content: answer }),
		sources: sources.slice(0, maxResults),
		truncated: sources.length > maxResults
	};
}

/** Build the seam's cancellation error. */
function searchAborted(options, cause) {
	return new WebError(messages(options).aborted(), 'WEB_ABORTED', cause === undefined ? undefined : { cause });
}

/** Whether a thrown value is a fetch cancellation. */
function isAbortError(error) {
	return error instanceof Error && error.name === 'AbortError';
}

/** Throw the seam's cancellation error when the caller already cancelled. */
function throwIfSearchAborted(signal, options) {
	if (signal?.aborted === true) throw searchAborted(options);
}

/**
 * Race a same-process asynchronous preflight against caller cancellation. The
 * attached settlement handlers keep observing an uncooperative operation after
 * abort so a later rejection cannot become an unhandled.
 */
function abortable(operation, signal, options) {
	if (signal === undefined) return operation;
	if (signal.aborted) return Promise.reject(searchAborted(options));
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			reject(searchAborted(options));
		};
		signal.addEventListener('abort', onAbort, { once: true });
		operation.then(
			(value) => {
				signal.removeEventListener('abort', onAbort);
				resolve(value);
			},
			(error) => {
				signal.removeEventListener('abort', onAbort);
				reject(error);
			}
		);
	});
}

/** The `/search` endpoint for one base URL. */
function endpointOf(baseURL) {
	return `${baseURL.replace(/\/+$/, '')}/search`;
}

/**
 * Best-effort error-body text for an HTTP failure; never throws. The body is
 * length-bounded and scanned for secret-shaped values, because the message it
 * lands in ends up in a transcript.
 */
async function readFailureDetail(response) {
	try {
		const text = (await response.text()).trim();
		return text.length === 0 ? undefined : redactSecrets(text.slice(0, 500));
	} catch {
		return undefined;
	}
}

/** Whole minutes a cooldown spans, never rounding down to zero. */
function cooldownMinutes(ms) {
	return Math.max(1, Math.round(ms / 60000));
}

/**
 * What a failed attempt means, by which tier sent it and what it answered.
 * `condition` is the human label the message and the probe row share; `code`
 * is the WebError code a caller can switch on. A keyless 432/433 reads as the
 * tier refusing — there is no keyless account to top up — while a key tier
 * 432/433 is a billing problem on the caller's own plan.
 *
 * @param tier - which tier the failure came from.
 * @param status - the HTTP status, when the attempt reached the server.
 * @returns {{ condition: string, code: string }}
 */
function classifyFailure(tier, status) {
	if (status === 429) return { condition: 'rate_limited', code: SEARCH_RATE_LIMITED_CODE };
	if (status === 432 || status === 433) {
		return tier === 'keyless'
			? { condition: 'keyless_refused', code: SEARCH_KEYLESS_REFUSED_CODE }
			: { condition: 'quota_exceeded', code: SEARCH_QUOTA_CODE };
	}
	if (status === 401 || status === 403) {
		return tier === 'keyless'
			? { condition: 'keyless_refused', code: SEARCH_KEYLESS_REFUSED_CODE }
			: { condition: 'invalid_key', code: SEARCH_INVALID_KEY_CODE };
	}
	if (status === undefined) return { condition: 'unreachable', code: SEARCH_UNREACHABLE_CODE };
	if (status >= 500 && status <= 599) return { condition: 'upstream_error', code: SEARCH_UPSTREAM_CODE };
	return { condition: 'no_results', code: 'WEB_PROVIDER_ERROR' };
}

/**
 * Canonical form of a base URL, so a trailing slash or capitalization never
 * decides whether a key may be sent to it.
 *
 * @param value - a base URL.
 * @returns the form used for comparison.
 */
function canonicalEndpoint(value) {
	return value.replace(/\/+$/, '').toLowerCase();
}

/**
 * Refuse to talk to anything but the official endpoint unless the operator has
 * said otherwise. Called before any request is built, so a stray `baseURL` can
 * never carry a credential to a host nobody chose deliberately.
 *
 * @param options - the operation's snapshot.
 */
function assertEndpointAllowed(options) {
	if (options.allowCustomBaseURL === true) return;
	if (canonicalEndpoint(options.baseURL) === canonicalEndpoint(DEFAULT_BASE_URL)) return;
	throw new WebError(messages(options).endpointLocked(options.baseURL), 'WEB_PROVIDER_ERROR');
}

/** The seam's error for a mode that requires a key when none resolved. */
function missingApiKey(options) {
	return new WebError(messages(options).missingApiKey(options.apiKeyEnvName ?? DEFAULT_API_KEY_ENV, options.mode), 'WEB_PROVIDER_CREDENTIAL_MISSING');
}

/**
 * The seam's error for a search that outran this plugin's own deadline. The code
 * is this provider's, the way the shipped fetch provider names its own
 * (`WEB_FETCH_TIMEOUT`) through the same `dsh-timeout` deadline: the seam
 * declares no timeout code of its own, and a caller that wants to retry a slow
 * upstream should be able to tell that apart from a turn the caller cancelled.
 *
 * @param options - the operation's snapshot, carrying the budget.
 * @param endpoint - the endpoint that did not answer in time.
 * @returns the error to throw.
 */
function searchTimedOut(options, endpoint) {
	const seconds = Number((options.searchTimeoutMs / 1000).toFixed(1));
	return new WebError(messages(options).searchTimeout(seconds, endpoint), SEARCH_TIMEOUT_CODE);
}

/** Best-effort prose from a payload with no result set; a keyless cap explains itself. */
function describeRefusal(payload) {
	for (const candidate of [payload?.detail, payload?.error, payload?.message, payload?.content]) {
		if (typeof candidate === 'string' && candidate.length > 0) return `: ${candidate.slice(0, 300)}`;
		if (candidate !== undefined && candidate !== null) {
			try {
				return `: ${JSON.stringify(candidate).slice(0, 300)}`;
			} catch {
				// Not serializable; try the next candidate.
			}
		}
	}
	return '';
}

/**
 * Options the shipped DeepSeek provider is built from. Kept separate from the
 * provider instance so a probe can read the credential and the endpoint without
 * spending the model turn a real search costs.
 *
 * The current provider options carry no key-resolver thunk: the credential is
 * asked for per search through `authorize`. When the deployment exposes the
 * DeepSeek auth service the request goes through it, which resolves the
 * referenced key the way the shipped provider row resolves it; without that
 * service the reference is resolved from the credentials store directly.
 *
 * @param ctx - plugin context whose auth and credentials services resolve the key.
 * @returns the options object the shipped provider's factory consumes.
 */
function shippedBackendOptions(ctx) {
	const ref = credentialRef(BUILTIN_API_KEY_ENV);
	const baseURL = process.env[BUILTIN_BASE_URL_ENV] ?? DEEPSEEK_DEFAULT_BASE_URL;
	return {
		apiKeyEnv: ref,
		baseURL,
		model: DEEPSEEK_DEFAULT_MODEL,
		apiVersion: DEEPSEEK_DEFAULT_API_VERSION,
		maxTokens: DEEPSEEK_DEFAULT_MAX_TOKENS,
		maxUses: DEEPSEEK_DEFAULT_MAX_USES,
		authorize: async (endpoint, signal) => {
			const auth = ctx.get?.('deepseekAuth');
			if (auth !== undefined && auth !== null && typeof auth.authorize === 'function') {
				return auth.authorize(
					{
						consumer: name,
						accepts: ['api-key'],
						billing: 'api-key',
						destination: { url: endpoint },
						connections: { 'api-key': { baseURL, reference: ref } },
						apiKeyHeaders: ['x-api-key', 'authorization']
					},
					signal
				);
			}
			const value = await credentialResolver(ctx, ref)();
			return value === undefined || value.length === 0 ? undefined : { kind: 'api-key', headers: { 'x-api-key': value } };
		}
	};
}

/**
 * The shipped DeepSeek search provider, driven from this package's credentials
 * and the shipped defaults.
 *
 * Built once per plugin instance and reused: the seam is pinned to this package,
 * so swapping the backend is a routing decision inside `search()`, not a
 * re-registration. Its endpoint and model stay on the shipped defaults — the
 * card that used to edit them belongs to a row this bundle switches off — with
 * `DEEPSEEK_SEARCH_BASE_URL` as the one override.
 *
 * @param ctx - plugin context whose credentials service resolves the key.
 * @returns the provider to delegate to when the shipped backend is selected.
 */
function deepSeekBackend(ctx) {
	return new DeepSeekSearchProvider(() => shippedBackendOptions(ctx));
}

/**
 * Whether a resolved credential actually carries an API key to send. The
 * authorize thunk answers `undefined` when nothing resolves; an authorization
 * counts when one of the two key headers it carries has content.
 *
 * @param credential - the resolved credential, if any.
 * @returns true when the credential carries a sendable API key.
 */
function hasApiKey(credential) {
	if (credential === undefined || credential === null) return false;
	const headers = credential.headers;
	if (headers === undefined || headers === null) return false;
	const value = headers['x-api-key'] ?? headers['authorization'];
	return typeof value === 'string' && value.length > 0;
}

	/** The Tavily-backed search provider. */
	class TavilySearchProvider {
	resolveOptions;
	id = TAVILY_PROVIDER_ID;
	/** Picker title, in the languages this package writes its copy in. */
	title = {
		en: 'Tavily (this plugin)',
		zh: 'Tavily（本插件）',
		'zh-Hant': 'Tavily（本外掛）'
	};
	/** Picker description: what the backend answers and how the key is used. */
	description = {
		en: 'Web search through Tavily. Keyless first: your key is used only when the keyless tier refuses.',
		zh: '通过 Tavily 搜索网页。免密钥优先：只有在免密钥服务拒绝时才会使用你的密钥。',
		'zh-Hant': '透過 Tavily 搜尋網頁。免金鑰優先：只有在免金鑰服務拒絕時才會使用你的金鑰。'
	};
	/** Epoch ms until which a refused keyless tier is skipped. In-memory only. */
	keylessRefusedUntil = 0;
	/** The shipped backend to delegate to when the settings select it. */
	shippedBackend;
	/** Cap on this instance's concurrent upstream requests. */
	inflight;
	/**
	 * In-memory LRU of recent successful searches, keyed by query and the
	 * parameters that change what Tavily answers. In-memory only, like the
	 * cooldown: a restart is a cold cache, which is what the next search will
	 * do anyway.
	 */
	resultCache = new Map();
	/**
	 * What this instance has spent since it started: searches answered from
	 * upstream, searches answered from the cache, upstream requests per tier
	 * (probes and retries included), and the keyless refusals that started a
	 * cooldown. In-memory only — the card says "since startup", because that
	 * is exactly the window the counters cover.
	 */
	usage = { searches: 0, cacheHits: 0, keylessCalls: 0, keyedCalls: 0, refusals: 0 };

	/**
	 * @param resolveOptions_ - thunk returning the options for the NEXT search,
	 * snapshotted once at each operation's entry so one search never mixes two
	 * configuration sections.
	 * @param shippedBackend_ - the shipped DeepSeek provider, used when the
	 * settings select it instead of Tavily.
	 */
	constructor(resolveOptions_, shippedBackend_) {
		this.resolveOptions = resolveOptions_;
		this.shippedBackend = shippedBackend_;
		this.inflight = createInflightLimiter(MAX_INFLIGHT_REQUESTS);
	}

	/**
	 * The cache key for one search: the query plus the parameters that change
	 * what Tavily answers. The credential tier is deliberately absent — both
	 * tiers ask the same API for the same parameters, so a keyless answer and a
	 * keyed one are the same entry.
	 *
	 * @param request - the seam's search request.
	 * @param options - the operation's snapshot.
	 * @param requested - the effective `max_results`.
	 * @returns the key.
	 */
	cacheKeyFor(request, options, requested) {
		return JSON.stringify([
			request.query,
			options.searchDepth,
			requested,
			options.includeAnswer,
			options.topic,
			options.days,
			options.includeDomains,
			options.excludeDomains
		]);
	}

	/**
	 * One cached search, if still fresh. A hit refreshes the entry's LRU
	 * position, so a steady stream of the same query keeps it.
	 *
	 * @param key - the cache key.
	 * @returns the stored result, or `undefined`.
	 */
	cacheGet(key) {
		const entry = this.resultCache.get(key);
		if (entry === undefined) return undefined;
		if (Date.now() >= entry.expiresAt) {
			this.resultCache.delete(key);
			return undefined;
		}
		this.resultCache.delete(key);
		this.resultCache.set(key, entry);
		return entry.result;
	}

	/**
	 * Store one successful search, dropping expired entries first and, over
	 * the bound, the least-recently-used ones.
	 *
	 * @param key - the cache key.
	 * @param result - the mapped result to store.
	 * @param ttlSeconds - the entry's lifetime.
	 */
	cacheSet(key, result, ttlSeconds) {
		const now = Date.now();
		for (const [stored, entry] of this.resultCache) {
			if (now >= entry.expiresAt) this.resultCache.delete(stored);
		}
		this.resultCache.set(key, { result, expiresAt: now + ttlSeconds * 1000 });
		while (this.resultCache.size > CACHE_MAX_ENTRIES) {
			this.resultCache.delete(this.resultCache.keys().next().value);
		}
	}

	/**
	 * Usable whenever the endpoint parses. The default tier needs no credential at
	 * all, so a key is not a precondition here (for a well-formed `apiKeyEnv` the
	 * old credential test was vacuously true: it asked whether a resolver existed,
	 * not whether a key resolved). A key-requiring mode with no usable key is
	 * reported by `search()` under its own code, which tells the operator far more
	 * than the seam's generic "registered but unavailable".
	 */
	available() {
		const options = this.resolveOptions();
		return URL.canParse(options.baseURL);
	}

	/**
	 * Plan the credential modes this search tries, in order. An empty plan means
	 * the configured mode cannot run at all (a key-requiring mode with no key).
	 * @param options - the operation's snapshot.
	 * @param apiKey - the resolved key, or `undefined` when none resolved.
	 * @returns the ordered steps; each `reason` decides the notice it earns.
	 */
	plan(options, apiKey) {
		const hasKey = apiKey !== undefined;
		if (options.mode === MODE_KEY_ONLY) return hasKey ? [{ mode: 'key', reason: 'required' }] : [];
		if (options.mode === MODE_KEYLESS_ONLY) return [{ mode: 'keyless', reason: 'only' }];
		if (options.mode === MODE_KEY_FIRST) return hasKey ? [{ mode: 'key', reason: 'preferred' }] : [{ mode: 'keyless', reason: 'only' }];
		if (!hasKey) return [{ mode: 'keyless', reason: 'only' }];
		if (Date.now() < this.keylessRefusedUntil) return [{ mode: 'key', reason: 'cooldown' }];
		return [{ mode: 'keyless', reason: 'default' }, { mode: 'key', reason: 'refusal' }];
	}

	async search(request, signal) {
		const options = this.resolveOptions();
		// The seam is pinned to this package, so which backend answers is a
		// routing decision here rather than a different registration.
		if (options.provider === BUILTIN_PROVIDER_ID) return this.shippedBackend.search(request, signal);
		assertEndpointAllowed(options);
		const apiKey = await this.apiKey(options, signal);
		const plan = this.plan(options, apiKey);
		if (plan.length === 0) throw missingApiKey(options);
		// A fresh answer for the same query and effective parameters is served
		// from memory: it costs no keyless call, no credit, and no latency. The
		// plan is checked first, so a key-requiring mode with no key still
		// reports the missing credential rather than a stale answer.
		const requested = requestedResults(request, options);
		const cacheKey = options.cacheTtlSeconds > 0 ? this.cacheKeyFor(request, options, requested) : undefined;
		if (cacheKey !== undefined) {
			const cached = this.cacheGet(cacheKey);
			if (cached !== undefined) {
				this.usage.cacheHits += 1;
				options.ctx?.logger?.debug?.(messages(options).cacheServed());
				return cached;
			}
		}
		// The seam arms no deadline of its own, so this one is ours: it fuses the
		// caller's cancellation with a timeout that carries a code, which is how a
		// slow upstream is later told apart from a turn the caller cancelled.
		// Disposed by hand rather than with `using`, because `engines` still admits
		// Node 22, where explicit resource management is not unconditionally on.
		const scope = deadline(signal, options.searchTimeoutMs, SEARCH_TIMEOUT_CODE);
		try {
			let lastError;
			for (const step of plan) {
				const outcome = await this.attempt(options, request, scope.signal, step.mode === 'key' ? apiKey : undefined);
				if (outcome.ok) {
					this.usage.searches += 1;
					if (cacheKey !== undefined) this.cacheSet(cacheKey, outcome.result, options.cacheTtlSeconds);
					return this.annotate(outcome.result, options, step);
				}
				// A refused keyless tier is not fatal while a key is available: cool the
				// tier down and let the next step retry with the key.
				if (step.mode === 'keyless' && outcome.refused && plan.some((candidate) => candidate.mode === 'key')) {
					this.enterKeylessCooldown(options, outcome.error);
					lastError = outcome.error;
					continue;
				}
				throw outcome.error;
			}
			throw lastError;
		} catch (error) {
			throw timeoutOf(scope.signal, SEARCH_TIMEOUT_CODE) === undefined
				? error
				: searchTimedOut(options, displayEndpoint(endpointOf(options.baseURL)));
		} finally {
			scope[Symbol.dispose]();
		}
	}

	/**
	 * Perform one request under one credential mode.
	 * @param options - the operation's snapshot.
	 * @param request - the seam's search request.
	 * @param signal - abort signal for the surrounding search.
	 * @param apiKey - the key to send, or `undefined` to send the keyless header.
	 * @returns the result, or a failure naming whether the tier refused the call.
	 */
	async attempt(options, request, signal, apiKey) {
		throwIfSearchAborted(signal, options);
		const endpoint = endpointOf(options.baseURL);
		const requested = requestedResults(request, options);
		// This instance's upstream requests are capped in flight: a composition
		// with many parallel searches would otherwise meet Tavily's per-key limit
		// on its own. A request that cannot take a slot waits for one, and the
		// surrounding deadline bounds that wait.
		await this.inflight.acquire(signal, options);
		// Tavily's `/search` parameters this plugin sends. `days` is a news-topic
		// parameter, so it goes only with `topic: news`; the domain lists go only
		// when they name something, keeping the default body byte-stable.
		const searchBody = {
			query: request.query,
			search_depth: options.searchDepth,
			max_results: requested,
			include_answer: options.includeAnswer,
			include_published_date: true,
			topic: options.topic,
			...(options.topic === 'news' ? { days: options.days } : {}),
			...(options.includeDomains.length === 0 ? {} : { include_domains: options.includeDomains }),
			...(options.excludeDomains.length === 0 ? {} : { exclude_domains: options.excludeDomains })
		};
		let response;
		try {
			for (let round = 1; ; round += 1) {
				throwIfSearchAborted(signal, options);
				// Every request actually sent counts, per tier — probes and
				// retries included, because each one spends the tier's budget.
				if (apiKey === undefined) this.usage.keylessCalls += 1;
				else this.usage.keyedCalls += 1;
				try {
					response = await fetch(endpoint, {
						method: 'POST',
						headers: {
							...(apiKey === undefined ? { 'x-tavily-access-mode': 'keyless' } : { authorization: `Bearer ${apiKey}` }),
							'content-type': 'application/json',
							accept: 'application/json',
							'user-agent': USER_AGENT
						},
						body: JSON.stringify(searchBody),
						redirect: 'error',
						...(signal === undefined ? {} : { signal })
					});
				} catch (error) {
					if (signal?.aborted === true || isAbortError(error)) throw searchAborted(options, error);
					const copy = messages(options);
					throw new WebError(copy.requestFailed(displayEndpoint(endpoint), error, copy.actions?.unreachable ?? ''), SEARCH_UNREACHABLE_CODE, { cause: error });
				}
				if (response.ok) break;
				// One 429 that carries the upstream's own `Retry-After` gets one
				// retry of the same tier within the surrounding deadline; a quota
				// answer (432/433) never retries, because waiting would not change
				// the answer, and a 429 with no wait stated fails as before.
				const waitMs = round === 1 && response.status === 429 ? retryAfterMs(response) : undefined;
				if (waitMs === undefined) break;
				await sleep(waitMs, signal, options);
			}
		} finally {
			this.inflight.release();
		}
		if (!response.ok) {
			const detail = await readFailureDetail(response);
			const copy = messages(options);
			const { condition, code } = classifyFailure(apiKey === undefined ? 'keyless' : 'key', response.status);
			return {
				ok: false,
				refused: response.status === 401 || response.status === 403 || response.status === 429,
				status: response.status,
				error: new WebError(copy.httpFailed(response.status, copy.conditions?.[condition], detail, displayEndpoint(endpoint), copy.actions?.[condition] ?? ''), code)
			};
		}
		let text;
		try {
			text = await response.text();
		} catch (error) {
			if (signal?.aborted === true || isAbortError(error)) throw searchAborted(options, error);
			throw new WebError(messages(options).unprocessableBody(error), 'WEB_PROVIDER_ERROR', { cause: error });
		}
		// An unbounded `response.json()` is a body of any size; over the bound the
		// answer is not a search result, so it is dropped with a message that
		// names the bound.
		if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
			throw new WebError(messages(options).bodyTooLarge(MAX_RESPONSE_BYTES / 1024, displayEndpoint(endpoint)), 'WEB_PROVIDER_ERROR');
		}
		let payload;
		try {
			payload = JSON.parse(text);
		} catch (error) {
			throw new WebError(messages(options).unprocessableBody(error), 'WEB_PROVIDER_ERROR', { cause: error });
		}
		// A capped keyless tier answers with prose instructions instead of a result
		// set, so a body without `results` is a refusal too — not "no hits".
		if (!Array.isArray(payload?.results)) {
			return { ok: false, refused: true, status: response.status, error: new WebError(messages(options).noResultSet(describeRefusal(payload)), 'WEB_PROVIDER_ERROR') };
		}
		return { ok: true, result: mapTavilyResponse(payload, requested, options.snippetChars) };
	}

	/** Start the keyless cooldown and tell the operator why. */
	enterKeylessCooldown(options, error) {
		const minutes = options.keylessCooldownMinutes;
		this.keylessRefusedUntil = Date.now() + minutes * 60000;
		this.usage.refusals += 1;
		options.ctx?.logger?.warn?.(messages(options).cooldownLog(String(error.message).slice(0, 300), minutes));
	}

	/**
	 * Attach a notice when this search could not use the configured default tier,
	 * so a fallback is visible in the tool output instead of silent. Only a fresh
	 * refusal or an active cooldown earns one.
	 * @param result - the seam's search result.
	 * @param options - the operation's snapshot.
	 * @param step - the plan step that produced the result.
	 * @returns the result, with the notice prepended to its content.
	 */
	annotate(result, options, step) {
		if (step.reason !== 'refusal' && step.reason !== 'cooldown') return result;
		const minutes = cooldownMinutes(Math.max(0, this.keylessRefusedUntil - Date.now()));
		const copy = messages(options);
		const notice = step.reason === 'refusal' ? copy.refusalNotice(minutes) : copy.cooldownNotice(minutes);
		const content = result.content === undefined || result.content.length === 0 ? notice : `${notice}\n\n${result.content}`;
		return { ...result, content };
	}

	/**
	 * Resolve one operation's credential without retaining it on the provider.
	 * @param options - the operation's snapshot, so the key and the endpoint it
	 * is sent to come from one configuration section.
	 * @param signal - abort signal for the surrounding search.
	 * @returns the resolved key, or `undefined` when the request should run keyless.
	 */
	async apiKey(options, signal) {
		throwIfSearchAborted(signal, options);
		if (options.apiKey !== undefined && options.apiKey.length > 0) return options.apiKey;
		let resolved;
		try {
			resolved = await abortable(options.resolveApiKey?.() ?? Promise.resolve(undefined), signal, options);
		} catch (error) {
			if (signal?.aborted === true || isAbortError(error)) throw searchAborted(options, error);
			throw new WebError(messages(options).credentialFailed(error), 'WEB_PROVIDER_ERROR', { cause: error });
		}
		if (resolved !== undefined && resolved.length > 0) return resolved;
		return undefined;
	}

	/**
	 * Run both credential tiers for the settings card and report each one.
	 *
	 * This reuses {@link attempt}, so a probe sends what a real search sends and
	 * reads a refusal the way production reads one. A probe that took its own
	 * path would be a probe of the wrong thing.
	 *
	 * Only a tier the mode forbids is skipped: `key-first` still probes the
	 * keyless tier, because that is the path it takes when no key resolves.
	 *
	 * @param overrides - draft values from the card; they win over the stored ones.
	 * @param signal - abort signal for the surrounding request.
	 * @returns the report the card renders.
	 */
	async probe(overrides, signal) {
		const options = { ...this.resolveOptions(), ...overrides };
		if (options.provider === BUILTIN_PROVIDER_ID) return this.probeShippedBackend(options, signal);
		assertEndpointAllowed(options);
		const apiKey = await this.apiKey(options, signal);
		const rows = [];
		let refusal;
		if (options.mode === MODE_KEY_ONLY) {
			rows.push({ tier: 'keyless', state: 'skipped', reason: 'mode' });
		} else if (Date.now() < this.keylessRefusedUntil) {
			rows.push({ tier: 'keyless', state: 'skipped', reason: 'cooldown' });
		} else {
			const outcome = await this.probeTier(options, 'keyless', undefined, signal);
			rows.push(outcome.row);
			if (outcome.row.state === 'refused') refusal = outcome.error;
		}
		if (options.mode === MODE_KEYLESS_ONLY) rows.push({ tier: 'key', state: 'skipped', reason: 'mode' });
		else if (apiKey === undefined) rows.push({ tier: 'key', state: 'missing' });
		else rows.push((await this.probeTier(options, 'key', apiKey, signal)).row);
		const primary = options.mode === MODE_KEY_FIRST || options.mode === MODE_KEY_ONLY ? 'key' : 'keyless';
		const report = {
			ok: rows.find((row) => row.tier === primary)?.state === 'ok',
			backend: TAVILY_PROVIDER_ID,
			primary,
			rows
		};
		// The probe is a real call, so a real refusal cools the tier down the way
		// the next search would have. A tier already cooling is reported, not re-hit.
		if (refusal !== undefined) {
			this.enterKeylessCooldown(options, refusal);
			report.cooldown = { started: true, minutes: options.keylessCooldownMinutes };
		} else if (rows[0].state === 'skipped' && rows[0].reason === 'cooldown') {
			report.cooldown = { active: true, remainingMinutes: cooldownMinutes(Math.max(0, this.keylessRefusedUntil - Date.now())) };
		}
		return report;
	}

	/**
	 * Probe one tier with a single-result query.
	 *
	 * @param options - the probe's option snapshot.
	 * @param tier - which tier this row describes; it decides the failure code.
	 * @param apiKey - the key to send, or `undefined` for the keyless tier.
	 * @param signal - abort signal for the surrounding request.
	 * @returns the row, plus the error a refusal needs to start a cooldown.
	 */
	async probeTier(options, tier, apiKey, signal) {
		const startedAt = Date.now();
		const scope = deadline(signal, options.searchTimeoutMs, SEARCH_TIMEOUT_CODE);
		let outcome;
		try {
			outcome = await this.attempt(options, { query: PROBE_QUERY, maxResults: 1 }, scope.signal, apiKey);
		} catch (error) {
			// Only our own deadline becomes a row; a caller abort is still the caller's.
			if (timeoutOf(scope.signal, SEARCH_TIMEOUT_CODE) === undefined) throw error;
			return { row: { tier, state: 'error', code: 'timeout', durationMs: Date.now() - startedAt } };
		} finally {
			scope[Symbol.dispose]();
		}
		const durationMs = Date.now() - startedAt;
		if (outcome.ok) return { row: { tier, state: 'ok', durationMs } };
		const { error, status } = outcome;
		return {
			row: {
				tier,
				state: outcome.refused ? 'refused' : 'error',
				code: classifyFailure(tier, status).condition,
				...(status === undefined ? {} : { status }),
				durationMs,
				detail: error.message
			},
			error
		};
	}

	/**
	 * Probe the shipped DeepSeek backend. Two failure modes are decidable without
	 * a request — an unresolved credential and an unparseable endpoint — and a
	 * request here costs a whole model turn, so both are checked first.
	 *
	 * @param options - the probe's option snapshot.
	 * @param signal - abort signal for the surrounding request.
	 * @returns the one-row report for the built-in backend.
	 */
	async probeShippedBackend(options, signal) {
		const shipped = shippedBackendOptions(options.ctx);
		const report = { ok: false, backend: BUILTIN_PROVIDER_ID, primary: BUILTIN_PROVIDER_ID, rows: [] };
		if (!URL.canParse(shipped.baseURL)) {
			report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'error', code: 'bad_base' });
			return report;
		}
		let credential;
		try {
			credential = await shipped.authorize(shipped.baseURL);
		} catch (error) {
			report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'error', code: 'credential_failed', detail: String(error?.message ?? error) });
			return report;
		}
		if (!hasApiKey(credential)) {
			report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'missing', code: 'credential_missing' });
			return report;
		}
		const startedAt = Date.now();
		const scope = deadline(signal, options.searchTimeoutMs, SEARCH_TIMEOUT_CODE);
		try {
			await this.shippedBackend.search({ query: PROBE_QUERY, maxResults: 1 }, scope.signal);
		} catch (error) {
			const durationMs = Date.now() - startedAt;
			// A caller abort is the caller's business; everything else is a row,
			// because reporting is the whole point of a probe.
			if (signal?.aborted === true && timeoutOf(scope.signal, SEARCH_TIMEOUT_CODE) === undefined) throw error;
			const timedOut = timeoutOf(scope.signal, SEARCH_TIMEOUT_CODE) !== undefined;
			report.rows.push({
				tier: BUILTIN_PROVIDER_ID,
				state: 'error',
				code: timedOut ? 'timeout' : 'provider_error',
				durationMs,
				...(timedOut ? {} : { detail: String(error?.message ?? error) })
			});
			return report;
		} finally {
			scope[Symbol.dispose]();
		}
		report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'ok', durationMs: Date.now() - startedAt });
		report.ok = true;
		return report;
	}

	/**
	 * Report what this plugin knows locally about each credential tier.
	 *
	 * Read-only by design: no upstream request, no state change. A card can
	 * therefore ask on open without spending a keyless call or a credit. The
	 * cooldown is the piece of state a search leaves behind that the card cannot
	 * otherwise see, which is what makes this worth a route of its own.
	 *
	 * @param overrides - draft `provider` and `mode` from the card.
	 * @param signal - abort signal for the surrounding request.
	 * @returns the status report.
	 */
	async status(overrides, signal) {
		const options = { ...this.resolveOptions(), ...overrides };
		if (options.provider === BUILTIN_PROVIDER_ID) return this.shippedStatus(options, signal);
		assertEndpointAllowed(options);
		const apiKey = await this.apiKey(options, signal);
		const cooling = Date.now() < this.keylessRefusedUntil;
		return {
			backend: TAVILY_PROVIDER_ID,
			provider: options.provider,
			mode: options.mode,
			keyless: {
				used: options.mode !== MODE_KEY_ONLY,
				state: cooling ? 'cooling' : 'ready',
				...(cooling ? { remainingMinutes: cooldownMinutes(Math.max(0, this.keylessRefusedUntil - Date.now())) } : {})
			},
			keyEnv: options.apiKeyEnvName,
			key: { used: options.mode !== MODE_KEYLESS_ONLY, configured: apiKey !== undefined },
			// The card's usage line: what this instance has spent since it
			// started. A read of local state — like the tier row, it costs no
			// upstream call.
			usage: {
				searches: this.usage.searches,
				cacheHits: this.usage.cacheHits,
				keylessCalls: this.usage.keylessCalls,
				keyedCalls: this.usage.keyedCalls,
				refusals: this.usage.refusals
			}
		};
	}

	/**
	 * The same report for the built-in backend. Its single credential resolves
	 * through the shipped backend's `authorize`, so this still spends no model
	 * turn.
	 *
	 * @param options - the status option snapshot.
	 * @returns the one-backend status report.
	 */
	async shippedStatus(options) {
		let configured = false;
		try {
			const shipped = shippedBackendOptions(options.ctx);
			configured = hasApiKey(await shipped.authorize(shipped.baseURL));
		} catch {
			// A credential read that fails is reported as "not configured"; the
			// reason belongs on the probe's row, not on a status line.
		}
		return { backend: BUILTIN_PROVIDER_ID, provider: options.provider, mode: options.mode, keyEnv: BUILTIN_API_KEY_ENV, key: { used: true, configured } };
	}
}

/**
 * The JSON body a probe answers with, and the status it belongs to.
 *
 * @param status - the HTTP status.
 * @param payload - the JSON-serializable body.
 * @returns the Fetch response the bridge sends.
 */
function jsonResponse(status, payload) {
	return new Response(JSON.stringify(payload), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
	});
}

/**
 * Read a probe's request body. `undefined` means "reject this request": the body
 * is too large or is not a JSON object, and the route then answers 400 without
 * touching Tavily or the credential store.
 *
 * @param request - the route's Fetch request.
 * @returns the parsed object, or `undefined`.
 */
async function readProbeBody(request) {
	const text = await request.text();
	if (text.length > PROBE_BODY_LIMIT) return undefined;
	if (text.trim().length === 0) return {};
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return undefined;
	}
	return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined;
}

/**
 * Validate the three draft values the card may send. Only these three are
 * accepted: `baseURL`, `apiKey` and `apiKeyEnv` decide where a key is sent, so
 * they stay out of a browser-reachable surface.
 *
 * @param body - the parsed request body.
 * @returns the accepted overrides, or `undefined` when a value is unacceptable.
 */
function probeOverrides(body) {
	const overrides = {};
	if (body.provider !== undefined) {
		if (!PROVIDER_VALUES.includes(body.provider)) return undefined;
		overrides.provider = body.provider;
	}
	if (body.mode !== undefined) {
		if (!MODE_VALUES.includes(body.mode)) return undefined;
		overrides.mode = body.mode;
	}
	if (body.keylessCooldownMinutes !== undefined) {
		if (!Number.isInteger(body.keylessCooldownMinutes) || body.keylessCooldownMinutes < 0) return undefined;
		overrides.keylessCooldownMinutes = body.keylessCooldownMinutes;
	}
	return overrides;
}

/**
 * Validate the two draft values a status request may carry in its query string.
 * A status read changes nothing, so it accepts no budget and no credential.
 *
 * @param params - the request's search params.
 * @returns the accepted overrides, or `undefined` when a value is unacceptable.
 */
function statusOverrides(params) {
	const overrides = {};
	for (const [field, allowed] of [
		['provider', PROVIDER_VALUES],
		['mode', MODE_VALUES]
	]) {
		const value = params.get(field);
		if (value === null) continue;
		if (!allowed.includes(value)) return undefined;
		overrides[field] = value;
	}
	return overrides;
}

/**
 * The Fetch handler behind the card's status line.
 *
 * @param provider - the search provider whose `status()` owns the logic.
 * @param request - the route's Fetch request.
 * @returns the status, or the contract error that rejected the request.
 */
async function statusResponse(provider, request) {
	if (request.method !== 'GET') return jsonResponse(405, { ok: false, code: 'method' });
	const overrides = statusOverrides(new URL(request.url).searchParams);
	if (overrides === undefined) return jsonResponse(400, { ok: false, code: 'invalid' });
	try {
		return jsonResponse(200, await provider.status(overrides, request.signal));
	} catch (error) {
		// A shapeless body: the card renders a status line only for a report it
		// recognises, so an internal failure simply shows nothing.
		return jsonResponse(200, { backend: TAVILY_PROVIDER_ID, detail: String(error?.message ?? error) });
	}
}

/**
 * The Fetch handler behind the card's test button.
 *
 * @param provider - the search provider whose `probe()` owns the logic.
 * @param request - the route's Fetch request.
 * @returns the report, or the contract error that rejected the request.
 */
async function probeResponse(provider, request) {
	if (request.method !== 'POST') return jsonResponse(405, { ok: false, code: 'method' });
	const body = await readProbeBody(request);
	if (body === undefined) return jsonResponse(400, { ok: false, code: 'invalid' });
	const overrides = probeOverrides(body);
	if (overrides === undefined) return jsonResponse(400, { ok: false, code: 'invalid' });
	try {
		return jsonResponse(200, await provider.probe(overrides, request.signal));
	} catch (error) {
		// The bridge funnels an uncaught throw into a 400; a report the card can
		// read is more useful than a status code it cannot.
		// No `rows`: an empty result set would render as a probe that found nothing,
		// while this is a probe that could not run at all.
		return jsonResponse(200, { ok: false, backend: TAVILY_PROVIDER_ID, detail: String(error?.message ?? error) });
	}
}

/**
 * Register the Tavily search provider with `ctx.web`.
 *
 * The row's own `Config` is the settings section: the settings service projects
 * it under the row id (`web-search-tavily`) and serves a live form, and every
 * field is volatile, so the `config` this function receives stays the live
 * section — each search resolves its options through `resolveOptions`, which
 * reads the volatile fields, and a settings edit needs no remount.
 *
 * The card's test button reaches the Host through the `/api` bridge, which
 * already carries the Host/Origin fence and browser authentication. That bridge
 * is reached by injection too, so a deployment without it (a headless profile)
 * keeps the provider and loses only the button.
 */
function apply(ctx, config) {
	const provider = new TavilySearchProvider(() => resolveOptions(ctx, config), deepSeekBackend(ctx));
	ctx.web.registerSearchProvider(provider);
	ctx.inject(['connection'], (connectionCtx) => {
		const connection = connectionCtx.get('connection');
		connection?.fetch?.register({
			path: PROBE_PATH,
			methods: ['POST'],
			requestBody: 'buffered',
			fetch: (request) => probeResponse(provider, request)
		});
		connection?.fetch?.register({
			path: STATUS_PATH,
			methods: ['GET'],
			requestBody: 'buffered',
			fetch: (request) => statusResponse(provider, request)
		});
	});
}

export { Config, PROBE_PATH, STATUS_PATH, TAVILY_PROVIDER_ID, TavilySearchProvider, apply, inject, name };
