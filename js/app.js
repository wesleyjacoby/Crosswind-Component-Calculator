import { calculators } from './calculators.js';
import * as E from './e6b.js';
import { usePad, close as closePad } from './pad.js';

const $ = (sel, root = document) => root.querySelector(sel);
function h(tag, props = {}, ...children) {
	const el = Object.assign(document.createElement(tag), props);
	el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
	return el;
}

// Typed values are kept on this device only. Storage can be blocked, so never rely on it.
const KEY = 'e6b.values';
let values = {};
try { values = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* start empty */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(values)); } catch { /* not saved */ } };

let stopTicking = () => {};

// On leaving a time field, show how it was read: 0802 becomes 8:02.
function tidyTime(input, store, parse = E.parseTime) {
	input.addEventListener('blur', () => {
		const hours = input.value.trim() ? parse(input.value) : null;
		if (hours === null) return;
		input.value = E.formatDuration(hours);
		store(input.value);
		save();
	});
}

/* ---------- List ---------- */
function buildList() {
	const nav = $('#list');
	let group;
	for (const c of calculators) {
		if (c.group !== group) {
			group = c.group;
			nav.append(h('h2', { textContent: group }), h('ul', { className: 'group' }));
		}
		const link = h('a', { className: 'item', href: `#/${c.id}` }, h('b', { textContent: c.title }), h('small', { textContent: c.blurb }));
		link.dataset.id = c.id;
		nav.lastElementChild.append(h('li', {}, link));
	}
}

/* ---------- Ordinary calculators ---------- */
function parse(field, raw) {
	const text = String(raw ?? '').trim().replace(',', '.');
	if (!text) return { value: undefined };
	if (field.type === 'time') {
		const t = E.parseTime(text);
		return t === null ? { error: 'Use h:mm (130 or 1:30), or minutes (45).' } : { value: t };
	}
	if (field.type === 'runway') {
		const r = E.parseRunway(text);
		return r === null ? { error: 'Use 01 to 36, or a heading such as 233.' } : { value: r };
	}
	const n = Number(text);
	if (!Number.isFinite(n)) return { error: 'Enter a number.' };
	if (field.min !== undefined && n < field.min) return { error: `Must be ${field.min} or more.` };
	if (field.max !== undefined && n > field.max) return { error: `Must be ${field.max} or less.` };
	return { value: n };
}

