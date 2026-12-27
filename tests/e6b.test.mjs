import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/e6b.js';

const near = (actual, expected, tol, label = '') =>
	assert.ok(Math.abs(actual - expected) <= tol, `${label} expected ${expected} ± ${tol}, got ${actual}`);

// Worked examples from the Sporty's E6B user guide (sportys.com/media/pdf/2026e6bmanual.pdf).
// Their density altitude and indicated-temperature answers differ from the standard atmosphere
// formulas by up to 41 ft and 0.6 kt, so those tolerances allow for it.
// Checked by trigonometry (the guide's figures for this one did not extract cleanly).
test('heading and groundspeed', () => {
	const r = E.headingAndGs({ track: 180, tas: 185, windDir: 270, windSpeed: 20 });
	near(r.heading, 186.2, 0.1, 'heading');
	near(r.gs, 183.9, 0.1, 'gs');
});
test('published: planned TAS', () => {
	const m = E.machFromCas(200, 10000);
	near(E.tasFromMach(m, 2), 234.7, 0.3);
	near(m, 0.36, 0.005);
	near(E.densityAltitude(10000, 2), 10775, 50);
});
test('published: actual TAS (indicated temperature)', () => {
	const m = E.machFromCas(200, 10000);
	const oat = E.staticTemp(3, m);
	near(E.tasFromMach(m, oat), 232, 0.3);
	near(E.densityAltitude(10000, oat), 10045.6, 50);
});
test('published: Mach to TAS', () => {
	near(E.tasFromMach(0.85, -20), 527.2, 0.3);
	near(E.tasFromMach(0.85, E.staticTemp(-17, 0.85)), 494.9, 1);
});
test('published: required TAS and heading', () => {
	const r = E.requiredTas({ track: 355, gs: 225, windDir: 270, windSpeed: 15 });
	near(r.tas, 226.8, 0.1);
	near(r.heading, 351.2, 0.1);
});
test('published: fuel required', () => near(E.parseTime('3:15') * 14, 45.5, 0.001));

test('find wind reverses heading and groundspeed', () => {
	for (const [track, tas, windDir, windSpeed] of [[45, 100, 300, 25], [200, 90, 20, 15], [359, 140, 1, 40]]) {
		const r = E.headingAndGs({ track, tas, windDir, windSpeed });
		const w = E.findWind({ heading: r.heading, tas, track, gs: r.gs });
		near(E.norm180(w.windDir - windDir), 0, 0.001);
		near(w.windSpeed, windSpeed, 0.001);
	}
});
test('impossible wind is refused', () => {
	assert.equal(E.headingAndGs({ track: 0, tas: 50, windDir: 90, windSpeed: 60 }), null);
	assert.equal(E.headingAndGs({ track: 0, tas: 50, windDir: 0, windSpeed: 60 }), null);
});
test('runway wind, side and tailwind', () => {
	const r = E.runwayWind({ runway: 360, windDir: 30, windSpeed: 20 });
	near(r.cross, 10, 0.001);
	near(r.head, 17.32, 0.01);
	assert.ok(E.runwayWind({ runway: 360, windDir: 330, windSpeed: 20 }).cross < 0);
	assert.ok(E.runwayWind({ runway: 180, windDir: 10, windSpeed: 10 }).head < 0);
});
test('runway text', () => {
	assert.equal(E.parseRunway('23L'), 230);
	assert.equal(E.parseRunway('01'), 10);
	assert.equal(E.parseRunway('233'), 233);
	for (const bad of ['', '37', '0', 'abc', '400']) assert.equal(E.parseRunway(bad), null, bad);
});
test('west variation is added to true', () => assert.equal(E.trueToMagnetic(350, 26), 16));
test('standard atmosphere', () => {
	near(E.pressureAltitude(0, 1013.25), 0, 0.01);
	near(E.pressureAltitude(0, 1003.25), 276, 2);
	near(E.densityAltitude(0, 15), 0, 1);
	near(E.densityAltitude(5000, E.isaTemp(5000)), 5000, 10);
	near(E.pressureRatio(36090), E.pressureRatio(36088), 0.0001);
});
test('CAS and TAS are inverses', () => {
	const m = E.machFromCas(250, 24000);
	near(E.casFromTas(E.tasFromMach(m, -30), 24000, -30).cas, 250, 0.01);
});
test('true altitude is lower in cold air, equal in ISA', () => {
	const base = { indicated: 10000, stationElev: 0, qnh: 1013.25 };
	near(E.trueAltitude({ ...base, oat: E.isaTemp(10000) }), 10000, 0.5);
	assert.ok(E.trueAltitude({ ...base, oat: -30 }) < 9500);
});
test('cloud base', () => assert.equal(E.cloudBaseAgl(20, 10), 4000));
test('time parsing and formatting', () => {
	near(E.parseTime('90'), 1.5, 1e-9);
	near(E.parseTime('0:07:30'), 0.125, 1e-9);
	assert.equal(E.parseTime('1:75'), null);
	assert.equal(E.formatTime(4.2625), '4:15:45');
});
test('1 in 60', () => {
	const r = E.oneInSixty({ off: 3, gone: 30, toGo: 60 });
	near(r.opening, 5.71, 0.01);
	near(r.total, 8.57, 0.01);
});
test('PNR and critical point', () => {
	const p = E.pointOfNoReturn({ endurance: 5, gsOut: 120, gsHome: 80 });
	near(p.time, 2, 1e-9);
	near(p.distance, 240, 1e-9);
	near(E.criticalPoint({ distance: 300, gsOn: 100, gsBack: 200 }).distance, 200, 1e-9);
});
test('holding entries, right and left', () => {
	const entry = (heading, turns = 'R') => E.holdingEntry({ inbound: 360, heading, turns }).entry;
	assert.equal(entry(0), 'Direct');
	assert.equal(entry(90), 'Direct');
	assert.equal(entry(150), 'Teardrop');
	assert.equal(entry(210), 'Parallel');
	assert.equal(entry(270), 'Parallel');
	assert.equal(entry(210, 'L'), 'Teardrop');
	assert.equal(entry(150, 'L'), 'Parallel');
	assert.equal(entry(270, 'L'), 'Direct');
});
test('weight and balance', () => {
	const r = E.weightAndBalance([{ weight: 700, arm: 1 }, { weight: 300, arm: 2 }]);
	assert.equal(r.weight, 1000);
	near(r.cg, 1.3, 1e-9);
});
test('unit conversions', () => {
	near(E.convert('Distance', 100, 'NM', 'km'), 185.2, 0.001);
	near(E.convert('Volume', 10, 'US gal', 'litres'), 37.854, 0.001);
	near(E.convert('Weight', 100, 'kg', 'lb'), 220.462, 0.001);
	near(E.convert('Pressure', 29.92, 'inHg', 'hPa'), 1013.2, 0.1);
	assert.equal(E.cToF(100), 212);
});

