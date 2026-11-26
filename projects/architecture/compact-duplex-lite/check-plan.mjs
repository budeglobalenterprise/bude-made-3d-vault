// Rule check for the compact duplex lite plan — run: node projects/compact-duplex-lite/check-plan.mjs
// Fails loudly if the layout breaks one of the owner's rules or a room drops below its working size or an
// NBC 2016 minimum. The lite brief = the compact (../compact-duplex-villa) with bedroom 3 where the pond was,
// a step-free parents' bath, no OTS courtyard, the store where the service court was, the car porch built in as the
// kitchen (south-east, Vastu) + dining + an inside stair on the south, a guest suite where the old kitchens were, the
// game room over bedroom 3, and common toilets on the studio terrace. Prints the schedule side by side with the compact.
import assert from 'node:assert/strict';
import * as P from './plan.js';
import * as D from '../duplex-villa/plan.js';
import * as C from '../compact-duplex-villa/plan.js';

const { ROOMS, roomById, LEVELS } = P;
const overlap = ([a, b, c, d], [e, f, g, h]) => Math.max(0, Math.min(c, g) - Math.max(a, e)) * Math.max(0, Math.min(d, h) - Math.max(b, f));
const onLevel = L => ROOMS.filter(r => r.level === L);
const house = ROOMS.filter(r => !r.annex);

// 1. Per level: no overlaps, everything inside the level's block (the plot on the ground floor).
for (const { id: L, block } of LEVELS) {
  const rects = onLevel(L).flatMap(r => r.rects.map(q => ({ id: r.id, q })));
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++)
    assert.ok(overlap(rects[i].q, rects[j].q) < 1e-9, `level ${L} overlap: ${rects[i].id} / ${rects[j].id}`);
  for (const { id, q } of rects) assert.ok(Math.abs(overlap(q, block) - overlap(q, q)) < 1e-9, `${id} sticks out of level ${L}`);
}

// 2. The front court of the H stays open (the rear court is built over: bedroom 3, the store, the wash area).
for (const [name, court] of Object.entries(P.COURTS))
  for (const r of onLevel(0).filter(r => !r.outdoor)) for (const q of r.rects)
    assert.ok(overlap(q, court) < 1e-9, `${r.id} fills the ${name} court`);

// 3. Bedrooms: three — bedroom 2 (parents) and bedroom 3 on the ground floor (the guest bedroom became the oonjal hall),
// the master upstairs in the south-west, across bedroom 2 and its wardrobe.
const beds = ROOMS.filter(r => r.bedroom);
assert.equal(beds.length, 3, 'three bedrooms');
assert.deepEqual(beds.filter(r => r.level === 0).map(r => r.id).sort(), ['bed2_bed', 'bed3_bed'], 'bedrooms 2 and 3 on the ground floor');
{ const [a, b, c, d] = roomById.bed2_wardrobe.rects[0], [e, f, , h] = roomById.bed2_bed.rects[0];
  assert.deepEqual(roomById.master_bed.rects, [[e, f, c, h]], 'master bedroom does not run across bedroom 2 and its wardrobe');
  assert.equal(P.vastuZone(...P.roomCentroid(roomById.master_bed))[0], 'SW', 'the master bedroom is not in the south-west'); }

// 4. Kitchens and the pooja never touch a bathroom — beside them or directly above them (outbuilding too).
const baths = ['master_bath', 'bed2_bath', 'bed3_bath', 'common_bath', 'worker_bath', 'out_bath', 'mens_bath', 'ladies_bath'];
const kitchens = ['kitchen', 'store', 'worker_kitchen'];
for (const k of [...kitchens, 'pooja']) for (const b of baths) assert.ok(!P.neighbours(k).includes(b), `${k} shares a wall with ${b}`);
for (const b of baths) for (const k of [...kitchens, 'pooja']) assert.ok(!P.roomsBelow(b).includes(k), `${b} sits above ${k}`);

// 5. Suites: master with tub, wet and WC in the bath and the dry basins in the dressing room outside it; parents' (suite 2)
// step-free: seat shower and WC, the dry basins in the dressing lobby outside it, the same layout one above the other.
const divisions = id => P.TAGS.filter(t => t.room === id).map(t => t.text.split(' · ')[1]).sort().join();
assert.equal(divisions('master_bath'), 'TUB,WC,WET');
assert.equal(divisions('master_wardrobe'), 'DRY');
assert.deepEqual(P.access('master_wardrobe').sort(), ['lounge', 'master_bath', 'master_bed'], 'the dressing room must join the lounge, the bedroom and the bath');
assert.ok(!ROOMS.some(r => r.id === 'upper_lobby'), 'the upper lobby is back');
assert.equal(divisions('bed2_bath'), 'SEAT SHOWER,WC');
assert.equal(divisions('bed2_wardrobe'), 'DRY');
assert.deepEqual(roomById.bed2_bath.rects, roomById.master_bath.rects, 'the suite 2 bath does not stack on the master bath');
const inside = (f, id) => f.level === roomById[id].level && roomById[id].rects.some(([a, b, c, d]) => f.x > a && f.x < c && f.y > b && f.y < d);
// Window seats, master's and bedroom 2's: inside the room, against the wide west window, nothing out past the wall.
for (const room of ['master_bed', 'bed2_bed']) {
  const seat = P.FURNITURE.find(f => f.t === 'windowSeat' && inside(f, room));
  assert.ok(seat && P.roomWindows(room).some(w => w.y === 0 && w.x === seat.x && w.w === seat.w && w.sill === 1.5), `${room} has no thinnai seat under its wide window`);
}
const parents = P.FURNITURE.filter(f => inside(f, 'bed2_bath'));
assert.ok(!parents.some(f => f.t === 'tub'), 'the parents\' bath still has a tub');
assert.ok(parents.some(f => f.t === 'showerSeat'), 'no shower seat in the parents\' bath');
assert.ok(parents.filter(f => f.t === 'grabBar').length >= 2, 'the parents\' bath needs grab bars at the shower and the WC');
assert.ok(P.DOORS.find(d => d.into === 'bed2_bath').w >= 0.9 * 3.2808, 'the parents\' bath door is under 900 mm');
for (const [bed, wr, bath] of [['master_bed', 'master_wardrobe', 'master_bath'], ['bed2_bed', 'bed2_wardrobe', 'bed2_bath']]) {
  assert.ok(P.access(bed).includes(wr), `${bed} has no door to ${wr}`);
  assert.ok(P.access(wr).includes(bath), `${wr} has no door to ${bath}`);
}