function renderCalculator(calc, root) {
	const form = h('form', { className: 'fields', onsubmit: (e) => e.preventDefault(), autocomplete: 'off', noValidate: true });
	const out = h('div', { className: 'result' });
	out.setAttribute('aria-live', 'polite');
	// On a phone the result sits below the fields, so the main answer is repeated at the top while it is out of view.
	const peek = h('div', { className: 'peek' });
	peek.setAttribute('aria-hidden', 'true');
	const rows = new Map();

	function update() {
		const v = {};
		let missing = false, bad = false;
		for (const field of calc.fields) {
			const row = rows.get(field);
			if (field.type === 'pick') {
				v[field.k] = field.options.includes(values[field.k]) ? values[field.k] : field.def;
			}
			row.hidden = field.when ? !field.when(v) : false;
			if (row.hidden || field.type === 'pick') continue;
			const { value, error } = parse(field, values[field.k]);
			const note = $('.error', row);
			note.textContent = error || '';
			$('input', row).setAttribute('aria-invalid', error ? 'true' : 'false');
			if (error) bad = true;
			else if (value === undefined) missing ||= !field.optional;
			else v[field.k] = value;
		}
		const result = bad || missing ? null : calc.run(v);
		const main = (result?.rows || []).slice(0, 2).map((r) => h('span', { className: r.tone || '' },
			h('small', { textContent: r.label }), h('b', { textContent: r.unit ? `${r.value} ${r.unit}` : r.value })));
		// The bar covers the heading, so it names the screen itself. With no answer it stays empty, and hidden.
		peek.replaceChildren(...(main.length ? [h('strong', { textContent: calc.title }), ...main] : []));
		out.replaceChildren();
		out.classList.toggle('empty', !result);
		if (!result) {
			out.append(h('p', { textContent: bad ? 'Check the fields marked above.' : calc.blurb === 'Enter any two' ? 'Enter any two values.' : 'Your result shows here as you type.' }));
		} else if (result.error) {
			out.append(h('p', { className: 'warn', textContent: result.error }));
		} else {
			const list = h('dl');
			for (const r of result.rows) {
				list.append(h('div', { className: r.tone || '' },
					h('dt', { textContent: r.label }),
					h('dd', {}, h('b', { textContent: r.value }), r.unit && h('span', { textContent: ` ${r.unit}` }), r.note && h('small', { textContent: r.note }))));
			}
			out.append(list);
			if (result.drawing) out.insertAdjacentHTML('beforeend', result.drawing);
		}
	}

	for (const field of calc.fields) {
		const id = `f-${field.k}`;
		let row;
		if (field.type === 'pick') {
			row = h('fieldset', {}, h('legend', { textContent: field.label }));
			const set = h('div', { className: 'pick' });
			for (const option of field.options) {
				const radio = h('input', { type: 'radio', name: id, value: option, checked: (values[field.k] ?? field.def) === option,
					onchange: () => { values[field.k] = option; save(); update(); } });
				set.append(h('label', {}, radio, h('span', { textContent: option })));
			}
			row.append(set);
		} else {
			const input = h('input', { id, type: 'text', value: values[field.k] ?? '', enterKeyHint: 'next', spellcheck: false,
				inputMode: field.type === 'time' || field.type === 'runway' ? 'text' : 'decimal',
				oninput: () => { values[field.k] = input.value; save(); update(); } });
			usePad(input, field.type === 'time' ? 'time' : field.signed ? 'signed' : 'number', field.max === 360);
			if (field.type === 'time') tidyTime(input, (text) => { values[field.k] = text; });
			const box = h('div', { className: 'box' }, input, h('span', { className: 'unit', textContent: field.unit }));
			// Phone number pads have no minus key.
			if (field.signed) box.prepend(h('button', { type: 'button', className: 'sign', textContent: '+/−', ariaLabel: `Change the sign of ${field.label}`,
				onclick: () => { input.value = input.value.startsWith('-') ? input.value.slice(1) : `-${input.value}`; input.dispatchEvent(new Event('input')); input.focus(); } }));
			row = h('div', { className: 'field' },
				h('label', { htmlFor: id, textContent: field.optional ? `${field.label} (optional)` : field.label }), box,
				h('p', { className: 'error' }));
		}
		if (field.hint) row.append(h('p', { className: 'hint', textContent: field.hint }));
		rows.set(field, row);
		form.append(row);
	}

	form.append(h('button', { type: 'button', className: 'link', textContent: 'Clear these fields', onclick: () => {
		for (const field of calc.fields) delete values[field.k];
		save();
		show();
	} }));
	if (calc.note) form.append(h('p', { className: 'hint', textContent: calc.note }));
	root.append(peek, h('div', { className: 'work' }, form, out));
	update();
	const seen = new IntersectionObserver(([entry]) => peek.classList.toggle('away', entry.isIntersecting), { threshold: 0.15 });
	seen.observe(out);
	stopTicking = () => seen.disconnect();
}

/* ---------- Conversions ---------- */
const trim = (n) => Number.isFinite(n) ? String(Number(n.toFixed(Math.abs(n) >= 100 ? 1 : 3))) : '';

function converter(title, names, toBase, fromBase) {
	const card = h('section', { className: 'card' }, h('h3', { textContent: title }));
	const inputs = names.map((name) => {
		const input = h('input', { type: 'text', inputMode: 'decimal', id: `c-${title}-${name}` });
		usePad(input, title === 'Temperature' ? 'signed' : 'number');
		const box = h('div', { className: 'box' }, input, h('span', { className: 'unit', textContent: name }));
		if (title === 'Temperature') box.prepend(h('button', { type: 'button', className: 'sign', textContent: '+/−', ariaLabel: `Change the sign of ${name}`,
			onclick: () => { input.value = input.value.startsWith('-') ? input.value.slice(1) : `-${input.value}`; input.dispatchEvent(new Event('input')); } }));
		card.append(h('label', { className: 'sr', htmlFor: input.id, textContent: `${title} in ${name}` }), box);
		return input;
	});
	inputs.forEach((input, i) => input.addEventListener('input', () => {
		const text = input.value.trim().replace(',', '.');
		const base = text === '' || text === '-' ? null : toBase(Number(text), names[i]);
		inputs.forEach((other, j) => { if (j !== i) other.value = base === null ? '' : trim(fromBase(base, names[j])); });
	}));
	return card;
}

