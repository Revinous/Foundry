// A freehand loft in studio units. Rows describe height, half-width, front
// and back depth. The head faces +Z and the facial relief follows the loft.
const skull = [
  [-1.05, .002, .57, .565], [-1.02, .20, .75, .30],
  [-.94, .33, .84, -.04], [-.82, .48, .85, -.31],
  [-.68, .59, .86, -.49], [-.48, .66, .86, -.63],
  [-.26, .74, .85, -.78], [-.09, .78, .86, -.91],
  [.12, .76, .88, -.99], [.34, .78, .88, -1.01],
  [.60, .77, .83, -.97], [.86, .71, .72, -.86],
  [1.07, .58, .55, -.67], [1.21, .39, .36, -.46],
  [1.28, .20, .16, -.26], [1.30, .001, -.04, -.042]
];
const shoulders = [
  [-1.87, 1.18, .66, -.84], [-1.74, 1.16, .61, -.81],
  [-1.59, .89, .49, -.73], [-1.44, .60, .37, -.67],
  [-1.27, .455, .32, -.61], [-1.04, .425, .31, -.58],
  [-.76, .46, .36, -.53], [-.37, .47, .39, -.40]
];

function profile(rows, y) {
  let i = 1;
  while (i < rows.length - 1 && rows[i][0] < y) i++;
  const a = rows[Math.max(0, i - 2)], b = rows[i - 1];
  const c = rows[i], d = rows[Math.min(i + 1, rows.length - 1)];
  const delta = c[0] - b[0], t = (y - b[0]) / delta;
  // Cubic Hermite interpolation with tangents in height space.
  return [1, 2, 3].map(k =>
    b[k] + (c[k] - b[k]) * t*t*(3 - 2*t) + delta*t*(1 - t) * (
      (1 - t)*(c[k] - a[k])/(c[0] - a[0]) - t*(d[k] - b[k])/(d[0] - b[0])
    ));
}

const bell = t => Math.exp(-t*t);
const clamp = x => Math.max(0, Math.min(1, x));
const turn = 2 * Math.PI;