test('adding and subtracting times', () => {
	const sum = (...list) => E.formatDuration(E.addTimes(list.map(([sign, text]) => ({ sign, hours: E.parseTime(text) }))));
	assert.equal(sum([1, '14:47'], [1, '2:35']), '17:22');
	assert.equal(sum([1, '17:22'], [-1, '14:47']), '2:35');
	assert.equal(sum([1, '0:10'], [-1, '1:00']), '−0:50');
	assert.equal(sum([1, '0:00:30'], [1, '1:00']), '1:00:30');
});

test('static temperature rule', () => {
	near(E.satRule(-31, 0.74), -55, 0.01);
	near(E.staticTemp(-31, 0.74), -55, 0.2);
});

test('level off, roll out and radar height rules', () => {
	near(E.levelOffLead(2500), 500, 0.01);
	near(E.rollOutLead(25), 8.33, 0.01);
	near(E.radarHeight(4, 30), 12000, 0.01);
	near(E.radarHeight(-2, 40), -8000, 0.01);
});

test('drift rule and calculated drift', () => {
	near(E.driftRule(32, 0.8), 4, 0.01);
	near(E.driftAngle(32, 470), 3.9, 0.05);
	assert.equal(E.driftAngle(200, 100), null);
});

test('outbound timing', () => {
	near(E.outboundMinutes(270, 66).minutes, 1.5, 0.01);
	near(E.outboundMinutes(270, 114).minutes, 1.5, 0.01);
	assert.equal(E.outboundMinutes(270, 90), null);
});

test('times typed without a colon', () => {
	near(E.parseTime('0802'), 8 + 2 / 60, 1e-9);
	near(E.parseTime('235'), 2 + 35 / 60, 1e-9);
	near(E.parseTime('10530'), 105.5, 1e-9);
	near(E.parseTime('45'), 0.75, 1e-9);
	near(E.parseTime('8:02'), 8 + 2 / 60, 1e-9);
	assert.equal(E.parseTime('0875'), null);
});

test('aircraft total time plus a flight', () => {
	const total = E.addTimes(['17456.43', '2:22'].map((t) => ({ sign: 1, hours: E.parseLogTime(t) })));
	assert.equal(E.formatDuration(total), '17459:05');
	near(E.parseLogTime('1745643'), E.parseLogTime('17456.43'), 1e-9);
	assert.equal(E.parseLogTime('17456.75'), null);
	assert.equal(E.parseLogTime('17456.4'), null);
});

test('the remaining jet rules of thumb', () => {
	near(E.visibilityRule(430), 2580, 0.01);
	near(E.tasRule(240, 300), 390, 0.01);
	near(E.descentRule(28000, 2000), 86.7, 0.1);
	near(E.finalRateRule(140), 700, 0.01);
	near(E.rateForAngle(140, 3), 743, 1);
	near(E.rateToReach(17000, 28, 240), 2429, 1);
	near(E.gradientRule(3), 5, 0.01);
	near(E.gradientPercent(3), 5.24, 0.01);
	near(E.crosswindRule(24, 30), 12, 0.01);
	near(E.crosswindRule(24, 90), 24, 0.01);
});

test('cold temperature correction', () => {
	near(E.coldCorrection({ height: 300, elevation: 1200, oat: -9 }), 26, 0.5);
	assert.equal(E.coldCorrection({ height: 300, elevation: 1200, oat: 20 }), 0);
});