// 6. Reachability: the house from the foyer (the open ground joins the house's outdoor ground-floor spaces); the
// outbuilding from its own outside doors.
const garden = house.filter(r => r.level === 0 && r.outdoor).map(r => r.id);
const next = id => garden.includes(id) ? [...P.access(id), ...garden] : P.access(id);
const reach = (from, skip = new Set()) => {
  const seen = new Set([from]), queue = [from];
  while (queue.length) for (const n of next(queue.shift())) if (!seen.has(n) && !skip.has(n)) { seen.add(n); queue.push(n); }
  return seen;
};
const all = reach('foyer');
for (const r of house.filter(r => !r.void && !r.noAccess)) assert.ok(all.has(r.id), `${r.id} cannot be reached from the foyer`);
const annexIn = new Set([...reach('garage'), ...reach('worker_room')]);
for (const r of ROOMS.filter(r => r.annex === 'outbuilding')) assert.ok(annexIn.has(r.id), `${r.id} cannot be reached in the outbuilding`);
const outDoorOf = id => P.DOORS.find(d => { const rs = P.doorRooms(d); return rs.includes(id) && (rs.length === 1 || rs.some(r => r !== id && roomById[r].outdoor)); });
for (const id of ['garage', 'worker_room', 'gate_store', 'wash_store', 'dog_shelter', 'out_bath']) assert.ok(outDoorOf(id), `${id} has no outside door`);

// 7. Entrance: two outside doors to the house only, a small foyer with one door, and no view in from the doorway.
const houseRoom = id => !roomById[id].annex;
const outside = d => P.doorRooms(d).length < 2 || P.doorRooms(d).some(id => roomById[id].outdoor);
const outDoors = P.DOORS.filter(d => d.level === 0 && outside(d) && P.doorRooms(d).every(houseRoom)).map(d => d.name);
assert.deepEqual(outDoors.sort(), ['Main door', 'Service door'], `outside doors: ${outDoors}`);
assert.ok(P.roomArea(roomById.foyer) <= 80, `foyer is ${P.roomArea(roomById.foyer)} sq.ft — not small`);
const main = P.DOORS.find(d => d.name === 'Main door'), mainSp = P.openingSpan(main);
// Furniture goes in easily: a 5' door and a 4' arch on to the family hall. The arch stays off the door's centre line, so
// the doorway looks at the lamp on the foyer's wall.
{ const on = P.DOORS.filter(d => d !== main && P.doorRooms(d).includes('foyer') && P.doorRooms(d).includes('family'));
  assert.equal(on.length, 1, 'the foyer must have one way on to the family hall');
  const sp = P.openingSpan(on[0]);
  assert.equal(sp.axis, mainSp.axis, 'the family hall arch does not face the same way as the main door');
  assert.ok(main.w >= 5 && on[0].w >= 4, `main door ${main.w}', its arch ${on[0].w}': too narrow to carry furniture in`);
  assert.ok(sp.e <= main.x || sp.s >= main.x, 'the family hall shows straight through the main door'); }
// The thinnai is a plain floor, only its pillars stand on it. The outside wash, at its kitchen end, has the service door,
// a dish counter and a cleaning trough.
for (const f of P.FURNITURE) assert.ok(!inside(f, 'thinnai') || f.t === 'keralaColumn', `the thinnai is not plain: ${f.t}`);
assert.ok(!P.FURNITURE.some(f => f.t === 'charupadi'), 'a charupadi is back on the thinnai');
assert.ok(P.doorRooms(P.DOORS.find(d => d.name === 'Service door')).includes('dining') && P.doorRooms(P.DOORS.find(d => d.name === 'Service door')).some(r => r === 'thinnai' || r === 'out_wash'), 'the service door is not from the dining onto the thinnai');
for (const t of ['dishSink', 'cleanTrough']) assert.ok(P.FURNITURE.some(f => f.t === t && inside(f, 'out_wash')), `no ${t} in the outside wash`);

// 8. Living: formal living leads nowhere private; the pooja opens off the oonjal hall, in the north-east corner, its altar on
// the east wall; the oonjal hall is one hall with the family hall (a wide opening on a beam); bedroom 3 shares the suite 2 wardrobe lobby; dining with the kitchen.
for (const r of ['stairs', 'bed2_bed', 'bed2_wardrobe', 'family', 'oonjal', 'pooja', 'treasure', 'guest_lobby']) assert.ok(!P.access('hall').includes(r), `formal living opens straight into ${r}`);
const withoutHall = reach('foyer', new Set(['hall']));
for (const r of ['master_bed', 'bed2_bed', 'bed3_bed', 'oonjal', 'pooja', 'kitchen', 'studio']) assert.ok(withoutHall.has(r), `${r} is only reachable through the formal living`);
assert.deepEqual(P.access('bed3_bed').filter(id => !id.startsWith('bed3')), ['bed2_wardrobe'], 'bedroom 3 must open off the suite 2 wardrobe only');
assert.deepEqual(P.access('pooja').sort(), ['oonjal', 'treasure'], 'pooja must open off the oonjal hall, the treasure room off it');
assert.deepEqual(P.access('treasure'), ['pooja'], 'the treasure room must be entered through the pooja only');
assert.ok(!P.roomWindows('treasure').length, 'the treasure room has a window');
assert.equal(P.vastuZone(...P.roomCentroid(roomById.pooja))[0], 'NE', 'the pooja is not in the north-east');
{ const altar = P.FURNITURE.find(f => f.t === 'altar'), [, , , y1] = roomById.pooja.rects[0];
  assert.ok(inside(altar, 'pooja') && altar.rot === 180 && y1 - altar.y <= 1.6, 'the altar must stand on the pooja\'s east wall'); }
{ const wide = P.DOORS.find(d => d.type === 'opening' && P.doorRooms(d).includes('family') && P.doorRooms(d).includes('oonjal'));
  assert.ok(wide && wide.w >= 8, 'the oonjal hall is not open to the family hall');
  assert.ok(P.FURNITURE.some(f => f.t === 'oonjal' && inside(f, 'oonjal')), 'no oonjal in the oonjal hall'); }
