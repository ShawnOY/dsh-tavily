/**
 * Browser half: the settings card this plugin contributes to its own row in
 * Plugin Manager.
 *
 * The row’s `Config` schema is projected by the settings service into a live
 * form served under the row id (`web-search-tavily`). This file claims that
 * form’s place on the row by registering into the `plugins.row.config` slot
 * under the key `<package name>#<row id>`; the owner draws the row’s title and
 * description, and the card renders a one-line summary and the full settings
 * page.
 *
 * It is a prebuilt browser bundle in the shape the client module system serves:
 * a `__ModuleLoader__.load` factory that receives the host’s `require` and
 * exports `apply` plus the client-side `inject` list. There is no build step;
 * the file is served as written.
 *
 * Edits go through the `configForms` service’s `ConfigForm` for the row’s
 * namespace, so a save lands in the settings document with the same
 * revision/recovery semantics as any built-in preference, and — every field
 * being volatile — reaches the Host’s next search without a remount.
 *
 * The card is trilingual: `zh` (Simplified, the harness's own Chinese), `zh-Hant`
 * (Traditional) and `en`. The two Chinese packs are separate catalog entries
 * rather than one, because the harness treats bare `zh` as Simplified and a
 * reader of either script should be able to say so in Settings → General →
 * Language. The Host half reads that same preference back to localize the
 * notices it writes into a transcript, so the two halves stay in one language.
 */
