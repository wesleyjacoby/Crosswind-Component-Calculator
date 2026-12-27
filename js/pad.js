// A large number pad for touch screens, so the phone keyboard never covers the answer.
// Inputs opt in with data-pad="number" | "signed" | "time". Add data-auto to move on after three digits.
// With a mouse and keyboard nothing changes.
const touch = matchMedia('(pointer: coarse)');

let pad, target;
// True until the first key after arriving in a field: that key replaces what was there.
let fresh = false;

function setFresh(on) {
	fresh = on;
	target?.classList.toggle('fresh', on && target.value !== '');
}

const inputs = () => [...document.querySelectorAll('#screen input[data-pad]')].filter((i) => i.offsetParent);
const changed = () => target.dispatchEvent(new Event('input', { bubbles: true }));

function type(text) {
	if (fresh) target.value = '';
	setFresh(false);
	target.setRangeText(text, target.selectionStart, target.selectionEnd, 'end');
	changed();
	if (target.dataset.auto !== undefined && /^\d{3}$/.test(target.value)) next();
}

function erase() {
	if (fresh) { setFresh(false); target.value = ''; changed(); return; }
	const end = target.selectionEnd;
	const start = target.selectionStart === end ? Math.max(0, end - 1) : target.selectionStart;
	target.setRangeText('', start, end, 'end');
	changed();
}

function flipSign() {
	setFresh(false);
	target.value = target.value.startsWith('-') ? target.value.slice(1) : `-${target.value}`;
	target.setSelectionRange(target.value.length, target.value.length);
	changed();
}

function next() {
	const all = inputs();
	const after = all[all.indexOf(target) + 1];
	if (after) after.focus();
	else finish();
}

// The last field is filled in: put the pad away and show the answers. "Done" only puts it away.
function finish() {
	close();
	requestAnimationFrame(() => document.querySelector('#screen .result:not(.empty)')?.scrollIntoView({
		behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
	}));
}

export function close() {
	setFresh(false);
	target?.blur();
	target = null;
	if (pad) pad.hidden = true;
	document.body.classList.remove('padded');
}

function build() {
	pad = document.createElement('div');
	pad.className = 'pad';
	pad.hidden = true;
	pad.setAttribute('role', 'group');
	pad.setAttribute('aria-label', 'Number pad');
	const layout = ['7', '8', '9', 'Delete', '4', '5', '6', 'extra', '1', '2', '3', 'Done', 'point', '0', 'Next'];
	for (const name of layout) {
		const key = document.createElement('button');
		key.type = 'button';
		key.dataset.key = name;
		key.textContent = name;
		pad.append(key);
	}
	// Keep the focus in the field while a key is pressed.
	pad.addEventListener('pointerdown', (e) => e.preventDefault());
	pad.addEventListener('mousedown', (e) => e.preventDefault());
	pad.addEventListener('click', (e) => {
		const name = e.target.closest('button')?.dataset.key;
		if (!name || !target) return;
		if (name === 'Delete') erase();
		else if (name === 'Next') next();
		else if (name === 'Done') close();
		else if (name === 'point') type(target.dataset.pad === 'time' ? ':' : '.');
		else if (name === 'extra') {
			if (target.dataset.pad === 'signed') flipSign();
			else { target.value = ''; changed(); }
		} else type(name);
	});
	document.body.append(pad);
}

function open(input) {
	if (!pad) build();
	setFresh(false);
	target = input;
	setFresh(true);
	const last = !inputs()[inputs().indexOf(input) + 1];
	pad.querySelector('[data-key=point]').textContent = input.dataset.pad === 'time' ? ':' : '.';
	pad.querySelector('[data-key=extra]').textContent = input.dataset.pad === 'signed' ? '+/−' : 'Clear';
	pad.querySelector('[data-key=Next]').textContent = last ? 'Finish' : 'Next';
	pad.hidden = false;
	document.body.classList.add('padded');
	requestAnimationFrame(() => {
		if (target === input) input.scrollIntoView({ block: 'center' });
	});
}

// Call for every input that should use the pad.
export function usePad(input, kind, auto) {
	input.dataset.pad = kind;
	if (auto) input.dataset.auto = '';
	if (touch.matches) input.inputMode = 'none';
}

// Tapping a field always means "type a new value", also when it is already selected.
document.addEventListener('pointerdown', (e) => { if (e.target === target) setFresh(true); });

document.addEventListener('focusin', (e) => {
	if (touch.matches && e.target.dataset?.pad) open(e.target);
	else if (pad && !pad.contains(e.target)) { pad.hidden = true; document.body.classList.remove('padded'); }
});
document.addEventListener('focusout', (e) => {
	if (e.target !== target) return;
	setTimeout(() => { if (target && document.activeElement !== target && !document.activeElement?.dataset?.pad) close(); });
});
