// Flight computer maths. Pure functions: no DOM, so they can be tested with node.
// Units: knots, degrees, feet, hPa, degrees C unless a name says otherwise.

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const A0 = 661.4786; // speed of sound at sea level ISA, kt
export const FT_PER_NM = 6076.12;

export const norm360 = (d) => ((d % 360) + 360) % 360;
export const norm180 = (d) => { const a = norm360(d); return a > 180 ? a - 360 : a; };

/* ---------- Wind ---------- */

// variationWest is positive for west variation, negative for east.
export const trueToMagnetic = (deg, variationWest) => norm360(deg + variationWest);

// Heading and groundspeed for a wanted track. Returns null if the track cannot be held.
export function headingAndGs({ track, tas, windDir, windSpeed }) {
	const rel = (windDir - track) * RAD;
	const s = (windSpeed * Math.sin(rel)) / tas;
	if (!(tas > 0) || Math.abs(s) > 1) return null;
	const wca = Math.asin(s);
	const gs = tas * Math.cos(wca) - windSpeed * Math.cos(rel);
	if (gs <= 0) return null;
	return { heading: norm360(track + wca * DEG), wca: wca * DEG, gs };
}

const vec = (dir, len) => [len * Math.sin(dir * RAD), len * Math.cos(dir * RAD)];
const polar = ([x, y]) => ({ dir: norm360(Math.atan2(x, y) * DEG), len: Math.hypot(x, y) });

// Wind from what the aircraft is doing: air vector minus ground vector is where the wind comes from.
export function findWind({ heading, tas, track, gs }) {
	const a = vec(heading, tas), g = vec(track, gs);
	const w = polar([a[0] - g[0], a[1] - g[1]]);
	return { windDir: w.len < 0.05 ? 0 : w.dir, windSpeed: w.len };
}

// TAS and heading needed to make a groundspeed along a track.
export function requiredTas({ track, gs, windDir, windSpeed }) {
	const g = vec(track, gs), w = vec(windDir, windSpeed);
	const a = polar([g[0] + w[0], g[1] + w[1]]);
	return { tas: a.len, heading: a.dir };
}

// cross > 0 means from the right; head < 0 means tailwind.
export function runwayWind({ runway, windDir, windSpeed }) {
	const rel = norm180(windDir - runway);
	return { angle: rel, cross: windSpeed * Math.sin(rel * RAD), head: windSpeed * Math.cos(rel * RAD) };
}

// "23", "23L" -> 230. Three digits are an exact heading: "233" -> 233.
export function parseRunway(text) {
	const m = String(text).trim().toUpperCase().match(/^(\d{1,3})\s*([LRC])?$/);
	if (!m) return null;
	const n = Number(m[1]);
	if (m[1].length === 3) return n <= 360 ? n : null;
	return n >= 1 && n <= 36 ? n * 10 : null;
}

/* ---------- Atmosphere and airspeed ---------- */

export const pressureAltitude = (elevationFt, qnh) =>
	elevationFt + 145366.45 * (1 - (qnh / 1013.25) ** 0.190284);

export const isaTemp = (pa) => Math.max(-56.5, 15 - 0.0019812 * pa);

// Pressure ratio up to 65,000 ft.
export const pressureRatio = (pa) => pa <= 36089
	? (1 - 6.87559e-6 * pa) ** 5.25588
	: 0.223361 * Math.exp(-4.80634e-5 * (pa - 36089));

export function densityAltitude(pa, oat) {
	const sigma = pressureRatio(pa) / ((oat + 273.15) / 288.15);
	return 145442.16 * (1 - sigma ** 0.234969);
}

// Outside air temperature from an indicated (rise-affected) temperature at a Mach number.
export const staticTemp = (indicated, mach, k = 1) => (indicated + 273.15) / (1 + 0.2 * k * mach * mach) - 273.15;

export function machFromCas(cas, pa) {
	const qc0 = (1 + 0.2 * (cas / A0) ** 2) ** 3.5 - 1;
	return Math.sqrt(5 * ((qc0 / pressureRatio(pa) + 1) ** (2 / 7) - 1));
}

export const tasFromMach = (mach, oat) => mach * A0 * Math.sqrt((oat + 273.15) / 288.15);
export const machFromTas = (tas, oat) => tas / (A0 * Math.sqrt((oat + 273.15) / 288.15));

export function casFromTas(tas, pa, oat) {
	const mach = machFromTas(tas, oat);
	const qc = ((1 + 0.2 * mach * mach) ** 3.5 - 1) * pressureRatio(pa);
	return { cas: A0 * Math.sqrt(5 * ((qc + 1) ** (2 / 7) - 1)), mach };
}

// Cold air puts you lower than the altimeter says. Station is where the QNH comes from.
export function trueAltitude({ indicated, stationElev, qnh, oat }) {
	const pa = pressureAltitude(indicated, qnh);
	return stationElev + (indicated - stationElev) * ((oat + 273.15) / (isaTemp(pa) + 273.15));
}

export const cloudBaseAgl = (temp, dewpoint) => (temp - dewpoint) * 400;

/* ---------- Time, climb, descent, navigation ---------- */

// Up to two digits are minutes: "45". Three or more are hours and minutes: "130" = "1:30".
// "0:07:30" = 7 min 30 s. Returns hours.
export function parseTime(text) {
	const t = String(text).trim();
	if (/^\d{3,}$/.test(t)) {
		const hm = t.match(/^(\d+)([0-5]\d)$/);
		return hm ? Number(hm[1]) + Number(hm[2]) / 60 : null;
	}
	if (/^\d+(\.\d+)?$/.test(t)) return Number(t) / 60;
	const m = t.match(/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/);
	return m ? Number(m[1]) + Number(m[2]) / 60 + Number(m[3] || 0) / 3600 : null;
}