window.__ModuleLoader__.load({
	id: '@0x427567/dsh-tavily',
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
		const react = require('react');
		const { jsx, jsxs } = require('react/jsx-runtime');

		/** Locale namespace this card registers its dictionaries under. */
		const NAMESPACE = 'dsh-tavily';
		/** This package’s name; the row-config slot key is prefixed with it. */
		const BUNDLE_NAME = '@0x427567/dsh-tavily';
		/** The plugin row this card configures; also its settings namespace. */
		const ROW_NAMESPACE = 'web-search-tavily';
		/** The keyed `plugins.row.config` slot key this card claims. */
		const ROW_CONFIG_KEY = `${BUNDLE_NAME}#${ROW_NAMESPACE}`;
		const MODES = ['keyless-first', 'key-first', 'keyless-only', 'key-only'];
		const PROVIDERS = ['tavily', 'deepseek-official'];
		const DEPTHS = ['basic', 'advanced'];
		/** Must match the path the Host half registers on the `/api` bridge. */
		const PROBE_PATH = '/api/dsh-tavily/probe';
		/** The read-only sibling: local tier state, no upstream request. */
		const STATUS_PATH = '/api/dsh-tavily/status';
		/** Editing either field invalidates a probe result; nothing else does. */
		const PROBE_STALE_FIELDS = ['provider', 'mode'];
		/** `language` value that defers to the harness-wide preference. */
		const LANGUAGE_AUTO = 'auto';
		/** The Tavily topics the card can select. */
		const TOPICS = ['general', 'news'];
		/** The endpoint shown when no override is stored. */
		const DEFAULT_BASE_URL = 'https://api.tavily.com';

		const CSS = [
			'.tk_card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-3);padding:4px 16px 8px}',
			'.tk_summary{display:flex;align-items:baseline;gap:8px;min-width:0}',
			'.tk_name{font-size:15px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-primary)}',
			'.tk_desc{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
			'.tk_statusBlock{display:flex;flex-direction:column;gap:2px;padding:10px 0;border-bottom:1px solid var(--dsw-alias-border-l2)}',
			'.tk_body{padding-bottom:8px}',
			'.tk_field{display:flex;flex-direction:column;gap:6px;padding:12px 0}',
			'.tk_field+.tk_field{border-top:1px solid var(--dsw-alias-border-l2)}',
			'.tk_label{font-size:13px;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary)}',
			'.tk_hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
			'.tk_input,.tk_select{height:34px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-3);font:inherit;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary)}',
			'.tk_input:focus-visible,.tk_select:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary)}',
			'.tk_input:disabled,.tk_select:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}',
			'.tk_checkbox{width:18px;height:18px;margin:0;accent-color:var(--dsw-alias-brand-primary)}',
			'.tk_checkbox:disabled{opacity:.5;cursor:default}',
			'.tk_footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 0 4px;border-top:1px solid var(--dsw-alias-border-l2)}',
			'.tk_pending{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
			'.tk_failed{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-error)}',
			'.tk_btn{appearance:none;border:1px solid transparent;border-radius:8px;padding:5px 14px;font:inherit;font-size:13px;line-height:1.5;cursor:pointer}',
			'.tk_btn:disabled{opacity:.4;cursor:default}',
			'.tk_discard{border-color:var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-primary)}',
			'.tk_save{margin-left:auto;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3)}',
			'.tk_probeBtn{border-color:var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-secondary)}',
			'.tk_probeBtn:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-tertiary)}',
			'.tk_probe{display:flex;flex-direction:column;gap:6px;padding:12px 0;border-top:1px solid var(--dsw-alias-border-l2)}',
			'.tk_probeRow{display:flex;align-items:baseline;gap:8px;font-size:12px;line-height:1.5}',
			'.tk_probeTier{flex:none;min-width:96px;color:var(--dsw-alias-label-secondary)}',
			'.tk_probeOk{color:var(--dsw-alias-label-primary)}',
			'.tk_probeBad{color:var(--dsw-alias-label-error)}',
			'.tk_probeNote{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
			'.tk_clearKey{align-self:flex-start;border-color:var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-secondary)}',
			'.tk_clearKey:hover:not(:disabled){color:var(--dsw-alias-label-error);border-color:var(--dsw-alias-label-error)}',
			'.tk_status{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
			'.tk_statusQuiet{color:var(--dsw-alias-label-tertiary)}'
		].join('');

		/** Install the card stylesheet once, and replace any stale copy on reload. */
		function injectCss() {
			if (typeof document === 'undefined') return () => {};
			const previous = document.querySelector('style[data-tavily-keyless-css]');
			if (previous !== null) previous.remove();
			const tag = document.createElement('style');
			tag.setAttribute('data-tavily-keyless-css', '1');
			tag.textContent = CSS;
			document.head.appendChild(tag);
			return () => {
				tag.remove();
			};
		}

		/**
		 * Build the card component bound to the row’s settings form.
		 * @param form - the `ConfigForm` the `configForms` service serves for the
		 * row’s namespace (`web-search-tavily`); the card reads and writes through
		 * its `getSnapshot`/`subscribe`/`set`/`unset` API.
		 * @param remote - the client remote facade, whose `credentials` namespace is the
		 * only way this card may touch a key. Absent in a deployment without it, and the
		 * credential field then simply does not render.
		 * @returns the React component the slot renders.
		 */
		function createCard(form, remote) {
			return function TavilyKeylessCard(props) {
				const { t } = props;
				const [snapshot, setSnapshot] = react.useState(() => form.getSnapshot());
				const [edits, setEdits] = react.useState({});
				const [saving, setSaving] = react.useState(false);
				const [failed, setFailed] = react.useState(false);
				/** `null`, `{ unavailable: true }`, `{ failed: true, detail? }`, or `{ report }`. */
				const [probe, setProbe] = react.useState(null);
				const [probing, setProbing] = react.useState(false);
				/** The last read of the Host's local tier state, or `null`. */
				const [tierStatus, setTierStatus] = react.useState(null);
				/** What the credential store says about this plugin's ref, or `null`. */
				const [credential, setCredential] = react.useState(null);
				const [draftKey, setDraftKey] = react.useState('');
				const [clearKey, setClearKey] = react.useState(false);
				const [credentialFailed, setCredentialFailed] = react.useState(false);
				const credentials = remote !== undefined && remote !== null ? remote.credentials : undefined;

				react.useEffect(() => form.subscribe(() => setSnapshot(form.getSnapshot())), []);

				// `auto` follows the harness-wide language through the shell's `t`; any
				// other value renders this card — and the notices the Host writes — from
				// the pack the reader picked, independently of the rest of the UI.
				const chosen = snapshot.value !== undefined && typeof snapshot.value.language === 'string' ? snapshot.value.language : LANGUAGE_AUTO;
				const dict = chosen === LANGUAGE_AUTO ? undefined : DICTS[chosen];
				const copy =
					dict === undefined ? (key, fallback) => (t ? t(key) : fallback) : (key, fallback) => (typeof dict[key] === 'string' ? dict[key] : fallback);

				const title = jsx('span', { className: 'tk_name', children: copy('title', 'Tavily web search (keyless first)') });
				if (props.view === 'summary') {
					return jsxs('div', {
						className: 'tk_summary',
						children: [
							title,
							jsx('span', { className: 'tk_desc', children: copy('description', 'Search the web through Tavily. Works with no API key — your key is used only when the keyless tier refuses.') })
						]
					});
				}
				if (snapshot.status === 'loading') {
					return jsx('div', {
						className: 'tk_card',
						children: jsx('p', { className: 'tk_hint', children: copy('loading', 'Loading settings…') })
					});
				}
				if (snapshot.status !== 'ready') {
					return jsx('div', {
						className: 'tk_card',
						children: jsx('p', { className: 'tk_desc', children: copy('unavailable', 'This deployment does not expose these settings.') })
					});
				}

				// Only the user's own changes are held locally; everything else is read
				// from the scope, so a save or an external edit re-syncs for free.
				const value = { ...snapshot.value, ...edits };
				const base = snapshot.base !== undefined && snapshot.base !== null ? snapshot.base : {};
				const dirty = Object.keys(edits).length > 0;
				/** The form reports whether this deployment accepts writes. */
				const writable = snapshot.writable !== false;
				const credentialDirty = draftKey.length > 0 || clearKey;
				const blocked = (!dirty && !credentialDirty) || saving;

				const change = (field, next) => {
					setFailed(false);
					// A result is a statement about the current provider and mode; a
					// result about a mode that is no longer selected would mislead.
					if (PROBE_STALE_FIELDS.includes(field)) setProbe(null);
					setEdits((previous) => {
						const merged = { ...previous };
						if (next === snapshot.value[field]) delete merged[field];
						else merged[field] = next;
						return merged;
					});
				};

				const save = async () => {
					setSaving(true);
					setFailed(false);
					setCredentialFailed(false);
					try {
						for (const field of Object.keys(edits)) {
							// Matching the composition entry means "no override", which is an
							// unset — that keeps a reset returning to the profile's value.
							if (edits[field] === base[field]) await form.unset(field);
							else await form.set(field, edits[field]);
						}
						setEdits({});
						// The key goes straight to the credential store through the host's
						// own facade — never to this plugin's routes, and never into the
						// settings document.
						if (credentials !== undefined && credential !== null && credentialDirty) {
							const answer = draftKey.length > 0 ? await credentials.set(credential.ref, draftKey) : await credentials.unset(credential.ref);
							if (answer.ok !== true) {
								setCredentialFailed(true);
								return;
							}
							setDraftKey('');
							setClearKey(false);
						}
						void refreshStatus();
					} catch (_writeFailed) {
						setFailed(true);
					} finally {
						setSaving(false);
					}
				};

				const runProbe = async () => {
					setProbing(true);
					setProbe(null);
					try {
						const response = await fetch(PROBE_PATH, {
							method: 'POST',
							headers: { 'content-type': 'application/json' },
							cache: 'no-store',
							body: JSON.stringify({
								provider: value.provider,
								mode: value.mode,
								keylessCooldownMinutes: value.keylessCooldownMinutes
							})
						});
						// A bridge with no such route answers 404, and one that owns the
						// path but not the method answers 405; both mean "no channel here".
						if (response.status === 404 || response.status === 405) {
							setProbe({ unavailable: true });
							return;
						}
						const report = await response.json();
						if (report !== null && typeof report === 'object' && Array.isArray(report.rows)) setProbe({ report });
						else setProbe({ failed: true, detail: typeof report?.detail === 'string' ? report.detail : undefined });
					} catch (error) {
						setProbe({ failed: true, detail: String(error?.message ?? error) });
					} finally {
						setProbing(false);
						// A refusal during the probe may have started a cooldown.
						void refreshStatus();
					}
				};

				/**
				 * Read the Host's local tier state. Read-only there, so asking on
				 * open costs no keyless call and no credit; a deployment without the
				 * route answers 404 and simply gets no line.
				 */
				const refreshStatus = async () => {
					try {
						const query = new URLSearchParams({ provider: value.provider, mode: value.mode });
						const response = await fetch(`${STATUS_PATH}?${query}`, { cache: 'no-store' });
						if (response.status === 404 || response.status === 405) {
							setTierStatus(null);
							return;
						}
						const report = await response.json();
						if (report === null || typeof report !== 'object' || (report.keyless === undefined && report.key === undefined)) {
							setTierStatus(null);
							return;
						}
						setTierStatus({ report });
						// The Host names the ref; the card only ever asks whether it is set.
						// `describe` answers with configured/source/writable and never a value.
						if (credentials !== undefined && typeof report.keyEnv === 'string') {
							const answer = await credentials.describe([report.keyEnv]);
							setCredential(answer.ok === true ? { ref: report.keyEnv, ...(answer.value[report.keyEnv] ?? {}) } : null);
						}
					} catch (_unreachable) {
						setTierStatus(null);
					}
				};
				// One read when the card first renders; the other reads hang off the
				// actions that can change what it says.
				react.useEffect(() => {
					void refreshStatus();
				}, []);

				/**
				 * The one-line tier summary in the header, which has to be readable
				 * without expanding the card. It follows the mode on screen rather
				 * than the mode the last read was made under.
				 */
				const statusLine = () => {
					if (tierStatus === null) return null;
					const report = tierStatus.report;
					const minutes = (text) => text.replace('{minutes}', String(report.keyless?.remainingMinutes ?? 0));
					const quiet = (text) => jsx('span', { className: 'tk_status tk_statusQuiet', children: text });
					if (value.provider === 'deepseek-official') {
						return report.key?.configured === true
							? quiet(copy('statusBuiltinSet', 'Built-in backend: key configured'))
							: quiet(copy('statusBuiltinMissing', 'Built-in backend: no key configured'));
					}
					if (value.mode === 'key-only') return quiet(copy('statusKeylessUnused', 'This mode never uses the keyless tier'));
					if (report.keyless?.state === 'cooling') {
						return jsx('span', { className: 'tk_status', children: minutes(copy('statusCooling', 'Keyless is cooling down (~{minutes} min left)')) });
					}
					return quiet(copy(report.key?.configured === true ? 'statusReadyKeySet' : 'statusReadyKeyMissing', 'Keyless is ready'));
				};

				/**
				 * The usage line under the tier summary: what this instance has spent
				 * since it started, from the same local status read. A Host without
				 * the field (an older version) simply has no line, and the built-in
				 * backend has no counters to show.
				 */
				const usageLine = () => {
					if (tierStatus === null) return null;
					const usage = tierStatus.report.usage;
					if (usage === undefined || typeof usage !== 'object' || value.provider !== 'tavily') return null;
					const text = copy(
						'usage',
						'Since startup: {searches} searches ({cacheHits} from cache), {refusals} keyless refusals, {keyless} keyless / {keyed} keyed calls'
					)
						.replace('{searches}', String(usage.searches ?? 0))
						.replace('{cacheHits}', String(usage.cacheHits ?? 0))
						.replace('{refusals}', String(usage.refusals ?? 0))
						.replace('{keyless}', String(usage.keylessCalls ?? 0))
						.replace('{keyed}', String(usage.keyedCalls ?? 0));
					return jsx('span', { className: 'tk_status tk_statusQuiet', children: text });
				};

				/** How one probe row reads, and how it is coloured. */
				const rowCopy = (row) => {
					if (row.state === 'ok') return { tone: 'tk_probeOk', text: copy('probeState.ok', 'OK') };
					if (row.state === 'skipped') {
						const why = copy('probeReason.' + row.reason, row.reason);
						return { tone: 'tk_probeNote', text: copy('probeState.skipped', 'Not tested') + ' — ' + why };
					}
					const label = copy('probeState.' + row.state, row.state);
					const why = typeof row.code === 'string' ? copy('probeCode.' + row.code, row.code) : '';
					const tone = row.state === 'missing' ? 'tk_probeNote' : 'tk_probeBad';
					return { tone, text: why.length === 0 ? label : label + ' — ' + why };
				};

				/** The result block: one row per tier, plus what the fallback means. */
				const probeBlock = () => {
					if (probe === null) return null;
					if (probe.unavailable === true) return jsx('p', { className: 'tk_probeNote', children: copy('probeUnavailable', 'This deployment has no test channel.') });
					if (probe.failed === true) {
						const why = typeof probe.detail === 'string' && probe.detail.length > 0 ? ` ${probe.detail}` : '';
						return jsx('p', { className: 'tk_probeBad', children: copy('probeFailed', 'The test could not run.') + why });
					}
					const report = probe.report;
					const notes = [];
					if (report.cooldown?.started === true) notes.push(copy('probeCooldownStarted', 'The keyless tier was refused, so the cooldown started.'));
					else if (report.cooldown?.active === true) notes.push(copy('probeCooldownActive', 'The keyless tier is cooling down.'));
					if (report.ok !== true && report.rows.some((row) => row.state === 'ok')) notes.push(copy('probeFallback', 'The first-choice tier was refused; the fallback answered.'));
					return jsxs('div', {
						className: 'tk_probe',
						children: [
							...report.rows.map((row) => {
								const line = rowCopy(row);
								return jsxs(
									'div',
									{
										className: 'tk_probeRow',
										children: [
											jsx('span', { className: 'tk_probeTier', children: copy('probeTier.' + row.tier, row.tier) }),
											jsx('span', { className: line.tone, children: line.text })
										]
									},
									row.tier
								);
							}),
							...notes.map((note) => jsx('p', { className: 'tk_probeNote', children: note }, note))
						]
					});
				};

				const status = statusLine();
				const usage = usageLine();
				return jsxs('div', {
					className: 'tk_card',
					children: [
						status !== null || usage !== null
							? jsxs('div', {
								className: 'tk_statusBlock',
								children: [status, usage]
							})
							: null,
						jsxs('div', {
									className: 'tk_body',
									children: [
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('provider', 'Search provider') }),
												jsx('select', {
													className: 'tk_select',
													value: typeof value.provider === 'string' ? value.provider : PROVIDERS[0],
													disabled: saving,
													onChange: (event) => change('provider', event.target.value),
													children: PROVIDERS.map((provider) => jsx('option', { value: provider, children: copy('provider.' + provider, provider) }, provider))
												}),
												jsx('p', { className: 'tk_hint', children: copy('providerHint', 'Which backend answers web_search. Choosing the built-in one brings back its own Web search card.') })
											]
										}),
										credential === null
											? null
											: jsxs('div', {
													className: 'tk_field',
													children: [
														jsx('label', { className: 'tk_label', children: copy('credential', 'API key') }),
														jsx('input', {
															className: 'tk_input',
															type: 'password',
															autoComplete: 'off',
															value: draftKey,
															placeholder: copy(credential.configured === true ? 'credentialKeep' : 'credentialEmpty', ''),
															disabled: saving || credential.writable !== true,
															onChange: (event) => {
																setCredentialFailed(false);
																setClearKey(false);
																setDraftKey(event.target.value);
															}
														}),
														jsx('p', {
															className: 'tk_hint',
															children:
																credential.writable === true
																	? copy('credentialHint', 'Stored in the harness credential store, never in this plugin’s settings.')
																	: copy('credentialReadOnly', 'This credential is set elsewhere and cannot be changed here.')
														}),
														typeof credential.source === 'string'
															? jsx('p', { className: 'tk_hint', children: copy('credentialFrom', 'from {source}').replace('{source}', credential.source) })
															: null,
														credential.configured === true && credential.writable === true
															? jsx('button', {
																	type: 'button',
																	className: 'tk_btn tk_clearKey',
																	disabled: saving,
																	onClick: () => {
																		setDraftKey('');
																		setClearKey(!clearKey);
																	},
																	children: copy('credentialClear', 'Clear key')
																})
															: null,
														clearKey ? jsx('p', { className: 'tk_pending', children: copy('unsaved', 'Unsaved') }) : null,
														credentialFailed ? jsx('p', { className: 'tk_failed', children: copy('credentialFailed', 'The credential store rejected the change.') }) : null
													]
												}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('language', 'Language') }),
												jsx('select', {
													className: 'tk_select',
													value: chosen,
													disabled: saving,
													onChange: (event) => change('language', event.target.value),
													children: LANGUAGE_OPTIONS.map((option) =>
														jsx(
															'option',
															{ value: option.value, children: option.native === undefined ? copy('language.auto', 'Follow the harness language') : option.native },
															option.value
														)
													)
												}),
												jsx('p', { className: 'tk_hint', children: copy('languageHint', 'Applies to this card and to the notices this plugin adds to the conversation.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('mode', 'Credential mode') }),
												jsx('select', {
													className: 'tk_select',
													value: value.mode,
													disabled: saving,
													onChange: (event) => change('mode', event.target.value),
													children: MODES.map((mode) => jsx('option', { value: mode, children: copy('mode.' + mode, mode) }, mode))
												}),
												jsx('p', { className: 'tk_hint', children: copy('modeHint', 'Keyless first tries Tavily without a key, then falls back to yours. The “only” modes never switch.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('cooldown', 'Keyless cooldown (minutes)') }),
												jsx('input', {
													className: 'tk_input',
													type: 'number',
													min: 0,
													step: 1,
													value: value.keylessCooldownMinutes === undefined ? '' : String(value.keylessCooldownMinutes),
													disabled: saving,
													onChange: (event) => {
														const parsed = Number(event.target.value);
														change('keylessCooldownMinutes', Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
													}
												}),
												jsx('p', { className: 'tk_hint', children: copy('cooldownHint', 'How long to skip the keyless tier after it refuses a request. 0 turns the cooldown off.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('depth', 'Search depth') }),
												jsx('select', {
													className: 'tk_select',
													value: typeof value.searchDepth === 'string' ? value.searchDepth : DEPTHS[0],
													disabled: saving,
													onChange: (event) => change('searchDepth', event.target.value),
													children: DEPTHS.map((depth) => jsx('option', { value: depth, children: copy('depth.' + depth, depth) }, depth))
												}),
												jsx('p', { className: 'tk_hint', children: copy('depthHint', 'Tavily’s search_depth. Advanced returns richer snippets and costs more credits.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('maxResults', 'Results per search') }),
												jsx('input', {
													className: 'tk_input',
													type: 'number',
													min: 1,
													max: 20,
													step: 1,
													value: value.maxResults === undefined ? '' : String(value.maxResults),
													disabled: saving,
													onChange: (event) => {
														const parsed = Number(event.target.value);
														change('maxResults', Number.isFinite(parsed) && parsed >= 1 ? Math.min(20, Math.round(parsed)) : 5);
													}
												}),
												jsx('p', { className: 'tk_hint', children: copy('maxResultsHint', 'Used when the caller sets no bound. Tavily documents a ceiling of 20.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('includeAnswer', 'Ask for an LLM-written answer') }),
												jsx('input', {
													className: 'tk_checkbox',
													type: 'checkbox',
													checked: value.includeAnswer === true,
													disabled: saving,
													onChange: (event) => change('includeAnswer', event.target.checked)
												}),
												jsx('p', { className: 'tk_hint', children: copy('includeAnswerHint', 'Tavily’s include_answer. Costs more per search.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('timeout', 'Search timeout (seconds)') }),
												jsx('input', {
													className: 'tk_input',
													type: 'number',
													min: 1,
													step: 1,
													value: value.searchTimeoutMs === undefined ? '12' : String(Math.round(value.searchTimeoutMs / 1000)),
													disabled: saving,
													onChange: (event) => {
														const parsed = Number(event.target.value);
														change('searchTimeoutMs', Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) * 1000 : 12000);
													}
												}),
												jsx('p', { className: 'tk_hint', children: copy('timeoutHint', 'How long one search may take before giving up. 12 seconds is the default.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('snippetChars', 'Snippet bound (characters)') }),
												jsx('input', {
													className: 'tk_input',
													type: 'number',
													min: 0,
													step: 1,
													value: value.snippetChars === undefined ? '1200' : String(value.snippetChars),
													disabled: saving,
													onChange: (event) => {
														const parsed = Number(event.target.value);
														change('snippetChars', Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0);
													}
												}),
												jsx('p', { className: 'tk_hint', children: copy('snippetCharsHint', 'Bound on one source’s snippet. 0 keeps Tavily’s text as-is.') })
											]
										}),
										jsxs('div', {
											className: 'tk_field',
											children: [
												jsx('label', { className: 'tk_label', children: copy('baseURL', 'Endpoint') }),
												jsx('input', {
													className: 'tk_input',
													type: 'text',
													value: typeof value.baseURL === 'string' && value.baseURL.length > 0 ? value.baseURL : DEFAULT_BASE_URL,
													disabled: saving,
													onChange: (event) => {
														const next = event.target.value.trim();
														// An emptied field means back to the default endpoint: drop the edit
														// rather than storing an empty base URL.
														if (next.length === 0) {
															setFailed(false);
															setEdits((previous) => {
																const merged = { ...previous };
																delete merged.baseURL;
																return merged;
															});
															return;
														}
														change('baseURL', next);
													}
												}),
												jsx('p', { className: 'tk_hint', children: copy('baseURLHint', 'Where requests are sent. Only the official endpoint is allowed unless allowCustomBaseURL is set.') })
											]
										}),
										probeBlock(),
										jsxs('div', {
											className: 'tk_footer',
											children: [
												jsx('button', {
													type: 'button',
													className: 'tk_btn tk_probeBtn',
													// Reachable whether or not there are edits: the card sends
													// its current values, so a probe tests what is on screen.
													disabled: probing || saving,
													onClick: runProbe,
													children: probing ? copy('probing', 'Testing…') : copy('probe', 'Test connection')
												}),
												dirty ? jsx('span', { className: 'tk_pending', children: copy('unsaved', 'Unsaved') }) : null,
												failed ? jsx('span', { className: 'tk_failed', children: copy('saveFailed', 'Save failed; your edits are kept.') }) : null,
												!writable ? jsx('span', { className: 'tk_hint', children: copy('readOnly', 'This deployment does not allow changing these settings.') }) : null,
												jsx('button', {
													type: 'button',
													className: 'tk_btn tk_discard',
													disabled: blocked,
													onClick: () => {
														setEdits({});
														setFailed(false);
													},
													children: copy('discard', 'Discard')
												}),
												jsx('button', {
													type: 'button',
													className: 'tk_btn tk_save',
													disabled: blocked || !writable,
													onClick: save,
													children: saving ? copy('saving', 'Saving…') : copy('save', 'Save')
												})
											]
										})
									]
								})
					]
				});
			};
		}

		const en = {
			title: 'Tavily web search (keyless first)',
			description: 'Search the web through Tavily. Works with no API key — your key is used only when the keyless tier refuses.',
			provider: 'Search provider',
			'provider.tavily': 'Tavily (this plugin)',
			'provider.deepseek-official': 'DSH built-in (DeepSeek)',
			providerHint: 'Which backend answers web_search. Choosing the built-in one brings back its own Web search card.',
			mode: 'Credential mode',
			'mode.keyless-first': 'Keyless first, key as fallback',
			'mode.key-first': 'Key first',
			'mode.keyless-only': 'Keyless only',
			'mode.key-only': 'Key only',
			modeHint: 'Keyless first tries Tavily without a key, then falls back to yours. The “only” modes never switch.',
			cooldown: 'Keyless cooldown (minutes)',
			cooldownHint: 'How long to skip the keyless tier after it refuses a request. 0 turns the cooldown off.',
			language: 'Language',
			'language.auto': 'Follow the harness language',
			languageHint: 'Applies to this card and to the notices this plugin adds to the conversation.',
			unsaved: 'Unsaved',
			saveFailed: 'Save failed; your edits are kept.',
			save: 'Save',
			saving: 'Saving…',
			discard: 'Discard',
			unavailable: 'This deployment does not expose these settings.',
			probe: 'Test connection',
			probing: 'Testing…',
			probeUnavailable: 'This deployment has no test channel.',
			probeFailed: 'The test could not run.',
			'probeTier.keyless': 'Keyless tier',
			'probeTier.key': 'Your API key',
			'probeTier.deepseek-official': 'Built-in backend',
			'probeState.ok': 'OK',
			'probeState.refused': 'Refused',
			'probeState.missing': 'No key',
			'probeState.skipped': 'Not tested',
			'probeState.error': 'Failed',
			'probeReason.mode': 'this mode never uses this tier',
			'probeReason.cooldown': 'cooling down',
			'probeCode.invalid_key': 'The key was rejected',
			'probeCode.keyless_refused': 'The keyless tier refused',
			'probeCode.rate_limited': 'Rate limited',
			'probeCode.no_results': 'No result set came back',
			'probeCode.quota_exceeded': 'Quota exceeded',
			'probeCode.upstream_error': 'Tavily is temporarily unavailable',
			'probeCode.unreachable': 'Unreachable',
			'probeCode.timeout': 'Timed out',
			'probeCode.credential_missing': 'No credential resolved',
			'probeCode.credential_failed': 'The credential could not be read',
			'probeCode.bad_base': 'The endpoint does not parse',
			'probeCode.provider_error': 'The backend reported an error',
			probeCooldownStarted: 'The keyless tier was refused, so the cooldown started.',
			probeCooldownActive: 'The keyless tier is cooling down.',
			probeFallback: 'The first-choice tier was refused; the fallback answered.',
			depth: 'Search depth',
			'depth.basic': 'Basic',
			'depth.advanced': 'Advanced (costs more)',
			depthHint: 'Tavily’s search_depth. Advanced returns richer snippets and costs more credits.',
			maxResults: 'Results per search',
			maxResultsHint: 'Used when the caller sets no bound. Tavily documents a ceiling of 20.',
			includeAnswer: 'Ask for an LLM-written answer',
			includeAnswerHint: 'Tavily’s include_answer. Costs more per search.',
			timeout: 'Search timeout (seconds)',
			timeoutHint: 'How long one search may take before giving up. 12 seconds is the default.',
			snippetChars: 'Snippet bound (characters)',
			snippetCharsHint: 'Bound on one source’s snippet. 0 keeps Tavily’s text as-is.',
			baseURL: 'Endpoint',
			baseURLHint: 'Where requests are sent. Only the official endpoint is allowed unless allowCustomBaseURL is set.',
			usage: 'Since startup: {searches} searches ({cacheHits} from cache), {refusals} keyless refusals, {keyless} keyless / {keyed} keyed calls',
			credential: 'API key',
			credentialHint: 'Stored in the harness credential store, never in this plugin’s settings, and never shown again.',
			credentialKeep: 'Leave blank to keep the current key.',
			credentialEmpty: 'Optional. Leave blank to use the keyless tier.',
			credentialReadOnly: 'This credential is set elsewhere and cannot be changed here.',
			credentialFrom: 'from {source}',
			credentialClear: 'Clear key',
			credentialFailed: 'The credential store rejected the change.',
			statusCooling: 'Keyless is cooling down (~{minutes} min left)',
			statusReadyKeySet: 'Keyless is ready; your key is configured',
			statusReadyKeyMissing: 'Keyless is ready; no key configured',
			statusKeylessUnused: 'This mode never uses the keyless tier',
			statusBuiltinSet: 'Built-in backend: key configured',
			statusBuiltinMissing: 'Built-in backend: no key configured',
			loading: 'Loading settings…',
			readOnly: 'This deployment does not allow changing these settings.'
		};
		/**
		 * Simplified Chinese. This is the harness's own `zh`, so the card matches the
		 * shell around it rather than being the odd one out.
		 */
		const zh = {
			title: 'Tavily 网页搜索（免密钥优先）',
			description: '通过 Tavily 搜索网页。没有密钥也能用；只有在免密钥服务拒绝请求时，才会改用你的密钥。',
			provider: '搜索服务',
			'provider.tavily': 'Tavily（本插件）',
			'provider.deepseek-official': 'DSH 内置（DeepSeek）',
			providerHint: '由哪个后端处理 web_search。选择内置服务时，它自己的「网页搜索」卡片会重新出现。',
			mode: '凭证模式',
			'mode.keyless-first': '免密钥优先，被拒时改用密钥',
			'mode.key-first': '优先使用密钥',
			'mode.keyless-only': '仅使用免密钥',
			'mode.key-only': '仅使用密钥',
			modeHint: '「免密钥优先」会先尝试 Tavily 的免密钥服务，被拒时才改用你的密钥；「仅使用」模式不会切换。',
			cooldown: '免密钥冷却时间（分钟）',
			cooldownHint: '免密钥服务被拒后要跳过多久。设为 0 表示不冷却。',
			language: '语言',
			'language.auto': '与 Harness 界面语言一致',
			languageHint: '适用于这张卡片，以及本插件在对话中显示的提示。',
			unsaved: '尚未保存',
			saveFailed: '保存失败，已保留你的修改。',
			save: '保存',
			saving: '保存中…',
			discard: '放弃修改',
			unavailable: '这个部署没有开放这些设置。',
			probe: '测试连接',
			probing: '测试中…',
			probeUnavailable: '这个部署没有提供测试通道。',
			probeFailed: '测试无法执行。',
			'probeTier.keyless': '免密钥层',
			'probeTier.key': '你的密钥',
			'probeTier.deepseek-official': '内置后端',
			'probeState.ok': '可用',
			'probeState.refused': '被拒绝',
			'probeState.missing': '没有密钥',
			'probeState.skipped': '未测试',
			'probeState.error': '失败',
			'probeReason.mode': '这个模式不使用这一层',
			'probeReason.cooldown': '冷却中',
			'probeCode.invalid_key': '密钥被拒绝',
			'probeCode.keyless_refused': '免密钥层拒绝了请求',
			'probeCode.rate_limited': '被限流',
			'probeCode.no_results': '没有返回结果集',
			'probeCode.quota_exceeded': '余额不足',
			'probeCode.upstream_error': 'Tavily 暂时不可用',
			'probeCode.unreachable': '连不上',
			'probeCode.timeout': '超时',
			'probeCode.credential_missing': '没有解析到凭据',
			'probeCode.credential_failed': '凭据读取失败',
			'probeCode.bad_base': '端点无法解析',
			'probeCode.provider_error': '后端报错',
			probeCooldownStarted: '免密钥层被拒，已启动冷却。',
			probeCooldownActive: '免密钥层正在冷却中。',
			probeFallback: '首选层被拒，由备用层完成这次请求。',
			depth: '搜索深度',
			'depth.basic': 'basic',
			'depth.advanced': 'advanced（更贵）',
			depthHint: 'Tavily 的 search_depth。advanced 返回更完整的摘要，也消耗更多额度。',
			maxResults: '每次搜索结果数',
			maxResultsHint: '调用方未指定时使用。Tavily 文档记载的上限是 20。',
			includeAnswer: '要求 LLM 生成回答',
			includeAnswerHint: 'Tavily 的 include_answer。每次搜索消耗更多额度。',
			timeout: '搜索超时（秒）',
			timeoutHint: '一次搜索最长允许花多久。默认为 12 秒。',
			snippetChars: '摘要上限（字符）',
			snippetCharsHint: '单个来源摘要的长度上限。设为 0 表示保留 Tavily 原文。',
			baseURL: '端点',
			baseURLHint: '请求发往哪里。未设置 allowCustomBaseURL 时只允许官方端点。',
			usage: '本次启动以来：搜索 {searches} 次（{cacheHits} 次来自缓存）、免密钥被拒 {refusals} 次、免密钥 {keyless}／密钥 {keyed} 次请求',
			credential: 'API 密钥',
			credentialHint: '存放在 Harness 的凭据库，不写入本插件的设置，保存后不会再显示。',
			credentialKeep: '留空表示保留现有密钥。',
			credentialEmpty: '可留空，将使用免密钥层。',
			credentialReadOnly: '这个凭据由其他地方提供，无法在这里更改。',
			credentialFrom: '来源：{source}',
			credentialClear: '清除密钥',
			credentialFailed: '凭据库拒绝了这次更改。',
			statusCooling: '免密钥冷却中（约剩 {minutes} 分钟）',
			statusReadyKeySet: '免密钥就绪；已设置密钥',
			statusReadyKeyMissing: '免密钥就绪；未设置密钥',
			statusKeylessUnused: '这个模式不使用免密钥层',
			statusBuiltinSet: '内置后端：已设置密钥',
			statusBuiltinMissing: '内置后端：未设置密钥',
			loading: '正在载入设置…',
			readOnly: '这个部署不允许更改这些设置。'
		};
		/** Traditional Chinese, offered as its own language pack rather than folded into `zh`. */
		const zhHant = {
			title: 'Tavily 網頁搜尋（免金鑰優先）',
			description: '透過 Tavily 搜尋網頁。沒有金鑰也能用；只有在免金鑰服務拒絕請求時，才會改用你的金鑰。',
			provider: '搜尋服務',
			'provider.tavily': 'Tavily（本外掛）',
			'provider.deepseek-official': 'DSH 內建（DeepSeek）',
			providerHint: '由哪個後端處理 web_search。選擇內建服務時，它自己的「網頁搜尋」卡片會重新出現。',
			mode: '憑證模式',
			'mode.keyless-first': '免金鑰優先，被拒時改用金鑰',
			'mode.key-first': '優先使用金鑰',
			'mode.keyless-only': '僅使用免金鑰',
			'mode.key-only': '僅使用金鑰',
			modeHint: '「免金鑰優先」會先嘗試 Tavily 的免金鑰服務，被拒時才改用你的金鑰；「僅使用」模式不會切換。',
			cooldown: '免金鑰冷卻時間（分鐘）',
			cooldownHint: '免金鑰服務被拒後要跳過多久。設為 0 表示不冷卻。',
			language: '語言',
			'language.auto': '與 Harness 介面語言一致',
			languageHint: '適用於這張卡片，以及本外掛在對話中顯示的提示。',
			unsaved: '尚未儲存',
			saveFailed: '儲存失敗，已保留你的修改。',
			save: '儲存',
			saving: '儲存中…',
			discard: '放棄修改',
			unavailable: '這個部署沒有開放這些設定。',
			probe: '測試連線',
			probing: '測試中…',
			probeUnavailable: '這個部署沒有提供測試通道。',
			probeFailed: '測試無法執行。',
			'probeTier.keyless': '免金鑰層',
			'probeTier.key': '你的金鑰',
			'probeTier.deepseek-official': '內建後端',
			'probeState.ok': '可用',
			'probeState.refused': '被拒絕',
			'probeState.missing': '沒有金鑰',
			'probeState.skipped': '未測試',
			'probeState.error': '失敗',
			'probeReason.mode': '這個模式不使用這一層',
			'probeReason.cooldown': '冷卻中',
			'probeCode.invalid_key': '金鑰被拒絕',
			'probeCode.keyless_refused': '免金鑰層拒絕了請求',
			'probeCode.rate_limited': '被限流',
			'probeCode.no_results': '沒有回傳結果集',
			'probeCode.quota_exceeded': '餘額不足',
			'probeCode.upstream_error': 'Tavily 暫時不可用',
			'probeCode.unreachable': '連不上',
			'probeCode.timeout': '逾時',
			'probeCode.credential_missing': '沒有解析到憑證',
			'probeCode.credential_failed': '憑證讀取失敗',
			'probeCode.bad_base': '端點無法解析',
			'probeCode.provider_error': '後端回報錯誤',
			probeCooldownStarted: '免金鑰層被拒，已啟動冷卻。',
			probeCooldownActive: '免金鑰層正在冷卻中。',
			probeFallback: '首選層被拒，由備援層完成這次請求。',
			depth: '搜尋深度',
			'depth.basic': 'basic',
			'depth.advanced': 'advanced（更貴）',
			depthHint: 'Tavily 的 search_depth。advanced 回傳更完整的摘要，也消耗更多額度。',
			maxResults: '每次搜尋結果數',
			maxResultsHint: '呼叫方未指定時使用。Tavily 文件記載的上限是 20。',
			includeAnswer: '要求 LLM 生成回答',
			includeAnswerHint: 'Tavily 的 include_answer。每次搜尋消耗更多額度。',
			timeout: '搜尋逾時（秒）',
			timeoutHint: '一次搜尋最長允許花多久。預設為 12 秒。',
			snippetChars: '摘要上限（字元）',
			snippetCharsHint: '單個來源摘要的長度上限。設為 0 表示保留 Tavily 原文。',
			baseURL: '端點',
			baseURLHint: '請求發往哪裡。未設定 allowCustomBaseURL 時只允許官方端點。',
			usage: '本次啟動以來：搜尋 {searches} 次（{cacheHits} 次來自快取）、免金鑰被拒 {refusals} 次、免金鑰 {keyless}／密鑰 {keyed} 次請求',
			credential: 'API 金鑰',
			credentialHint: '存放在 Harness 的憑證庫，不寫入本外掛的設定，儲存後不會再顯示。',
			credentialKeep: '留空表示保留現有金鑰。',
			credentialEmpty: '可留空，將使用免金鑰層。',
			credentialReadOnly: '這個憑證由其他地方提供，無法在這裡更改。',
			credentialFrom: '來源：{source}',
			credentialClear: '清除金鑰',
			credentialFailed: '憑證庫拒絕了這次更改。',
			statusCooling: '免金鑰冷卻中（約剩 {minutes} 分鐘）',
			statusReadyKeySet: '免金鑰就緒；已設定金鑰',
			statusReadyKeyMissing: '免金鑰就緒；未設定金鑰',
			statusKeylessUnused: '這個模式不使用免金鑰層',
			statusBuiltinSet: '內建後端：已設定金鑰',
			statusBuiltinMissing: '內建後端：未設定金鑰',
			loading: '正在載入設定…',
			readOnly: '這個部署不允許變更這些設定。'
		};

		/**
		 * The language pack this card adds to the harness catalog. `zh` and `en` are
		 * built in; this is ours.
		 *
		 * It is a pack rather than a variant of `zh` because the harness reads bare
		 * `zh` as Simplified. Registering the script tag — and deliberately not a
		 * region tag like `zh-TW` — keeps the default where it belongs: a browser
		 * reporting `zh-TW` or `zh-HK` still matches the `zh` primary subtag and
		 * opens in Simplified, and a Traditional reader opts in by picking 繁體中文.
		 */
		const TRADITIONAL_PACK = { id: 'zh-Hant', label: '繁體中文', fallback: 'zh' };

		/**
		 * The packs this card can render itself in, keyed by its own `language` field.
		 * `auto` is deliberately absent: it means "ask the shell", which is the `t`
		 * path rather than a table lookup.
		 */
		const DICTS = { en, zh, 'zh-Hant': zhHant };
		/**
		 * Options for the card's own language selector. Each language is named in
		 * itself, so a reader can find their own without reading the current one;
		 * `auto` borrows the active pack's wording instead.
		 */
		const LANGUAGE_OPTIONS = [
			{ value: LANGUAGE_AUTO },
			{ value: 'zh', native: '中文' },
			{ value: 'zh-Hant', native: '繁體中文' },
			{ value: 'en', native: 'English' }
		];

		/** Client-side services this card needs before it can register. */
		const inject = ['slots', 'locale', 'remote', 'remote.credentials', 'configForms'];

		function apply(ctx) {
			ctx.effect(() => injectCss(), 'dsh-tavily card css');
			ctx.effect(() => ctx.locale.register(NAMESPACE, { en, zh, 'zh-Hant': zhHant }), 'dsh-tavily locale');
			ctx.effect(() => ctx.locale.addLanguage(TRADITIONAL_PACK), 'dsh-tavily language pack');
			const remote = typeof ctx.get === 'function' ? ctx.get('remote') : undefined;
			// The row's form is served under the row id; claim its place on the row
			// through the keyed slot, and read the form once the namespace is served.
			ctx.effect(() => ctx.configForms.whileServed([ROW_NAMESPACE], () =>
				ctx.slots.inject('plugins.row.config', () =>
					ctx.slots.register(
						{
							name: 'plugins.row.config',
							key: ROW_CONFIG_KEY,
							priority: 30,
							locale: NAMESPACE
						},
						createCard(ctx.configForms.get(ROW_NAMESPACE), remote)
					)
				)
			), 'dsh-tavily settings card');
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.PROBE_STALE_FIELDS = PROBE_STALE_FIELDS;
		return module.exports;
	}
});