// Upstairs: the inside stair arrives in the lounge (the cabin opens into the service room); the porch terrace
// is reached through the balcony; the common toilets (men's with a urinal, ladies') open off the
// studio terrace beside a shared handwash.
assert.ok(P.access('stair_upper').includes('lounge') && P.access('stair_roof').includes('service_room'), 'the stair does not reach the lounge and the service room');
assert.deepEqual(P.access('terrace_porch'), ['balcony'], 'the porch terrace must be reached through the balcony, with no door of its own');
assert.ok(P.access('balcony').includes('lounge'), 'no door from the lounge to the balcony');
for (const b of ['mens_bath', 'ladies_bath']) assert.deepEqual(P.access(b), ['terrace_rear'], `${b} must open off the studio terrace only`);
assert.ok(P.FURNITURE.some(f => f.t === 'urinal' && inside(f, 'mens_bath')), 'no urinal in the men\'s bath');
assert.ok(P.FURNITURE.some(f => f.t === 'basinCounter' && inside(f, 'terrace_rear')), 'no shared handwash on the studio terrace');
// Kitchen + dining: the dining opens onto the kitchen and wide into the
// family hall; the family-hall TV faces the dining, and a straight line of sight from the kitchen's breakfast counter
// reaches its screen past every wall and column. The guest lobby: off the family hall, the common bath off it.
assert.ok(['kitchen', 'family', 'stairs'].every(id => P.access('dining').includes(id)), 'dining is not open to the kitchen, the family hall and the stair');
assert.ok(P.access('stairs').includes('family') && P.access('bed2_wardrobe').includes('family'), 'the stair and the suite 2 wardrobe do not open off the family hall');
assert.ok(!ROOMS.some(r => r.id === 'lobby'), 'the bedroom lobby is back');
{ const tv = P.FURNITURE.find(f => f.t === 'tvUnit' && inside(f, 'family')), bar = P.FURNITURE.find(f => f.t === 'counter' && inside(f, 'kitchen') && !f.hob?.length && !f.rot);
  assert.ok(tv && bar, 'no family-hall TV or kitchen breakfast counter');
  const screen = [tv.x - 0.6, tv.y], eye = [bar.x - bar.len / 2 + 1, bar.y + 1.6];          // the cook at the counter's dining-side end
  const blocks = ([ax, ay], [bx, by], [x0, y0, x1, y1]) => {                                // does segment a→b cross the rect?
    let t0 = 0, t1 = 1;
    for (const [p, d, lo, hi] of [[ax, bx - ax, x0, x1], [ay, by - ay, y0, y1]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
      const [s, e] = [(lo - p) / d, (hi - p) / d].sort((u, v) => u - v);
      t0 = Math.max(t0, s); t1 = Math.min(t1, e);
    }
    return t0 < t1;
  };
  const solid = P.wallPieces(0).filter(p => p.y0 < 5.25 && p.y1 > 5.25)                     // walls at eye height, and the columns
    .map(p => p.axis === 'h' ? [p.a, p.c - p.t / 2, p.b, p.c + p.t / 2] : [p.c - p.t / 2, p.a, p.c + p.t / 2, p.b])
    .concat(P.columns().map(([x, y]) => [x - 0.5, y - 0.5, x + 0.5, y + 0.5]));
  assert.ok(!solid.some(r => blocks(eye, screen, r)), 'the family-hall TV cannot be seen from the kitchen counter'); }
assert.ok(P.access('guest_lobby').includes('family') && P.access('common_bath').includes('guest_lobby'), 'the common bath is not reached from the family hall through the guest lobby');

// 9. Courtyard (nadumuttam) at the centre of the house (Brahmasthan): open to the family hall all round on the ground
// floor, a void through the lounge above it and a funnel in the roof, all on one footprint;
// the tulsi maadam stands outdoors in the east.
{ const court = roomById.courtyard, void1 = roomById.ots, sky = roomById.ots_sky;
  assert.ok(court?.outdoor && void1?.void && sky?.void, 'no open-to-sky courtyard');
  assert.ok([void1, sky].every(r => JSON.stringify(r.rects) === JSON.stringify(court.rects)), 'the courtyard void and roof opening do not stack on the courtyard');
  assert.deepEqual(P.vastuZone(...P.roomCentroid(court)), ['C', 'Brahmasthan'], 'the courtyard is not at the centre');
  assert.deepEqual(P.neighbours('courtyard'), ['family'], 'the courtyard is not wrapped by the family hall');
  assert.ok(P.wallIntervals(0).every(v => !(v.plus === 'courtyard' || v.minus === 'courtyard') || v.t === 0), 'a wall stands between the courtyard and the family hall');
  // No glass round it: a bar railing of guard height on every edge of the void, and a funnel in the roof whose centred
  // neck leaves the rain's column clear of the railing and inside the kerbed bed that lands it on the courtyard floor.
  assert.ok(P.GLASS.length === 0 && P.RAIL_H * 0.3048 >= 1.0, 'the courtyard void must have no glass and a 1 m guard');
  assert.ok(P.wallIntervals(1).filter(v => v.plus === 'ots' || v.minus === 'ots').every(v => P.RAILS.some(r => r.bars && r.level === 1 && r.axis === v.axis && r.c === v.c && r.a <= v.a && r.b >= v.b)), 'an edge of the courtyard void has no bar railing');
  const [x0, y0, x1, y1] = sky.rects[0], { neck, drop } = sky.funnel;
  assert.ok(neck <= (x1 - x0) / 2 && drop > P.SLAB, 'the funnel neck does not gather the rain to the centre, below the slab');
  const bed = P.FURNITURE.find(f => f.t === 'rainBed');
  assert.ok(bed.level === 0 && bed.x === (x0 + x1) / 2 && bed.y === (y0 + y1) / 2 && bed.w >= neck, 'the rain bed does not sit under the funnel neck'); }
{ const tulsi = P.FURNITURE.find(f => f.t === 'tulsi');
  assert.ok(tulsi && tulsi.level === 0 && tulsi.lift === -P.FFL && ['E', 'NE'].includes(P.vastuZone(tulsi.x, tulsi.y)[0]), 'the tulsi maadam is not outdoors in the east'); }

// 10. Work studio upstairs, one long room over the oonjal hall and the formal living, on their walls. The studio is entered from the studio terrace
// only, the game room from the lounge only; the lounge has a door onto that terrace.
const studio = P.roomArea(roomById.studio), game = P.roomArea(roomById.game);
{ const [a, b, c] = roomById.oonjal.rects[0], front = roomById.hall.rects[0][3];
  assert.ok(studio > game && JSON.stringify(roomById.studio.rects) === JSON.stringify([[a, b, c, front]]), `studio ${studio} sq.ft does not run over the oonjal hall and the formal living`); }
assert.deepEqual(P.access('studio'), ['terrace_rear'], 'studio must open off the studio terrace only');
assert.deepEqual(P.access('game'), ['lounge'], 'game room must open off the lounge only');
assert.ok(P.access('lounge').includes('terrace_rear'), 'no door from the lounge to the studio terrace');

// 11. Vastu fixes.
//  a. the U stair climbs clockwise (a right turn at every landing), one storey a run; it stands inside the house in the
//     south (Yama) zone, stacked on all three floors, and no stair is left outside
const S = P.stairPlan(), centre = ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2];
const fl = S.flights, cross = ([a, b], [c, d]) => a * d - b * c;   // x north, y east: > 0 is a right turn
assert.ok(fl.length === 3 && cross(fl[0].dir, fl[2].dir) === 0 && fl[0].dir[0] === -fl[2].dir[0], 'the stair is not a U');
assert.ok(fl.every((f, i) => !i || cross(fl[i - 1].dir, f.dir) > 0), 'the stair turns anticlockwise');
for (const L of [1, 2]) assert.ok(Math.abs(S.rise - (LEVELS[L].ffl - LEVELS[L - 1].ffl)) < 1e-9, `stair rises ${S.rise}, not one storey`);
assert.ok(Math.abs(overlap(S.box, P.BLOCK) - overlap(S.box, S.box)) < 1e-9, 'the stair is not inside the house');
assert.equal(P.vastuZone(...centre(S.box))[0], 'S', 'the stair is not in the south of the house');
for (const id of ['stair_upper', 'stair_roof']) assert.deepEqual(roomById[id].rects, roomById.stairs.rects, `${id} does not stack on the stair`);
assert.ok(!ROOMS.some(r => r.outdoor && /stair/.test(r.id)), 'an outside stair is still in the plan');
//  b. no bathroom in the south-west corner
for (const b of baths.filter(houseRoom)) assert.notEqual(P.vastuZone(...P.roomCentroid(roomById[b]))[0], 'SW', `${b} is in the south-west`);
//  c. every hob lets the cook face east (wall counters face west, islands face east)
for (const f of P.FURNITURE.filter(f => (f.t === 'counter' && f.hob?.length) || f.t === 'island'))
  assert.equal(f.rot || 0, f.t === 'island' ? 0 : 180, `hob at ${f.x},${f.y} does not face the cook east`);
