// What each screen asks for and what it shows. app.js turns this into the page.
import * as E from './e6b.js';
import * as draw from './draw.js';

const n0 = (x) => Math.round(x).toLocaleString('en-ZA').replace(/\s/g, ' ');
const n1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const deg = (x) => `${String(Math.round(E.norm360(x)) || 360).padStart(3, '0')}°`;

/* Field helpers. Fields with the same key share a value between screens. */
const num = (k, label, unit, extra) => ({ k, label, unit, ...extra });
const dir = (k, label, extra) => num(k, label, '°', { max: 360, min: 0, ...extra });
const speed = (k, label, extra) => num(k, label, 'kt', { min: 0, ...extra });
const temp = (k, label, extra) => num(k, label, '°C', { signed: true, ...extra });
const time = (k, label, extra) => ({ k, label, unit: 'h:mm or min', type: 'time', ...extra });
const pick = (k, label, options, extra) => ({ k, label, type: 'pick', options, def: options[0], ...extra });

const windDir = dir('windDir', 'Wind from');
const windSpeed = speed('windSpeed', 'Wind speed');
const track = dir('track', 'Track');
const tas = speed('tas', 'True airspeed', { min: 1 });
const variation = num('variation', 'Variation', '°', { optional: true, min: 0, max: 60 });
const variationSide = pick('varSide', 'Variation is', ['West', 'East']);
const westVar = (v) => (v.varSide === 'East' ? -1 : 1) * v.variation;
const pa = num('pa', 'Pressure altitude', 'ft', { signed: true, min: -2000, max: 60000 });
const casField = speed('cas', 'Calibrated airspeed', { min: 1, max: 700 });
const tempKind = pick('tempKind', 'Temperature is', ['Outside air', 'Indicated']);
const oatOf = (v, mach) => v.tempKind === 'Indicated' ? E.staticTemp(v.oat, mach) : v.oat;

const CANNOT = 'The wind is too strong to hold this track at this airspeed.';