function renderConvert(root) {
	const grid = h('div', { className: 'cards' });
	for (const [group, units] of Object.entries(E.UNITS)) {
		const names = Object.keys(units);
		grid.append(converter(group, names, (v, n) => E.convert(group, v, n, names[0]), (b, n) => E.convert(group, b, names[0], n)));
	}
	grid.append(converter('Temperature', ['°C', '°F'], (v, n) => n === '°C' ? v : E.fToC(v), (b, n) => n === '°C' ? b : E.cToF(b)));
	for (const [fuel, density] of Object.entries(E.FUELS)) {
		const litres = { litres: 1, 'US gal': E.UNITS.Volume['US gal'], kg: 1 / density, lb: E.UNITS.Weight.lb / density };
		const card = converter(`${fuel} fuel`, Object.keys(litres), (v, n) => v * litres[n], (b, n) => b / litres[n]);
		card.append(h('p', { className: 'hint', textContent: `At a typical ${density.toFixed(2)} kg per litre.` }));
		grid.append(card);
	}
	const hms = h('input', { type: 'text', id: 'c-hms' });
	const dec = h('input', { type: 'text', id: 'c-dec', inputMode: 'decimal' });
	usePad(hms, 'time');
	tidyTime(hms, () => {});
	usePad(dec, 'number');
	hms.oninput = () => { const t = E.parseTime(hms.value); dec.value = t === null ? '' : trim(t); };
	dec.oninput = () => { const t = E.formatTime(Number(dec.value.replace(',', '.'))); hms.value = dec.value.trim() && t ? t : ''; };
	grid.append(h('section', { className: 'card' }, h('h3', { textContent: 'Time' }),
		h('label', { className: 'sr', htmlFor: 'c-hms', textContent: 'Time as h:mm:ss' }),
		h('div', { className: 'box' }, hms, h('span', { className: 'unit', textContent: 'h:mm:ss' })),
		h('label', { className: 'sr', htmlFor: 'c-dec', textContent: 'Time in decimal hours' }),
		h('div', { className: 'box' }, dec, h('span', { className: 'unit', textContent: 'hours' }))));
	root.append(grid);
}

/* ---------- Weight and balance ---------- */
const STARTING_ROWS = ['Empty aircraft', 'Pilot and front seat', 'Rear seats', 'Baggage', 'Fuel'];