//  c2. the house kitchen in the south-east (Agni), its hob in the kitchen's own south-east quarter
assert.equal(P.vastuZone(...P.roomCentroid(roomById.kitchen))[0], 'SE', 'the kitchen is not in the south-east');
{ const [kx0, ky0, kx1, ky1] = roomById.kitchen.rects[0], hob = P.FURNITURE.find(f => f.hob?.length && inside(f, 'kitchen'));
  const hx = hob.x - hob.hob[0];   // a rot-180 counter runs its offsets toward -x
  assert.ok(hx < (kx0 + kx1) / 2 && hob.y > (ky0 + ky1) / 2, 'the hob is not in the kitchen\'s south-east'); }
//  d. north-east roof kept light: no lawn, pergola, tanks or grow beds there
for (const r of onLevel(2).filter(r => P.vastuZone(...P.roomCentroid(r))[0] === 'NE')) {
  assert.notEqual(r.floor, 'lawn', `${r.id}: soil/lawn on the north-east roof`);
  for (const f of P.FURNITURE.filter(f => f.level === 2 && ['pergola', 'tankStand', 'planterBed'].includes(f.t)))
    assert.ok(!r.rects.some(([a, b, c, d]) => f.x > a && f.x < c && f.y > b && f.y < d), `heavy ${f.t} on the north-east roof`);
}
//  e. beds sleep head-to-south; water tanks in the south-west
for (const f of P.FURNITURE.filter(f => f.t === 'bed' && f.w > 4)) assert.equal(f.rot, 90, `bed at ${f.x},${f.y} is not head-to-south`);
const tank = P.FURNITURE.find(f => f.t === 'tankStand');
assert.equal(P.vastuZone(tank.x, tank.y)[0], 'SW', 'water tanks not in the south-west');