export const calculators = [
	{ id: 'times', group: 'Calculator', title: 'Flight Calculator', blurb: 'Add and subtract flight times', custom: 'times' },

	{
		id: 'runway', group: 'Wind', title: 'Runway wind', blurb: 'Crosswind and headwind',
		fields: [
			{ k: 'rwy', label: 'Runway', type: 'runway', unit: 'e.g. 23 or 233' },
			windDir, windSpeed,
			speed('gust', 'Gusting', { optional: true }),
			pick('windRef', 'Wind direction is', ['Magnetic', 'True'], { hint: 'Tower and ATIS winds are magnetic. METAR and TAF winds are true.' }),
			{ ...variation, when: (v) => v.windRef === 'True', optional: false },
			{ ...variationSide, when: (v) => v.windRef === 'True' },
		],
		run(v) {
			const from = v.windRef === 'True' ? E.trueToMagnetic(v.windDir, westVar(v)) : v.windDir;
			const r = E.runwayWind({ runway: v.rwy, windDir: from, windSpeed: v.windSpeed });
			const g = v.gust > v.windSpeed ? E.runwayWind({ runway: v.rwy, windDir: from, windSpeed: v.gust }) : null;
			const side = (x) => Math.round(x) === 0 ? '' : x > 0 ? 'from the right' : 'from the left';
			const along = Math.round(r.head) < 0 ? 'Tailwind' : 'Headwind';
			const tone = along === 'Tailwind' ? 'warn' : '';
			const rows = [
				{ label: 'Crosswind', value: n0(Math.abs(r.cross)), unit: 'kt', note: side(r.cross) },
				{ label: along, value: n0(Math.abs(r.head)), unit: 'kt', tone },
			];
			if (g) rows.push(
				{ label: 'Gust crosswind', value: n0(Math.abs(g.cross)), unit: 'kt' },
				{ label: `Gust ${along.toLowerCase()}`, value: n0(Math.abs(g.head)), unit: 'kt', tone },
			);
			if (v.windRef === 'True') rows.push({ label: 'Wind, magnetic', value: deg(from) });
			const name = String(Math.round(v.rwy / 10) || 36).padStart(2, '0');
			return { rows, drawing: draw.runway(r.angle, name, `Wind ${Math.abs(Math.round(r.angle))} degrees ${r.angle < 0 ? 'left' : 'right'} of the runway heading`) };
		},
	},
	{
		id: 'heading', group: 'Wind', title: 'Heading and groundspeed', blurb: 'From track, airspeed and wind',
		fields: [track, tas, windDir, windSpeed, variation, { ...variationSide, when: (v) => v.variation !== undefined }],
		note: 'Track and wind must use the same north. Forecast winds are true, so enter a true track and add variation for the magnetic heading.',
		run(v) {
			const r = E.headingAndGs(v);
			if (!r) return { error: CANNOT };
			const rows = [
				{ label: 'Heading', value: deg(r.heading) },
				{ label: 'Groundspeed', value: n0(r.gs), unit: 'kt' },
				{ label: 'Wind correction', value: `${n0(Math.abs(r.wca))}°`, note: Math.round(r.wca) === 0 ? '' : r.wca > 0 ? 'right' : 'left' },
			];
			if (v.variation !== undefined) rows.push({ label: 'Magnetic heading', value: deg(E.trueToMagnetic(r.heading, westVar(v))) });
			return { rows, drawing: draw.triangle({ heading: r.heading, tas: v.tas, track: v.track, gs: r.gs }, 'Wind triangle') };
		},
	},
	{
		id: 'find-wind', group: 'Wind', title: 'Find the wind', blurb: 'From heading, track and groundspeed',
		fields: [dir('heading', 'Heading'), tas, track, speed('gs', 'Groundspeed', { min: 1 })],
		run(v) {
			const w = E.findWind(v);
			return {
				rows: [{ label: 'Wind from', value: Math.round(w.windSpeed) ? deg(w.windDir) : 'Calm' }, { label: 'Wind speed', value: n0(w.windSpeed), unit: 'kt' }],
				drawing: draw.triangle(v, 'Wind triangle'),
			};
		},
	},
	{
		id: 'required-tas', group: 'Wind', title: 'Airspeed needed', blurb: 'To make a groundspeed on a track',
		fields: [track, speed('gs', 'Groundspeed wanted', { min: 1 }), windDir, windSpeed],
		run(v) {
			const r = E.requiredTas(v);
			return {
				rows: [{ label: 'True airspeed', value: n0(r.tas), unit: 'kt' }, { label: 'Heading', value: deg(r.heading) }],
				drawing: draw.triangle({ heading: r.heading, tas: r.tas, track: v.track, gs: v.gs }, 'Wind triangle'),
			};
		},
	},

	{
		id: 'altitude', group: 'Altitude and airspeed', title: 'Pressure and density altitude', blurb: 'From elevation, QNH and temperature',
		fields: [
			num('elev', 'Elevation or altitude', 'ft', { signed: true, min: -2000, max: 45000 }),
			num('qnh', 'QNH', 'hPa', { min: 850, max: 1100 }),
			temp('oat', 'Outside air temperature', { min: -80, max: 60 }),
		],
		note: 'Density altitude assumes dry air. Humid air makes real performance a little worse.',
		run(v) {
			const p = E.pressureAltitude(v.elev, v.qnh);
			const isa = v.oat - E.isaTemp(p);
			return { rows: [
				{ label: 'Density altitude', value: n0(E.densityAltitude(p, v.oat)), unit: 'ft' },
				{ label: 'Pressure altitude', value: n0(p), unit: 'ft' },
				{ label: 'ISA deviation', value: `${isa >= 0 ? '+' : ''}${n0(isa)}`, unit: '°C' },
			] };
		},
	},
	{
		id: 'tas', group: 'Altitude and airspeed', title: 'True airspeed', blurb: 'From calibrated airspeed',
		fields: [casField, pa, temp('oat', 'Temperature', { min: -80, max: 60 }), tempKind],
		run(v) {
			const mach = E.machFromCas(v.cas, v.pa);
			const oat = oatOf(v, mach);
			return { rows: [
				{ label: 'True airspeed', value: n0(E.tasFromMach(mach, oat)), unit: 'kt' },
				{ label: 'Mach', value: mach.toFixed(2) },
				{ label: 'Density altitude', value: n0(E.densityAltitude(v.pa, oat)), unit: 'ft' },
				...(v.tempKind === 'Indicated' ? [{ label: 'Outside air temperature', value: n0(oat), unit: '°C' }] : []),
			] };
		},
	},
	{
		id: 'cas', group: 'Altitude and airspeed', title: 'Calibrated airspeed needed', blurb: 'To fly a true airspeed',
		fields: [tas, pa, temp('oat', 'Outside air temperature', { min: -80, max: 60 })],
		run(v) {
			const r = E.casFromTas(v.tas, v.pa, v.oat);
			return { rows: [{ label: 'Calibrated airspeed', value: n0(r.cas), unit: 'kt' }, { label: 'Mach', value: r.mach.toFixed(2) }] };
		},
	},
	{
		id: 'mach', group: 'Altitude and airspeed', title: 'Mach to true airspeed', blurb: 'From Mach and temperature',
		fields: [num('machNo', 'Mach number', 'M', { min: 0.01, max: 3 }), temp('oat', 'Temperature', { min: -80, max: 60 }), tempKind],
		run(v) {
			const oat = oatOf(v, v.machNo);
			return { rows: [{ label: 'True airspeed', value: n0(E.tasFromMach(v.machNo, oat)), unit: 'kt' }] };
		},
	},
	{
		id: 'true-altitude', group: 'Altitude and airspeed', title: 'True altitude', blurb: 'Correct for temperature',
		fields: [
			num('indicated', 'Indicated altitude', 'ft', { signed: true, min: -2000, max: 45000 }),
			num('stationElev', 'QNH station elevation', 'ft', { signed: true, min: -2000, max: 15000 }),
			num('qnh', 'QNH', 'hPa', { min: 850, max: 1100 }),
			temp('oat', 'Temperature at your altitude', { min: -80, max: 60 }),
		],
		note: 'An estimate for planning. In cold air you are lower than the altimeter shows.',
		run(v) {
			const t = E.trueAltitude(v);
			return { rows: [
				{ label: 'True altitude', value: n0(t), unit: 'ft' },
				{ label: 'Difference from indicated', value: `${t >= v.indicated ? '+' : ''}${n0(t - v.indicated)}`, unit: 'ft', tone: t < v.indicated - 100 ? 'warn' : '' },
			] };
		},
	},
	{
		id: 'cloud-base', group: 'Altitude and airspeed', title: 'Cloud base', blurb: 'From temperature and dew point',
		fields: [temp('surfaceTemp', 'Surface temperature'), temp('dewpoint', 'Dew point')],
		note: 'A rule of thumb for cumulus: 400 ft for each degree of spread.',
		run(v) {
			if (v.dewpoint > v.surfaceTemp) return { error: 'The dew point cannot be above the temperature.' };
			return { rows: [{ label: 'Cloud base above ground', value: n0(E.cloudBaseAgl(v.surfaceTemp, v.dewpoint)), unit: 'ft' }] };
		},
	},

	{
		id: 'time-speed-distance', group: 'Time and fuel', title: 'Time, speed, distance', blurb: 'Enter any two',
		fields: [
			num('dist', 'Distance', 'NM', { optional: true, min: 0 }),
			speed('gs', 'Groundspeed', { optional: true }),
			time('legTime', 'Time', { optional: true }),
		],
		run(v) {
			const given = [v.dist, v.gs, v.legTime].filter((x) => x !== undefined).length;
			if (given < 2) return null;
			if (given > 2) return { error: 'Clear the one you want to work out.' };
			if (v.legTime === undefined) return v.gs > 0 ? { rows: [{ label: 'Time', value: E.formatTime(v.dist / v.gs) }] } : null;
			if (v.gs === undefined) return v.legTime > 0 ? { rows: [{ label: 'Groundspeed', value: n0(v.dist / v.legTime), unit: 'kt' }] } : null;
			return { rows: [{ label: 'Distance', value: n1(v.gs * v.legTime), unit: 'NM' }] };
		},
	},
	{
		id: 'fuel', group: 'Time and fuel', title: 'Fuel and endurance', blurb: 'Enter any two',
		fields: [
			num('fuel', 'Fuel', 'gal, L or kg', { optional: true, min: 0 }),
			num('ff', 'Fuel flow', 'per hour', { optional: true, min: 0 }),
			time('fuelTime', 'Time', { optional: true }),
			speed('gs', 'Groundspeed, for range', { optional: true }),
		],
		note: 'Use the same fuel unit for fuel and flow. Reserves are not added for you.',
		run(v) {
			const given = [v.fuel, v.ff, v.fuelTime].filter((x) => x !== undefined).length;
			if (given < 2) return null;
			if (given > 2) return { error: 'Clear the one you want to work out.' };
			const rows = [];
			let flow = v.ff, hours = v.fuelTime, fuel = v.fuel;
			if (fuel === undefined) rows.push({ label: 'Fuel needed', value: n1(fuel = flow * hours) });
			else if (hours === undefined) {
				if (!(flow > 0)) return null;
				rows.push({ label: 'Endurance', value: E.formatTime(hours = fuel / flow) });
			} else {
				if (!(hours > 0)) return null;
				rows.push({ label: 'Fuel flow', value: n1(flow = fuel / hours), unit: 'per hour' });
			}
			if (v.gs > 0) {
				rows.push({ label: 'Distance in that time', value: n0(v.gs * hours), unit: 'NM' });
				if (flow > 0) rows.push({ label: 'Specific range', value: (v.gs / flow).toFixed(2), unit: 'NM per unit' });
			}
			return { rows };
		},
	},
	{
		id: 'descent', group: 'Climb and descent', title: 'Top of descent', blurb: 'Where to start down or up',
		fields: [
			num('fromAlt', 'Present altitude', 'ft', { min: -2000 }),
			num('toAlt', 'Target altitude', 'ft', { min: -2000 }),
			speed('gs', 'Groundspeed', { min: 1 }),
			num('rate', 'Rate of climb or descent', 'ft/min', { min: 1 }),
		],
		run(v) {
			const change = Math.abs(v.fromAlt - v.toAlt);
			const minutes = change / v.rate;
			const distance = (v.gs * minutes) / 60;
			const rows = [
				{ label: v.fromAlt >= v.toAlt ? 'Start down, distance to go' : 'Distance to climb', value: n1(distance), unit: 'NM' },
				{ label: 'Time', value: E.formatTime(minutes / 60) },
			];
			if (distance > 0) rows.push({ label: 'Path angle', value: `${n1(Math.atan(change / (distance * E.FT_PER_NM)) * 180 / Math.PI)}°` });
			return { rows };
		},
	},
	{
		id: 'gradient', group: 'Climb and descent', title: 'Rate needed', blurb: 'For a gradient or a crossing point',
		fields: [
			pick('gradKind', 'I have', ['A crossing point', 'A gradient']),
			speed('gs', 'Groundspeed', { min: 1 }),
			num('gradient', 'Gradient', 'ft per NM', { min: 0, when: (v) => v.gradKind === 'A gradient' }),
			num('fromAlt', 'Present altitude', 'ft', { min: -2000, when: (v) => v.gradKind !== 'A gradient' }),
			num('toAlt', 'Crossing altitude', 'ft', { min: -2000, when: (v) => v.gradKind !== 'A gradient' }),
			num('fixDist', 'Distance to the point', 'NM', { min: 0.1, when: (v) => v.gradKind !== 'A gradient' }),
		],
		run(v) {
			const perNm = v.gradKind === 'A gradient' ? v.gradient : Math.abs(v.fromAlt - v.toAlt) / v.fixDist;
			const way = v.gradKind === 'A gradient' ? 'Rate needed' : v.fromAlt > v.toAlt ? 'Rate of descent' : 'Rate of climb';
			return { rows: [
				{ label: way, value: n0((perNm * v.gs) / 60), unit: 'ft/min' },
				{ label: 'Gradient', value: n1((perNm / E.FT_PER_NM) * 100), unit: '%' },
				{ label: 'Gradient', value: n0(perNm), unit: 'ft per NM' },
			] };
		},
	},
	{
		id: 'glide', group: 'Climb and descent', title: 'Glide distance', blurb: 'From height and glide ratio',
		fields: [num('height', 'Height above ground', 'ft', { min: 0 }), num('ratio', 'Glide ratio', ': 1', { min: 1, max: 80 })],
		note: 'Still air. Take the glide ratio from your aircraft’s handbook.',
		run: (v) => ({ rows: [{ label: 'Glide distance', value: n1((v.height * v.ratio) / E.FT_PER_NM), unit: 'NM' }] }),
	},

	{
		id: 'one-in-sixty', group: 'Navigation', title: '1 in 60', blurb: 'Get back on track',
		fields: [
			num('off', 'Distance off track', 'NM', { min: 0 }),
			num('gone', 'Distance flown', 'NM', { min: 0.1 }),
			num('toGo', 'Distance to go', 'NM', { optional: true, min: 0.1 }),
		],
		run(v) {
			const r = E.oneInSixty(v);
			const rows = [{ label: 'Track error', value: `${n0(r.opening)}°`, note: 'turn by this to parallel the track' }];
			if (r.total !== null) rows.unshift({ label: 'Turn to reach the destination', value: `${n0(r.total)}°`, note: 'towards the track' });
			return { rows };
		},
	},
	{
		id: 'holding', group: 'Navigation', title: 'Holding entry', blurb: 'Direct, parallel or teardrop',
		fields: [
			dir('inbound', 'Inbound course'),
			pick('turns', 'Turns', ['Right', 'Left']),
			dir('arriving', 'Heading to the fix'),
		],
		note: 'Within 5° of a sector boundary, either neighbouring entry is acceptable.',
		run(v) {
			const h = { inbound: v.inbound, heading: v.arriving, turns: v.turns[0] };
			const r = E.holdingEntry(h);
			const rows = [{ label: 'Entry', value: r.entry }, { label: 'Outbound course', value: deg(r.outbound) }];
			if (r.entry === 'Teardrop') rows.push({ label: 'Teardrop heading, no wind', value: deg(r.teardropHeading) });
			return { rows, drawing: draw.holding(h, `${r.entry} entry`) };
		},
	},
	{
		id: 'pnr', group: 'Navigation', title: 'Point of no return', blurb: 'Last point to turn back',
		fields: [
			time('endurance', 'Safe endurance'),
			speed('gsOut', 'Groundspeed out', { min: 1 }),
			speed('gsHome', 'Groundspeed home', { min: 1 }),
		],
		note: 'Safe endurance means without your reserve.',
		run(v) {
			const r = E.pointOfNoReturn(v);
			return { rows: [{ label: 'Time from departure', value: E.formatTime(r.time) }, { label: 'Distance out', value: n0(r.distance), unit: 'NM' }] };
		},
	},
	{
		id: 'critical-point', group: 'Navigation', title: 'Critical point', blurb: 'Equal time to go on or back',
		fields: [
			num('total', 'Total distance', 'NM', { min: 0 }),
			speed('gsOn', 'Groundspeed on', { min: 1 }),
			speed('gsBack', 'Groundspeed back', { min: 1 }),
		],
		run(v) {
			const r = E.criticalPoint({ distance: v.total, gsOn: v.gsOn, gsBack: v.gsBack });
			return { rows: [{ label: 'Distance from departure', value: n0(r.distance), unit: 'NM' }, { label: 'Time from departure', value: E.formatTime(r.time) }] };
		},
	},

	{
		id: 'sat', group: 'Jet rules of thumb', title: 'Static air temperature', blurb: 'From TAT and Mach',
		fields: [temp('tat', 'Total air temperature', { min: -80, max: 60 }), num('machNo', 'Mach number', 'M', { min: 0.01, max: 1 })],
		note: 'The rule is SAT = TAT − 100 × (Mach − 0.50). It is meant for use above FL290.',
		run: (v) => ({ rows: [
			{ label: 'Static temperature, by the rule', value: n0(E.satRule(v.tat, v.machNo)), unit: '°C' },
			{ label: 'Calculated', value: n0(E.staticTemp(v.tat, v.machNo)), unit: '°C' },
		] }),
	},
	{
		id: 'level-off', group: 'Jet rules of thumb', title: 'Level off', blurb: 'How early to start',
		fields: [num('vs', 'Rate of climb or descent', 'ft/min', { min: 0, max: 10000 })],
		note: 'For rates above 1,000 ft/min: 2 × rate ÷ 10. Your operator’s procedure comes first.',
		run: (v) => ({ rows: [{ label: 'Start the level off this far before', value: n0(E.levelOffLead(v.vs)), unit: 'ft' }] }),
	},
	{
		id: 'roll-out', group: 'Jet rules of thumb', title: 'Roll out of a turn', blurb: 'Lead from bank angle',
		fields: [
			num('bank', 'Bank angle', '°', { min: 1, max: 60 }),
			dir('newHdg', 'New heading', { optional: true }),
			pick('turnDir', 'Turning', ['Right', 'Left']),
		],
		note: 'The rule is bank ÷ 3.',
		run(v) {
			const lead = E.rollOutLead(v.bank);
			const rows = [{ label: 'Start rolling out this early', value: `${n0(lead)}°` }];
			if (v.newHdg !== undefined) rows.unshift({ label: 'Start rolling out on heading', value: deg(v.newHdg + (v.turnDir === 'Left' ? 1 : -1) * Math.round(lead)) });
			return { rows };
		},
	},
	{
		id: 'cloud-tops', group: 'Jet rules of thumb', title: 'Cloud tops', blurb: 'From weather radar tilt',
		fields: [num('tilt', 'Radar tilt to the top', '°', { signed: true, min: -15, max: 15 }), num('wxDist', 'Distance to the cloud', 'NM', { min: 1, max: 320 })],
		note: 'Rough only: tilt × distance. It ignores beam width and the curve of the earth, so do not rely on it to clear weather.',
		run(v) {
			const h = E.radarHeight(v.tilt, v.wxDist);
			return { rows: [
				{ label: h < 0 ? 'Top below you' : 'Top above you', value: n0(Math.abs(h)), unit: 'ft' },
				{ label: 'In flight levels', value: n0(Math.abs(h) / 100) },
			] };
		},
	},
	{
		id: 'drift', group: 'Jet rules of thumb', title: 'Drift in the cruise', blurb: 'From crosswind and Mach',
		fields: [
			speed('xwind', 'Crosswind', { max: 300 }),
			num('machNo', 'Mach number', 'M', { min: 0.1, max: 1 }),
			temp('sat', 'Outside air temperature', { optional: true, min: -80, max: 60 }),
		],
		note: 'The rule is crosswind ÷ (10 × Mach). Add the temperature to compare it with the calculated drift.',
		run(v) {
			const rows = [{ label: 'Drift, by the rule', value: `${n0(E.driftRule(v.xwind, v.machNo))}°` }];
			const exact = v.sat === undefined ? null : E.driftAngle(v.xwind, E.tasFromMach(v.machNo, v.sat));
			if (exact !== null) rows.push({ label: 'Calculated', value: `${n0(exact)}°` });
			return { rows };
		},
	},
	{
		id: 'outbound', group: 'Jet rules of thumb', title: 'Outbound timing', blurb: 'For a base turn with no time published',
		fields: [dir('finalCrs', 'Final approach course'), dir('outTrack', 'Outbound track')],
		note: 'The rule is 36 ÷ the angle between the two tracks. Published timing comes first.',
		run(v) {
			const r = E.outboundMinutes(v.finalCrs, v.outTrack);
			if (!r) return { error: 'The outbound track must differ from the reciprocal of the final course.' };
			return { rows: [
				{ label: 'Time outbound', value: n1(r.minutes), unit: 'min' },
				{ label: 'Angle between the tracks', value: `${n0(r.angle)}°` },
			] };
		},
	},

	{
		id: 'visibility', group: 'Jet rules of thumb', title: 'Visibility at minimums', blurb: 'To see the runway threshold',
		fields: [num('mdh', 'Minimum descent height', 'ft', { min: 0, max: 5000 })],
		note: 'The rule is 6 × the height in feet, giving metres. It does not replace your approach minima.',
		run: (v) => ({ rows: [{ label: 'Visibility needed, about', value: n0(E.visibilityRule(v.mdh)), unit: 'm' }] }),
	},
	{
		id: 'cruise-level', group: 'Jet rules of thumb', title: 'Short sector cruise level', blurb: 'From trip distance',
		fields: [num('trip', 'Trip distance', 'NM', { min: 10, max: 450 })],
		note: 'The rule is flight level = distance in NM, to leave some level flight. Check terrain, airspace and the correct level for your direction.',
		run: (v) => ({ rows: [{ label: 'Convenient cruise level', value: `FL${n0(Math.round(v.trip / 10) * 10)}` }] }),
	},
	{
		id: 'tas-rule', group: 'Jet rules of thumb', title: 'TAS from flight level', blurb: 'From IAS and flight level',
		fields: [speed('ias', 'Indicated airspeed', { min: 1, max: 400 }), num('fl', 'Flight level', 'FL', { min: 0, max: 450 })],
		note: 'The rule is IAS + half the flight level. The calculated figure assumes ISA temperature.',
		run(v) {
			const pa = v.fl * 100;
			return { rows: [
				{ label: 'True airspeed, by the rule', value: n0(E.tasRule(v.ias, v.fl)), unit: 'kt' },
				{ label: 'Calculated', value: n0(E.tasFromMach(E.machFromCas(v.ias, pa), E.isaTemp(pa))), unit: 'kt' },
			] };
		},
	},
	{
		id: 'descent-rule', group: 'Jet rules of thumb', title: 'Descent distance', blurb: 'Levels to lose ÷ 3',
		fields: [num('fromAlt', 'Present altitude', 'ft', { min: -2000 }), num('toAlt', 'Target altitude', 'ft', { min: -2000 })],
		note: 'The rule is flight levels to lose ÷ 3. Add distance to slow down, and for a tailwind.',
		run: (v) => ({ rows: [{ label: 'Start down, distance to go', value: n0(E.descentRule(v.fromAlt, v.toAlt)), unit: 'NM' }] }),
	},
	{
		id: 'final-rate', group: 'Jet rules of thumb', title: 'Rate on final', blurb: 'For a 3° path',
		fields: [speed('gs', 'Groundspeed', { min: 1, max: 300 })],
		note: 'The rule is groundspeed × 5.',
		run: (v) => ({ rows: [
			{ label: 'Rate of descent, by the rule', value: n0(E.finalRateRule(v.gs)), unit: 'ft/min' },
			{ label: 'Calculated', value: n0(E.rateForAngle(v.gs, 3)), unit: 'ft/min' },
		] }),
	},
	{
		id: 'sixty-factor', group: 'Jet rules of thumb', title: 'Rate to reach an altitude', blurb: 'With the sixty factor',
		fields: [
			num('change', 'Altitude to lose or gain', 'ft', { min: 0 }),
			num('toGo', 'Distance to go', 'NM', { min: 0.1 }),
			speed('gs', 'Groundspeed', { min: 1 }),
		],
		note: 'Sixty factor × altitude ÷ distance. The sixty factor is groundspeed ÷ 60: 4 at 240 kt.',
		run: (v) => ({ rows: [
			{ label: 'Rate needed', value: n0(E.rateToReach(v.change, v.toGo, v.gs)), unit: 'ft/min' },
			{ label: 'Sixty factor', value: n1(v.gs / 60) },
		] }),
	},
	{
		id: 'degrees-percent', group: 'Jet rules of thumb', title: 'Degrees to per cent', blurb: 'Path angle as a gradient',
		fields: [num('angle', 'Path angle', '°', { min: 0, max: 15 })],
		note: 'The rule is 10 × degrees ÷ 6.',
		run: (v) => ({ rows: [
			{ label: 'Gradient, by the rule', value: n1(E.gradientRule(v.angle)), unit: '%' },
			{ label: 'Calculated', value: n1(E.gradientPercent(v.angle)), unit: '%' },
		] }),
	},
	{
		id: 'crosswind-rule', group: 'Jet rules of thumb', title: 'Crosswind estimate', blurb: 'From the angle off the runway',
		fields: [num('offRunway', 'Wind angle off the runway', '°', { min: 0, max: 90 }), windSpeed],
		note: 'The rule is (angle + 20)% of the wind, at most 100%. It reads high at small angles and low from about 40° to 70°. Use Runway wind for limits.',
		run: (v) => ({ rows: [
			{ label: 'Crosswind, by the rule', value: n0(E.crosswindRule(v.windSpeed, v.offRunway)), unit: 'kt' },
			{ label: 'Calculated', value: n0(E.runwayWind({ runway: 0, windDir: v.offRunway, windSpeed: v.windSpeed }).cross), unit: 'kt' },
		] }),
	},
	{
		id: 'cold', group: 'Jet rules of thumb', title: 'Cold temperature correction', blurb: 'Add to minimum altitudes',
		fields: [
			num('fieldElev', 'Airfield elevation', 'ft', { signed: true, min: -2000, max: 15000 }),
			num('minAlt', 'Published altitude', 'ft', { signed: true, min: -2000, max: 30000 }),
			temp('fieldTemp', 'Airfield temperature', { min: -60, max: 60 }),
		],
		note: '4% of the height above the airfield for each 10°C below ISA. Your operator’s cold temperature table comes first.',
		run(v) {
			const height = v.minAlt - v.fieldElev;
			if (height < 0) return { error: 'The published altitude is below the airfield.' };
			const add = Math.ceil(E.coldCorrection({ height, elevation: v.fieldElev, oat: v.fieldTemp }));
			return { rows: [
				{ label: 'Altitude to fly', value: n0(v.minAlt + add), unit: 'ft', tone: add ? 'warn' : '' },
				{ label: 'Correction to add', value: n0(add), unit: 'ft' },
				{ label: 'ISA at the airfield', value: n0(E.isaTemp(v.fieldElev)), unit: '°C' },
			] };
		},
	},

	{ id: 'convert', group: 'Tools', title: 'Conversions', blurb: 'Weight, fuel, distance and more', custom: 'convert' },
	{ id: 'balance', group: 'Tools', title: 'Weight and balance', blurb: 'Weight, moment and centre of gravity', custom: 'balance' },
	{ id: 'timer', group: 'Tools', title: 'Timer and clock', blurb: 'Stopwatch, countdown, UTC', custom: 'timer' },
];