// Controls are signed fractions of the available sculpting range.
export function sculptBust({jaw = 0, cheeks = 0, bridge = 0, smile = 0} = {}) {
  if (![jaw, cheeks, bridge, smile].every(x => Number.isFinite(x) && Math.abs(x) <= 1)) {
    throw new RangeError("Anatomy controls must be between -1 and 1.");
  }
  const positions = [], indices = [], colors = [];
  function point(x, y, z, shade) {
    positions.push(x, y, z);
    colors.push(shade, shade, shade);
  }
  // Join the seam by index so the normals also wrap.
  function loft(slices, rows, section) {
    const start = positions.length / 3;
    for (let j = 0; j <= rows; j++) {
      const sample = section(j / rows);
      for (let i = 0; i < slices; i++) {
        sample(turn*(i / slices - .5));
        if (j === rows) continue;
        const a = start + j*slices + i, b = a + (i + 1 === slices ? 1 - slices : 1);
        indices.push(a, b, a + slices, b, b + slices, a + slices);
      }
    }
  }

  loft(256, 240, v => {
    // Concentrate rings across the lids, nostrils and lips.
    const y = v < .75 ? -1.05 + 1.8*v : .30 + Math.sin((v - .75)*turn);
    const [width, front, back] = profile(skull, y);
    const radius = width * (1 + jaw*.16*bell((y + .71)/.30) + cheeks*.055*bell((y + .12)/.19));
    return angle => {
      const t = angle - .66*Math.sin(angle), cos = Math.cos(t);
      const x = radius*Math.sin(t), u = Math.abs(x);
      let z = back + (front - back) * (.5 + .5*cos);
      const face = clamp(cos*2);
      let shade = 1;
      if (cos > 0) {
        const g = (cx, cy, w, h) => bell((u - cx)/w)*bell((y - cy)/h);
        // Flatten the facial plane. The malar ridge turns into the temple.
        let relief = .19*(1 - cos)*bell((y + .04)/.59);
        relief += (.065 + cheeks*.070)*g(.44, -.14 + .22*(u - .44), .23, .165)
          - .029*g(.47, -.44, .16, .22) + .059*g(0, -.88, .235, .12);

        // Sculpt a continuous closed lid, its crease and the supraorbital arch.
        const e = (u - .335)/.197, lid = y - (.012 + .035*e*e + .014*e);
        const span = bell(e*e), seam = span*bell(lid/.011);
        const arch = .205 - .044*e*e + .018*e;
        relief += -.126*g(.33, .052, .235, .155) + .066*g(.34, arch, .265, .095)
          + .094*g(.332, .052, .151, .094) - .026*seam
          - .017*span*bell((lid - .091 + .05*e*e)/.018)
          + .014*span*bell((lid + .036)/.032);
        shade -= .29*g(.33, .067, .223, .14) + .57*seam;

        // Bridge, tip, ala and undercut. Keep the wings separate from bridge height.
        const nose = 1 + .35*bridge, wing = g(.108, -.311, .042, .021);
        relief += nose*(.164*g(0, -.123, .097, .285) + .136*g(0, -.247, .108, .090))
          + .108*g(.139, -.274, .066, .065) - .045*wing
          - .018*g(.207, -.29, .022, .062) - .021*g(0, -.353, .164, .031);
        shade -= .74*wing + .17*g(0, -.337, .172, .05);

        // Cupid's bow and philtrum. Lift the cheek fold with the mouth corner.
        const m = u/.278, taper = bell(m*m*m);
        const line = y + .573 - (.023 + .068*smile)*m*m + .014*bell((u - .083)/.053);
        const split = taper*bell(line/.012);
        relief += .013*g(.049, -.433, .029, .079) + .036*g(0, -.531, .275, .18)
          + taper*(.068*bell((line - .037 - .012*bell((u - .084)/.048))/.037)
            + .084*bell((line + .053)/.049)*bell(m))
          - .025*split - .032*bell((u - .272)/.046)*bell(line/.039)
          - .024*g(0, -.719, .16, .035)
          - .011*g(.264 - .53*(y + .414), -.402 + .026*smile, .037, .109);
        shade -= .62*split + .085*taper*bell(line/.088);
        z += relief*face;
      }
      const earSeat = bell((z + .025)/.105)*bell((y + .10)/.195);
      point(x*(1 - .081*earSeat), y, z, 1 - face*clamp(1 - shade));
    };
  });

  // Tilted pinnae. Each outer rim surrounds a recessed concha.
  for (const side of [-1, 1]) loft(64, 60, v => {
    const h = Math.sin(Math.PI*(v - .5)), r = Math.sqrt(1 - h*h);
    return angle => {
      const w = side*r*Math.sin(angle), out = r*Math.cos(angle);
      const depth = .134*w*(1 + .25*h);
      const rim = bell((Math.hypot(w, h) - .79)/.13);
      const bowl = bell((w + .20)/.43)*bell((h + .12)/.52);
      const relief = out*(.102 + .09*rim - .037*bowl + .036*bell((w - .21)/.16));
      point(side*(.732 + .058*h + .53*depth + relief), -.101 + .273*h,
        -.025 - depth - .055*h + .59*relief, 1 - .52*bowl);
    };
  });

  loft(128, 72, v => {
    const y = -1.87 + 1.46*v, [width, front, back] = profile(shoulders, y);
    return angle => {
      const x = width*Math.sin(angle), cos = Math.cos(angle);
      const tendon = bell((Math.abs(x) - .20 - .38*(y + 1.38))/.085);
      const clavicle = bell((y + 1.772 - .165*Math.abs(x))/.059);
      const relief = .054*tendon + .057*clavicle - .05*bell(x/.12);
      point(x, y, back + (front - back)*(.5 + .5*cos) + relief*clamp(cos*2),
        1 - .4*bell((y + .94)/.31));
    };
  });
  return {positions, indices, colors};
}