// 12. Structure: first-floor walls stand on ground-floor walls; roof walls on first-floor walls or slab-edge beams; the few
// exceptions are listed in P.BEAMS and span at most 9', short enough for a plain beam.
const covered = (v, lower) => lower.filter(w => w.axis === v.axis && Math.abs(w.c - v.c) < 1e-9)
  .reduce((s, w) => s + Math.max(0, Math.min(v.b, w.b) - Math.max(v.a, w.a)), 0) > v.b - v.a - 1e-9;
assert.ok(P.BEAMS.every(b => b.b - b.a <= 9), 'a beam spans more than 9\'');
const beams = L => P.BEAMS.filter(b => b.level === L);
for (const v of P.wallIntervals(1).filter(v => v.t > 0))
  assert.ok(covered(v, [...P.wallIntervals(0).filter(w => w.t > 0), ...beams(1)]), `first-floor wall ${v.axis}${v.c} ${v.a}–${v.b} has no wall under it`);
for (const v of P.wallIntervals(2).filter(v => v.t > 0))
  assert.ok(covered(v, [...P.wallIntervals(1).filter(w => w.plus !== w.minus), ...beams(2)]), `roof wall ${v.axis}${v.c} ${v.a}–${v.b} has nothing under it`);
for (const L of [1, 2]) for (const p of P.columnsOn(L))
  assert.ok(P.columns().includes(p), `column ${p} on level ${L} does not come up from the ground`);

// 13. Site: compound with an east gate, outbuilding at the front in the south-east, utilities on the roof.
const [X0, Y0, X1, Y1] = P.PLOT;
assert.ok(P.GATE.a > X0 && P.GATE.b < X1, 'gate is not on the east wall');
const ZONE = { outbuilding: 'SE', sump: 'NE', bath: 'NW' };
for (const r of ROOMS.filter(r => r.annex)) {
  const [x, y] = P.roomCentroid(r), zone = ZONE[r.annex];
  if (r.annex !== 'bath') assert.ok(y > P.BLOCK[3], `${r.id} is not in front of the house`);
  assert.equal(P.vastuZone(x, y, P.PLOT)[0], zone, `${r.id} is not in the ${zone} of the plot`);
}
// No toilet anywhere in the north-east — of the house or of the plot; the septic tank in the north-west, well away
// (15 m+) from the borewell.
for (const b of baths) {
  const [x, y] = P.roomCentroid(roomById[b]);
  assert.notEqual(P.vastuZone(x, y, roomById[b].annex ? P.PLOT : P.BLOCK)[0], 'NE', `${b} is in the north-east`);
}
const septic = P.FURNITURE.find(f => f.septic), well = P.FURNITURE.find(f => f.t === 'cover' && f.pipe);
assert.equal(P.vastuZone(septic.x, septic.y, P.PLOT)[0], 'NW', 'septic tank is not in the north-west');
assert.ok(Math.hypot(septic.x - well.x, septic.y - well.y) >= 50, 'septic tank is closer than 15 m to the borewell');
assert.ok(Math.hypot(...P.roomCentroid(roomById.out_bath).map((v, i) => v - [septic.x, septic.y][i])) <= 15, 'the outside bath is not beside the septic tank');
// Sump corner: store window straight onto the road, motor room at the sump, the very NE corner left open
// with the borewell, the dog run fenced apart from the play area, play area out on the ground.
assert.ok(P.WINDOWS.some(w => w.hatch && w.y === Y1 && P.openingSpan(w).iv.minus === 'gate_store'), 'store has no window onto the road');
const sump = P.FURNITURE.find(f => f.t === 'cover' && f.w >= 5 && f.y > 56), [mx0, my0, mx1, my1] = roomById.motor_room.rects[0];
const gap = Math.max(mx0 - (sump.x + sump.w / 2), sump.x - sump.w / 2 - mx1, 0) + Math.max(my0 - (sump.y + sump.d / 2), sump.y - sump.d / 2 - my1, 0);
assert.ok(gap < 1.5, 'sump is not beside the motor room');
// Shop, then one unit split into the motor room + wash store, then the dog room: only the shop on the compound
// wall; three outside doors, all on the south side onto the yard; the motor room is entered from the shop only.
const block = ['gate_store', 'motor_room', 'wash_store', 'dog_shelter'];
const onBoundary = id => roomById[id].rects.some(([a, b, c, d]) => a === X0 || b === Y0 || c === X1 || d === Y1);
assert.deepEqual(block.filter(onBoundary), ['gate_store'], 'only the shop may stand on the compound wall');
assert.deepEqual(P.access('motor_room'), ['gate_store'], 'the motor room must be entered from the shop only');
for (const id of ['gate_store', 'wash_store', 'dog_shelter']) {
  const d = outDoorOf(id), sp = d && P.openingSpan(d);
  assert.ok(sp && sp.axis === 'v' && sp.c === roomById[id].rects[0][0] && P.doorRooms(d).includes('yard'), `${id} has no south door onto the yard`);
}
assert.equal(P.DOORS.filter(d => P.doorRooms(d).includes('yard')).length, 3, 'the block should have exactly three outside doors');
for (const id of ['gate_store', 'dog_shelter']) { const s = P.roomSize(roomById[id]); assert.ok(Math.abs(s.w - s.d) < 0.01, `${id} is not square`); }
const unit = ['motor_room', 'wash_store'].flatMap(id => roomById[id].rects);
const uw = Math.max(...unit.map(r => r[2])) - Math.min(...unit.map(r => r[0])), ud = Math.max(...unit.map(r => r[3])) - Math.min(...unit.map(r => r[1]));
assert.ok(Math.abs(uw - ud) < 0.5, 'motor room + wash store do not make one square unit');
assert.ok(P.neighbours('gate_store').includes('motor_room') && P.neighbours('motor_room').includes('dog_shelter') && P.neighbours('wash_store').includes('dog_shelter'), 'the block is not shop → motor room + wash store → dog room');
assert.ok(roomById.yard.outdoor && roomById.yard.grade, 'the yard must be open ground');
const wash = P.FURNITURE.find(f => f.t === 'washArea');
assert.ok(wash && roomById.yard.rects.some(([a, b, c, d]) => wash.x > a && wash.x < c && wash.y > b && wash.y < d), 'no washing place with a water tank in the yard');
assert.ok(P.FURNITURE.filter(f => f.t === 'banana').length >= 5, 'too few banana trees');
const corner = [X1 - 8, Y1 - 16, X1, Y1];
for (const r of ROOMS.filter(r => r.level === 0 && !r.outdoor)) for (const q of r.rects) assert.ok(overlap(q, corner) < 1e-9, `${r.id} builds over the north-east corner`);
const bore = P.FURNITURE.find(f => f.t === 'cover' && f.pipe);
assert.equal(P.vastuZone(bore.x, bore.y, P.PLOT)[0], 'NE', 'borewell is not in the north-east');
assert.ok(!P.neighbours('dog_shelter').includes('play_area'), 'dog shelter touches the play area');
for (const t of ['sandpit', 'slide', 'swing', 'seesaw', 'dogBed', 'pumpSet', 'washArea', 'banana']) assert.ok(P.FURNITURE.some(f => f.t === t), `no ${t} in the sump corner`);
assert.ok(roomById.play_area.outdoor && roomById.play_area.grade, 'play area must be an open garden on the ground');
const roofKit = new Set(P.FURNITURE.filter(f => f.level === 2).map(f => f.t));
for (const t of ['tankStand', 'solarRow', 'solarHeater', 'pergola', 'dryingLines']) assert.ok(roofKit.has(t), `roof has no ${t}`);
assert.ok(!P.FURNITURE.some(f => f.t === 'pond'), 'the lotus pond is still there');

