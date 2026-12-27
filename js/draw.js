// Small SVG drawings. Blue (.wind) is always the wind.
const RAD = Math.PI / 180;
const pt = (dir, len, [x, y] = [0, 0]) => [x + len * Math.sin(dir * RAD), y - len * Math.cos(dir * RAD)];
const f = (n) => n.toFixed(1);

function arrow(a, b, cls) {
	const dir = Math.atan2(b[0] - a[0], a[1] - b[1]) / RAD;
	const head = [b, pt(dir + 155, 11, b), pt(dir - 155, 11, b)].map((p) => p.map(f).join(',')).join(' ');
	const stem = pt(dir + 180, 8, b);
	return `<line class="${cls}" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(stem[0])}" y2="${f(stem[1])}"/><polygon class="${cls}" points="${head}"/>`;
}

const svg = (box, label, body) => `<svg class="drawing" viewBox="${box}" role="img" aria-label="${label}">${body}</svg>`;

// The runway runs up the screen; the wind arrow blows in from its direction relative to the runway.
export function runway(angle, name, label) {
	const c = [150, 130];
	const from = pt(angle, 118, c), to = pt(angle, 46, c);
	return svg('0 0 300 260', label, `
		<rect class="tarmac" x="122" y="12" width="56" height="236" rx="6"/>
		<line class="centre" x1="150" y1="30" x2="150" y2="200"/>
		<text class="rwy" x="150" y="234">${name}</text>
		<path class="plane" d="M150 108l5 16 20 10v6l-21-5-1 14 7 6v4l-10-3-10 3v-4l7-6-1-14-21 5v-6l20-10z"/>
		${arrow(from, to, 'wind')}`);
}

// Heading (dashed) plus wind (blue) gives track (solid). North up.
export function triangle({ heading, tas, track, gs }, label) {
	const o = [0, 0], air = pt(heading, tas), ground = pt(track, gs);
	const xs = [0, air[0], ground[0]], ys = [0, air[1], ground[1]];
	const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
	const s = Math.min(240 / (w || 1), 200 / (h || 1));
	const move = ([x, y]) => [150 + (x - (Math.min(...xs) + w / 2)) * s, 130 + (y - (Math.min(...ys) + h / 2)) * s];
	const windy = Math.hypot(ground[0] - air[0], ground[1] - air[1]) * s > 12;
	return svg('0 0 300 260', label, `
		<text class="north" x="16" y="22">N</text><path class="north" d="M16 46V28m-4 5l4-5 4 5"/>
		${arrow(move(o), move(air), 'air')}
		${windy ? arrow(move(air), move(ground), 'wind') : ''}
		${arrow(move(o), move(ground), 'ground')}
		<circle class="dot" cx="${f(move(o)[0])}" cy="${f(move(o)[1])}" r="4"/>`);
}

// Fix at the centre of the turn end, inbound course drawn up the screen, then rotated to north up.
export function holding({ inbound, heading, turns }, label) {
	const side = turns === 'L' ? -1 : 1;
	const r = 30 * side, sweep = turns === 'L' ? 0 : 1;
	const track = `M0 90V0A${Math.abs(r)} ${Math.abs(r)} 0 0 ${sweep} ${2 * r} 0V90A${Math.abs(r)} ${Math.abs(r)} 0 0 ${sweep} 0 90Z`;
	const from = pt(heading + 180, 65);
	// The small arrowhead shows which way the inbound leg is flown.
	return svg('-125 -125 250 250', label, `
		<g transform="rotate(${inbound})"><g transform="translate(${-r} -45)"><path class="hold" d="${track}"/><path class="way" d="M-7 52L0 40l7 12z"/></g></g>
		<g transform="rotate(${inbound}) translate(${-r} -45) rotate(${-inbound})">
			${arrow(from, [0, 0], 'ground')}<circle class="dot" r="5"/>
		</g>`);
}