function renderBalance(root) {
	values.balance ||= STARTING_ROWS.map((name) => ({ name, weight: '', arm: '' }));
	const body = h('div', { className: 'loads' });
	const out = h('div', { className: 'result' });
	out.setAttribute('aria-live', 'polite');
	const limits = values.limits ||= { max: '', fwd: '', aft: '' };
	const number = (t) => { const s = String(t).trim().replace(',', '.'); return s === '' || !Number.isFinite(Number(s)) ? null : Number(s); };

	function update() {
		save();
		const rows = values.balance.map((r) => ({ weight: number(r.weight), arm: number(r.arm) })).filter((r) => r.weight !== null && r.arm !== null);
		const half = values.balance.some((r) => (number(r.weight) === null) !== (number(r.arm) === null) && (r.weight || r.arm));
		out.replaceChildren();
		out.classList.toggle('empty', !rows.length);
		if (!rows.length) return out.append(h('p', { textContent: 'Enter a weight and arm for each load.' }));
		const t = E.weightAndBalance(rows);
		const max = number(limits.max), fwd = number(limits.fwd), aft = number(limits.aft);
		const heavy = max !== null && t.weight > max;
		const outside = t.cg !== null && ((fwd !== null && t.cg < fwd) || (aft !== null && t.cg > aft));
		const item = (label, value, tone, note) => h('div', { className: tone ? 'warn' : '' }, h('dt', { textContent: label }),
			h('dd', {}, h('b', { textContent: value }), note && h('small', { textContent: note })));
		out.append(h('dl', {},
			item('Total weight', trim(t.weight), heavy, heavy ? `${trim(t.weight - max)} over the maximum` : ''),
			item('Centre of gravity', t.cg === null ? '' : t.cg.toFixed(2), outside, outside ? 'outside the limits you entered' : ''),
			item('Total moment', trim(t.moment))));
		if (half) out.append(h('p', { className: 'warn', textContent: 'A row with only a weight or only an arm is not counted.' }));
	}

	const cell = (object, key, label, mode = 'decimal') => {
		const input = h('input', { type: 'text', inputMode: mode, value: object[key], ariaLabel: label, placeholder: label,
			oninput: () => { object[key] = input.value; update(); } });
		if (mode === 'decimal') usePad(input, 'signed');
		return input;
	};
	values.balance.forEach((row, i) => body.append(h('div', { className: 'load' },
		cell(row, 'name', 'Item', 'text'), cell(row, 'weight', 'Weight'), cell(row, 'arm', 'Arm'),
		h('button', { type: 'button', className: 'remove', textContent: 'Remove', ariaLabel: `Remove ${row.name || 'row'}`,
			onclick: () => { values.balance.splice(i, 1); save(); show(); } }))));

	const form = h('div', { className: 'fields' }, body,
		h('button', { type: 'button', className: 'link', textContent: 'Add a row', onclick: () => { values.balance.push({ name: '', weight: '', arm: '' }); save(); show(); } }),
		h('h3', { textContent: 'Limits (optional)' }),
		h('div', { className: 'load limits' }, cell(limits, 'max', 'Max wt'), cell(limits, 'fwd', 'Fwd CG'), cell(limits, 'aft', 'Aft CG')),
		h('button', { type: 'button', className: 'link', textContent: 'Clear all', onclick: () => { delete values.balance; delete values.limits; save(); show(); } }),
		h('p', { className: 'hint', textContent: 'Use one weight unit and one arm unit throughout. Arms and limits must come from your aircraft’s own weight and balance sheet. Limits that change with weight are not checked.' }));
	root.append(h('div', { className: 'work' }, form, out));
	update();
}