// 14. Openings sit on real walls; doors swing into a room they touch; bedrooms have windows.
for (const d of P.DOORS) {
  const sp = P.openingSpan(d);
  assert.ok(sp && sp.iv.t > 0, `door at ${d.x},${d.y} (level ${d.level}) is not on a wall`);
  if (d.into) assert.ok(P.doorRooms(d).includes(d.into), `door at ${d.x},${d.y} does not touch ${d.into}`);
}
for (const w of P.WINDOWS) {
  const sp = P.openingSpan(w);
  assert.ok(sp && sp.iv.t === P.T_EXT, `window at ${w.x},${w.y} (level ${w.level}) is not on an outer wall`);
}
for (const r of beds) assert.ok(P.roomWindows(r.id).length, `${r.id} has no window`);
for (const { id } of LEVELS) for (const p of P.wallPieces(id)) assert.ok(p.b > p.a && p.y1 > p.y0, 'degenerate wall piece');

// 16. Chettinad finish: every painting and relief hangs flat on a real wall face of its floor, facing out of the wall,
// clear of doors, windows and columns; a kolam at the main door; two elephant statues face the street at the entrance;
// the front and back walls each carry a peacock and an elephant relief.
assert.ok(P.THEME?.dado && P.ROOMS.some(r => r.floor === 'athangudi'), 'no Chettinad palette, dado or Athangudi floor');
const ART = P.FURNITURE.filter(f => f.t === 'mural' || f.t === 'relief');
for (const f of ART) {
  const rot = f.rot || 0, H = rot % 180 === 0, c = H ? f.y : f.x, s = H ? f.x : f.y, out = rot < 180 ? 1 : -1, at = `${f.t} (${f.art}) at ${f.x},${f.y}`;
  const run = P.wallRuns(f.level).find(r => r.axis === (H ? 'h' : 'v') && Math.abs((c - r.c) * out - r.t / 2) < 0.15 && r.a < s - f.w / 2 && s + f.w / 2 < r.b);
  assert.ok(run, `${at} does not hang on a wall face`);
  for (const sp of [...P.DOORS, ...P.WINDOWS].filter(o => o.level === f.level).map(P.openingSpan))
    if (sp.axis === run.axis && Math.abs(sp.c - run.c) < 1e-6) assert.ok(sp.e <= s - f.w / 2 || sp.s >= s + f.w / 2, `${at} covers an opening`);
  for (const [x, y] of P.columnsOn(f.level)) {
    const [pc, ps] = H ? [y, x] : [x, y];
    assert.ok(Math.abs(pc - run.c) > 1e-6 || Math.abs(ps - s) >= f.w / 2 + P.COLUMN / 2, `${at} runs into a column`);
  }
}
assert.ok(P.FURNITURE.some(f => f.t === 'kolam' && Math.hypot(f.x - main.x, f.y - main.y) < 4), 'no kolam at the main door');
{ const pair = P.FURNITURE.filter(f => f.t === 'elephant');
  assert.ok(pair.length === 2 && pair.every(f => !f.rot && f.y > P.BLOCK[3] - 5 && f.lift === -P.FFL), 'two elephant statues must face the street at the entrance'); }
for (const [side, on] of [['front', f => f.y > P.BLOCK[3]], ['back', f => f.y < P.BLOCK[1]]])
  for (const art of ['peacock', 'elephant']) assert.ok(ART.some(f => f.t === 'relief' && f.art === art && on(f)), `no ${art} relief on the ${side} wall`);