export function formatTime(hours) {
	if (!Number.isFinite(hours) || hours < 0) return null;
	const s = Math.round(hours * 3600);
	const pad = (n) => String(n).padStart(2, '0');
	return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

// As parseTime, for logbook totals: digits after a dot are minutes, so "17456.43" = 17456 h 43.
export function parseLogTime(text) {
	const t = String(text).trim();
	if (!/[.,]/.test(t)) return parseTime(t);
	const m = t.match(/^(\d*)[.,]([0-5]\d)$/);
	return m ? Number(m[1]) + Number(m[2]) / 60 : null;
}

// Adds and subtracts times. Each entry is hours with a sign of 1 or -1.
export const addTimes = (entries) => entries.reduce((total, e) => total + e.sign * e.hours, 0);

// h:mm, with seconds only when there are some, and a minus sign when below zero.
export function formatDuration(hours) {
	const text = formatTime(Math.abs(hours)).replace(/:00$/, '');
	return hours < 0 && text !== '0:00' ? `−${text}` : text;
}

/* ---------- Jet rules of thumb ---------- */

export const satRule = (tat, mach) => tat - 100 * (mach - 0.5);
export const levelOffLead = (rate) => (2 * rate) / 10; // ft, from ft/min
export const rollOutLead = (bank) => bank / 3; // degrees
export const radarHeight = (tilt, nm) => tilt * nm * 100; // ft above (or below) the aircraft
export const driftRule = (crosswind, mach) => crosswind / (10 * mach); // degrees
export const driftAngle = (crosswind, tas) => Math.abs(crosswind) > tas ? null : Math.asin(crosswind / tas) * DEG;

// Minutes outbound for a base turn: 36 over the angle between the outbound track and the reciprocal of final.
export function outboundMinutes(finalCourse, outbound) {
	const angle = Math.abs(norm180(outbound - (finalCourse + 180)));
	return angle < 0.5 ? null : { angle, minutes: 36 / angle };
}

export const visibilityRule = (mdh) => 6 * mdh; // metres, from minimum descent height in feet
export const tasRule = (ias, fl) => ias + fl / 2;
export const descentRule = (fromFt, toFt) => Math.abs(fromFt - toFt) / 100 / 3; // NM
export const finalRateRule = (gs) => gs * 5; // ft/min on a 3 degree path
export const rateForAngle = (gs, deg) => (gs * FT_PER_NM * Math.tan(deg * RAD)) / 60;
export const rateToReach = (change, nm, gs) => ((gs / 60) * change) / nm; // ft/min; gs / 60 is the sixty factor
export const gradientRule = (deg) => (10 * deg) / 6; // per cent
export const gradientPercent = (deg) => 100 * Math.tan(deg * RAD);
export const crosswindRule = (wind, angle) => (wind * Math.min(100, angle + 20)) / 100;

// Cold temperature correction: 4% of the height above the airfield for each 10 degrees below ISA.
// Never negative: warm air is left uncorrected.
export const coldCorrection = ({ height, elevation, oat }) =>
	Math.max(0, height) * 0.004 * Math.max(0, isaTemp(elevation) - oat);

// Track error from distance off track. toGo is optional.
export function oneInSixty({ off, gone, toGo }) {
	const opening = Math.atan(off / gone) * DEG;
	const closing = toGo > 0 ? Math.atan(off / toGo) * DEG : null;
	return { opening, closing, total: closing === null ? null : opening + closing };
}

export function pointOfNoReturn({ endurance, gsOut, gsHome }) {
	const time = (endurance * gsHome) / (gsOut + gsHome);
	return { time, distance: time * gsOut };
}

export function criticalPoint({ distance, gsOn, gsBack }) {
	const fromStart = (distance * gsBack) / (gsOn + gsBack);
	return { distance: fromStart, time: fromStart / gsOn };
}

// ICAO 70/110 degree sectors. turns is 'R' (standard) or 'L'.
export function holdingEntry({ inbound, heading, turns }) {
	const outbound = norm360(inbound + 180);
	let diff = norm180(outbound - heading);
	if (turns === 'L') diff = -diff;
	const entry = diff > 0 && diff <= 70 ? 'Teardrop' : diff <= 0 && diff >= -110 ? 'Parallel' : 'Direct';
	const teardropHeading = norm360(outbound + (turns === 'L' ? 30 : -30));
	return { entry, outbound, teardropHeading };
}

export function weightAndBalance(rows) {
	let weight = 0, moment = 0;
	for (const r of rows) { weight += r.weight; moment += r.weight * r.arm; }
	return { weight, moment, cg: weight ? moment / weight : null };
}

/* ---------- Units ---------- */

// Each group converts through its first unit. Value = how many base units one of these is.
export const UNITS = {
	Distance: { NM: 1, km: 1 / 1.852, 'statute mi': 1.609344 / 1.852 },
	Height: { ft: 1, m: 1 / 0.3048 },
	Weight: { kg: 1, lb: 0.45359237 },
	Volume: { litres: 1, 'US gal': 3.785411784, 'Imp gal': 4.54609 },
	Speed: { kt: 1, 'km/h': 1 / 1.852, mph: 1.609344 / 1.852, 'm/s': 3.6 / 1.852 },
	Pressure: { hPa: 1, inHg: 33.863886 },
};

export const convert = (group, value, from, to) => (value * UNITS[group][from]) / UNITS[group][to];
export const cToF = (c) => c * 9 / 5 + 32;
export const fToC = (f) => (f - 32) * 5 / 9;

// Typical densities, kg per litre.
export const FUELS = { Avgas: 0.72, 'Jet A-1': 0.8 };