/* ---------- Adding and subtracting times ---------- */
function renderTimes(root) {
	values.times ||= [{ sign: 1, text: '' }, { sign: 1, text: '' }];
	const out = h('div', { className: 'result' });
	out.setAttribute('aria-live', 'polite');
	const peek = h('div', { className: 'peek' });
	peek.setAttribute('aria-hidden', 'true');
	const legs = h('div');

	function update() {
		save();
		const entries = [];
		let bad = false;
		values.times.forEach((leg, i) => {
			const hours = leg.text.trim() ? E.parseLogTime(leg.text) : undefined;
			if (hours === null) bad = true;
			else if (hours !== undefined) entries.push({ sign: leg.sign, hours });
			legs.children[i].querySelector('input').setAttribute('aria-invalid', hours === null ? 'true' : 'false');
		});
		const show = !bad && entries.length > 0;
		const total = show ? E.addTimes(entries) : 0;
		out.replaceChildren();
		out.classList.toggle('empty', !show);
		peek.replaceChildren(...(show ? [h('strong', { textContent: 'Flight Calculator' }),
			h('span', {}, h('small', { textContent: 'Total' }), h('b', { textContent: E.formatDuration(total) }))] : []));
		if (!show) return out.append(h('p', { textContent: bad ? 'Use 0835, 8:35 or 8.35. Minutes go from 00 to 59.' : 'Your total shows here as you type.' }));
		const row = (label, value) => h('div', {}, h('dt', { textContent: label }), h('dd', {}, h('b', { textContent: value })));
		const list = h('dl', {}, row('Total', E.formatDuration(total)));
		// Aircraft totals are often written with a dot, so give long totals that way too.
		if (Math.abs(total) >= 100) list.append(row('As hours.minutes', E.formatDuration(total).replace(/:(\d\d).*/, '.$1')));
		list.append(row('Decimal hours', (Math.round(total * 10) / 10).toFixed(1)));
		// Past midnight either way, also give the time on a 24 hour clock.
		if ((total < 0 || total >= 24) && Math.abs(total) < 48) list.append(row('On a 24 hour clock', E.formatDuration(((total % 24) + 24) % 24)));
		out.append(list);
	}

	values.times.forEach((leg, i) => {
		const input = h('input', { type: 'text', id: `t-${i}`, value: leg.text, ariaLabel: `Time ${i + 1}`, enterKeyHint: 'next',
			oninput: () => { leg.text = input.value; update(); } });
		usePad(input, 'time');
		tidyTime(input, (text) => { leg.text = text; }, E.parseLogTime);
		const op = h('button', { type: 'button', className: 'op' });
		const label = () => { op.textContent = leg.sign < 0 ? '−' : '+'; op.ariaLabel = `Time ${i + 1} is ${leg.sign < 0 ? 'subtracted' : 'added'}. Tap to change`; };
		op.onclick = () => { leg.sign = -leg.sign; label(); update(); };
		label();
		legs.append(h('div', { className: 'leg' }, op, h('div', { className: 'box' }, input, h('span', { className: 'unit', textContent: 'h:mm' }))));
	});

	const form = h('div', { className: 'fields' }, legs,
		h('button', { type: 'button', className: 'link', textContent: 'Add a time', onclick: () => { values.times.push({ sign: 1, text: '' }); save(); show(); } }),
		h('button', { type: 'button', className: 'link', textContent: 'Clear all', onclick: () => { delete values.times; save(); show(); } }),
		h('p', { className: 'hint', textContent: 'Type 0235, 2:35 or 2.35 for 2 hours 35 minutes: digits after a dot are minutes, not decimals. One or two digits on their own are minutes. Tap + to subtract instead.' }));
	root.append(peek, h('div', { className: 'work' }, form, out));
	update();
	const seen = new IntersectionObserver(([entry]) => peek.classList.toggle('away', entry.isIntersecting), { threshold: 0.15 });
	seen.observe(out);
	stopTicking = () => seen.disconnect();
}

/* ---------- Timer and clock ---------- */
// The stopwatch and countdown keep running while you use other screens.
const watch = { since: null, kept: 0 };
const down = { end: null, left: 0 };

function renderTimer(root) {
	const utc = h('b'), local = h('b');
	const swTime = h('b', { className: 'big' }), cdTime = h('b', { className: 'big' });
	const swButton = h('button', { type: 'button', className: 'primary' });
	const cdButton = h('button', { type: 'button', className: 'primary' });
	const minutes = h('input', { type: 'text', id: 'cd-min', value: values.countdown ?? '', inputMode: 'text', oninput: () => { values.countdown = minutes.value; save(); down.end = null; down.left = 0; tick(); } });
	usePad(minutes, 'time');
	tidyTime(minutes, (text) => { values.countdown = text; });
	const elapsed = () => watch.kept + (watch.since ? Date.now() - watch.since : 0);
	const remaining = () => down.end ? down.end - Date.now() : down.left || (E.parseTime(minutes.value) || 0) * 3600000;

	function tick() {
		const now = new Date();
		utc.textContent = now.toISOString().slice(11, 19);
		local.textContent = now.toTimeString().slice(0, 8);
		swTime.textContent = E.formatTime(Math.floor(elapsed() / 1000) / 3600);
		const left = remaining();
		cdTime.textContent = E.formatTime(Math.ceil(Math.max(0, left) / 1000) / 3600);
		const over = down.end && left <= 0;
		cdTime.parentElement.classList.toggle('warn', Boolean(over));
		swButton.textContent = watch.since ? 'Stop' : 'Start';
		cdButton.textContent = over ? 'Time is up. Reset' : down.end ? 'Pause' : 'Start';
	}
	swButton.onclick = () => {
		if (watch.since) { watch.kept = elapsed(); watch.since = null; } else watch.since = Date.now();
		tick();
	};
	cdButton.onclick = () => {
		if (down.end && remaining() <= 0) { down.end = null; down.left = 0; }
		else if (down.end) { down.left = remaining(); down.end = null; }
		else if (remaining() > 0) { down.end = Date.now() + remaining(); down.left = 0; }
		tick();
	};
	root.append(h('div', { className: 'cards' },
		h('section', { className: 'card' }, h('h3', { textContent: 'Clock' }),
			h('p', { className: 'clock' }, h('span', { textContent: 'UTC' }), utc),
			h('p', { className: 'clock' }, h('span', { textContent: 'Local' }), local)),
		h('section', { className: 'card' }, h('h3', { textContent: 'Stopwatch' }), h('p', {}, swTime), swButton,
			h('button', { type: 'button', className: 'link', textContent: 'Reset', onclick: () => { watch.since = null; watch.kept = 0; tick(); } })),
		h('section', { className: 'card' }, h('h3', { textContent: 'Countdown' }),
			h('label', { htmlFor: 'cd-min', textContent: 'h:mm, or minutes' }), h('div', { className: 'box' }, minutes),
			h('p', {}, cdTime), cdButton,
			h('button', { type: 'button', className: 'link', textContent: 'Reset', onclick: () => { down.end = null; down.left = 0; tick(); } }),
			h('p', { className: 'hint', textContent: 'No sound. Keep this screen in view to see when time is up.' }))));
	tick();
	const id = setInterval(tick, 250);
	stopTicking = () => clearInterval(id);
}