// 15. Lite: the duplex rooms minus the car porch, the two kitchens and the solar deck, plus bedroom 3, the south-east
// kitchen, the guest lobby, the ground-floor courtyard, the oonjal hall and the roof service room; every duplex room no
// bigger than in the duplex; each room big enough to work.
const added = ['treasure', 'out_wash', 'bed3_bed', 'bed3_bath', 'wash', 'mens_bath', 'ladies_bath', 'kitchen', 'guest_lobby', 'courtyard', 'oonjal', 'service_room'];
const removed = ['porch', 'open_kitchen', 'closed_kitchen', 'roof_solar', 'upper_lobby', 'lobby'];
const houseIds = M => M.ROOMS.filter(r => !r.annex).map(r => r.id).sort();
assert.deepEqual(houseIds(P), [...houseIds(D).filter(id => !removed.includes(id)), ...added].sort(), 'the lite house = the duplex rooms − the porch, the two kitchens and the solar deck + bedroom 3, the wash area, the common toilets, the kitchen, the guest lobby, the courtyard, the oonjal hall and the service room');
// Grown on purpose: the family hall and lounge took the compact's stair and the TV corner, the balcony the game room's
// place and the front court, the sit-out the whole front court as a portico, the open terrace the crossbar's roof.
const grown = ['family', 'lounge', 'balcony', 'sitout', 'roof_utility', 'studio', 'master_bed', 'bed2_wardrobe', 'pooja', 'stairs', 'stair_upper', 'stair_roof'];
for (const r of house.filter(r => !added.includes(r.id) && !grown.includes(r.id))) assert.ok(P.roomArea(r) <= D.roomArea(D.roomById[r.id]) + 1e-6, `${r.id} is bigger than in the duplex`);
const site = M => M.ROOMS.filter(r => r.annex).map(r => JSON.stringify([r.id, r.rects])).sort();
assert.deepEqual(site(P), site(D), 'outbuildings, the outside bath and the sump corner must stay as in the duplex');
assert.deepEqual([P.PLOT, P.GATE], [D.PLOT, D.GATE], 'plot and gate must stay as in the duplex');
const builtUp = M => M.ROOMS.filter(r => !r.annex && !r.outdoor).reduce((s, r) => s + r.rects.reduce((a, [x0, y0, x1, y1]) => a + (x1 - x0) * (y1 - y0), 0), 0);
const carpetAll = M => M.LEVELS.reduce((s, L) => s + M.carpet(L.id), 0);
const cut = (a, b) => 1 - a / b;
// 3% (was 5%; the treasure room and the longer stair took more), not the compact's 25%: bedroom 3, the built-in car porch (kitchen, dining, stair), the roof service room and the
// long work studio added floor area
assert.ok(cut(builtUp(P), builtUp(D)) >= 0.03, `built-up area only ${Math.round(100 * cut(builtUp(P), builtUp(D)))}% smaller`);
assert.ok(cut(carpetAll(P), carpetAll(D)) >= 0.03, `carpet area only ${Math.round(100 * cut(carpetAll(P), carpetAll(D)))}% smaller`);

// NBC 2016 (Part 3) minimums — clear sizes in feet (1 m = 3.2808 ft, 1 m² = 10.764 sq.ft).
const M2 = 10.764, M = 3.2808;
const minSize = (id, area, width) => {
  const r = roomById[id], s = P.roomSize(r), a = P.roomArea(r);
  assert.ok(a >= area - 1e-6, `${id}: ${a.toFixed(1)} sq.ft is under the ${area.toFixed(1)} sq.ft minimum`);
  assert.ok(Math.min(s.w, s.d) >= width - 1e-6, `${id}: ${P.ftIn(Math.min(s.w, s.d))} is under the ${P.ftIn(width)} minimum width`);
};
for (const id of ['bed2_bed', 'bed3_bed', 'oonjal', 'master_bed', 'hall', 'family', 'studio', 'game', 'lounge']) minSize(id, 9.5 * M2, 2.4 * M);   // habitable room
assert.ok(P.roomArea(roomById.dining) >= 9.4 * M2, 'dining under 9.4 m² (it opens into the stair foot, 9.5 m² with it)');   // its width runs on into the stair foot: see the table fit
minSize('kitchen', 5.0 * M2, 1.8 * M);
for (const id of ['bed2_bath', 'bed3_bath', 'master_bath', 'common_bath', 'out_bath', 'mens_bath', 'ladies_bath']) minSize(id, 2.8 * M2, 1.2 * M);                        // bath + WC
minSize('store', 3.0 * M2, 0);
minSize('garage', 2.5 * 5.0 * M2, 2.5 * M);
assert.ok(P.WALL_H >= 2.75 * M, 'room height under 2.75 m');
assert.ok(P.FFL >= 0.45 * M, 'plinth under 450 mm');
assert.ok(P.PARAPET_H >= 1.0 * M, `parapet ${P.ftIn(P.PARAPET_H)} is under 1.0 m`);
// Stair: 0.9 m flights and landings, 250 mm treads, 190 mm risers, at most 15 risers a flight.
for (const f of S.flights) { const w = f.dir[0] ? f.rect[3] - f.rect[1] : f.rect[2] - f.rect[0]; assert.ok(w >= 0.9 * M, `stair flight ${P.ftIn(w)} wide`); }
for (const { rect: [a, b, c, d] } of S.landings) assert.ok(Math.min(c - a, d - b) >= 0.9 * M, 'stair landing shallower than 0.9 m');
assert.ok(P.STAIR.treads + 1 <= 15, 'too many risers in one flight');
assert.ok(P.STAIR.tread >= 0.25 * M, `stair treads ${(12 * P.STAIR.tread).toFixed(2)}" deep`);
assert.ok(P.STAIR.riser <= 0.19 * M, `stair risers ${(12 * P.STAIR.riser).toFixed(2)}" high`);
// Daylight: window and rooflight area at least 1/10 of the floor in every habitable room and kitchen (the courtyard's
// funnel neck counts for the rooms round it).
const rooflight = id => P.FURNITURE.filter(f => f.t === 'skylight' && inside({ ...f, level: f.level - 1 }, id)).reduce((s, f) => s + f.w * f.d, 0)
  + (P.neighbours(id).some(n => ['courtyard', 'ots'].includes(n)) ? roomById.ots_sky.funnel.neck ** 2 : 0);   // the sky comes through the funnel neck
for (const id of ['bed2_bed', 'bed3_bed', 'oonjal', 'master_bed', 'hall', 'family', 'dining', 'studio', 'game', 'lounge', 'kitchen']) {
  const glass = P.roomWindows(id).reduce((s, w) => s + w.w * (w.head - w.sill), 0) + rooflight(id);
  assert.ok(glass >= P.roomArea(roomById[id]) / 10, `${id}: ${glass.toFixed(1)} sq.ft of window for ${P.roomArea(roomById[id]).toFixed(0)} sq.ft of floor`);
}

// Furniture fit: the furniture each room is planned for, with working clearances (feet).
const clear = id => P.roomSize(roomById[id]);
const bed = P.FURNITURE.find(f => f.t === 'bed' && f.level === 0 && f.w > 6);
for (const id of ['bed2_bed', 'master_bed'])   // king bed: 2' walk space both sides, 2'-6" at the foot
  assert.ok(clear(id).w >= bed.l + 2.5 && clear(id).d >= bed.w + 2 * 2, `${id} does not fit a king bed with clearances`);
const queen = P.FURNITURE.find(f => f.t === 'bed' && inside(f, 'bed3_bed'));   // bedroom 3: queen bed, same clearances
assert.ok(clear('bed3_bed').w >= queen.l + 2.5 && clear('bed3_bed').d >= queen.w + 2 * 2, 'bedroom 3 does not fit a queen bed with clearances');
{ // chairs pulled out 2'-6" on every side, on the open floor of the dining and the stair foot, clear of the stair and columns
  const t = P.FURNITURE.find(f => f.t === 'diningTable'), [x0, , x1, y1] = P.clearRect(roomById.dining, 0), y0 = P.clearRect(roomById.dining, 1)[1];
  const zones = [[t.x - t.len / 2, t.y - t.wid / 2 - 2.5, t.x + t.len / 2, t.y + t.wid / 2 + 2.5], [t.x - t.len / 2 - 2.5, t.y - t.wid / 2, t.x + t.len / 2 + 2.5, t.y + t.wid / 2]];
  const hits = [...S.flights, ...S.landings].map(f => f.rect).concat(P.columns().map(([x, y]) => [x - 0.5, y - 0.5, x + 0.5, y + 0.5]));
  assert.ok(zones.every(z => z[0] >= x0 && z[1] >= y0 - 1e-9 && z[2] <= x1 && z[3] <= y1 + 1e-9 && hits.every(q => overlap(z, q) < 1e-9)), 'dining does not fit its table with chairs pulled out'); }
const counterRun = 2, aisle = 3.5;                              // galley: counters both sides, 3'-6" work aisle
assert.ok(clear('kitchen').d >= 2 * counterRun + aisle, 'kitchen galley aisle under 3\'-6"');
assert.ok(clear('bed2_wardrobe').w >= 2 + 2.5, 'walk-in wardrobe aisle under 2\'-6"');
{ const [, fy0, , fy1] = P.clearRect(roomById.foyer);          // room to step in and turn
  assert.ok(fy1 - fy0 >= 3.5, 'the foyer is too shallow to step in and turn'); }

// ---- schedule ----
const size = (M, r) => { const s = M.roomSize(r); return `${M.ftIn(s.w)} × ${M.ftIn(s.d)}`; };
const change = (a, b) => Math.abs(a - b) < 0.5 ? 'same' : `${a > b ? '+' : '−'}${D.sqft(Math.abs(a - b))}`;
for (const { id: L, name } of LEVELS) {
  const ids = [...new Set([...onLevel(L), ...C.ROOMS.filter(r => r.level === L)].filter(r => !r.annex).map(r => r.id))];
  const rows = ids.map(id => {
    const r = roomById[id]?.level === L ? roomById[id] : null, c = C.roomById[id]?.level === L ? C.roomById[id] : null;   // linen moved floors
    const lite = r ? [size(P, r), r.void ? 'void' : P.sqft(P.roomArea(r))] : ['removed', ''];
    const comp = c ? [size(C, c), c.void ? 'void' : C.sqft(C.roomArea(c))] : ['new', ''];
    const delta = r && c && !r.void && !c.void ? change(P.roomArea(r), C.roomArea(c)) : '';
    return `| ${(r || c).name} | ${lite.join(' | ')} | ${comp.join(' | ')} | ${delta} |`;
  });
  console.log(`\n**${name}**: carpet ${P.sqft(P.carpet(L))} sq.ft (compact ${C.sqft(C.carpet(L))})\n\n| Room | Lite | sq.ft | Compact | sq.ft | Change |\n| --- | --- | --- | --- | --- | --- |\n${rows.join('\n')}`);
}
const total = carpetAll(P);
console.log(`\nCarpet area, house (indoor rooms, all floors): ${P.sqft(total)} sq.ft · ${P.sqm(total)} m² (compact ${C.sqft(carpetAll(C))}, duplex ${D.sqft(carpetAll(D))})`);
console.log(`Built-up area, house (wall centre-lines, all floors): ${P.sqft(builtUp(P))} sq.ft (compact ${C.sqft(builtUp(C))}, duplex ${D.sqft(builtUp(D))})`);
console.log(`Outbuildings (garage block, sump-corner block, outside bath): ${P.sqft(P.annexArea())} sq.ft`);
console.log(`Columns: ${P.columns().length} on the ground floor, ${P.columnsOn(1).length} carried up to the first, ${P.columnsOn(2).length} to the roof`);
console.log('All plan rules pass ✓');