/* ---------- Routing ---------- */
const custom = { convert: renderConvert, balance: renderBalance, times: renderTimes, timer: renderTimer };
const wide = matchMedia('(min-width: 900px)');

function show(moved) {
	closePad();
	stopTicking();
	stopTicking = () => {};
	const id = location.hash.replace('#/', '');
	const calc = calculators.find((c) => c.id === id) || (wide.matches ? calculators[0] : null);
	document.body.classList.toggle('open', Boolean(calc));
	for (const a of document.querySelectorAll('#list a')) {
		if (a.dataset.id === calc?.id) a.setAttribute('aria-current', 'page');
		else a.removeAttribute('aria-current');
	}
	const root = $('#screen');
	root.replaceChildren();
	document.title = calc ? `${calc.title} · E6B` : 'E6B flight computer';
	if (!calc) return;
	const title = h('h1', { textContent: calc.title, tabIndex: -1 });
	root.append(h('a', { className: 'back', href: '#/', textContent: 'All calculators' }), title);
	if (calc.custom) custom[calc.custom](root);
	else renderCalculator(calc, root);
	if (moved === true) { window.scrollTo(0, 0); title.focus({ preventScroll: true }); }
}

buildList();
window.addEventListener('hashchange', () => show(true));
wide.addEventListener('change', () => show());
show();

/* ---------- Installing and updating ---------- */
$('#version').textContent = `Version ${window.VERSION}`;
// Safari on iPhone and iPad never offers to install, so say how.
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
$('#install').hidden = !apple || navigator.standalone === true;

async function watchForUpdates() {
	const sw = navigator.serviceWorker;
	const reg = await sw.register('sw.js', { updateViaCache: 'none' });
	const button = $('#update');
	let asked = false;
	// A new version that has downloaded waits here. With no controller this is the first visit, not an update.
	const offer = () => { button.hidden = !(reg.waiting && sw.controller); };
	const follow = () => reg.installing?.addEventListener('statechange', offer);
	offer();
	follow();
	reg.addEventListener('updatefound', follow);
	button.onclick = () => {
		if ((watch.since || down.end) && !confirm('Updating resets the stopwatch and countdown. Update now?')) return;
		asked = true;
		if (reg.waiting) reg.waiting.postMessage('update');
		else location.reload();
	};
	sw.addEventListener('controllerchange', () => { if (asked) location.reload(); });
	// An installed app can stay open for days, so look again whenever it comes back into view.
	document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => { /* offline */ }); });
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.E6B_PREVIEW) {
	watchForUpdates().catch(() => { /* works online without it */ });
}
