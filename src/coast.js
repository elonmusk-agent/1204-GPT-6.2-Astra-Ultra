import * as THREE from 'three';

const TAU = 2 * Math.PI;
const seaLevel = -0.83;

// Batch fixed scenery by lighting model. Individual facets keep their painted colours.
function painter(material) {
  const positions = [],
    normals = [],
    colors = [];
  const vec = new THREE.Vector3(),
    normal = new THREE.Vector3();
  const pointMatrix = new THREE.Matrix4(),
    normalMatrix = new THREE.Matrix3();
  const quaternion = new THREE.Quaternion(),
    rotation = new THREE.Euler();
  const color = new THREE.Color(),
    topColor = new THREE.Color(),
    bottomColor = new THREE.Color();
  function vertex(p, n) {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    colors.push(color.r, color.g, color.b);
  }
  return {
    form(geometry, xyz, scale, hex, angles = [0, 0, 0], underside) {
      quaternion.setFromEuler(rotation.set(...angles));
      pointMatrix.compose(new THREE.Vector3(...xyz), quaternion, new THREE.Vector3(...scale));
      normalMatrix.getNormalMatrix(pointMatrix);
      color.set(hex);
      if (underside) {
        topColor.set(hex);
        bottomColor.set(underside);
      }
      const p = geometry.attributes.position,
        n = geometry.attributes.normal;
      const count = geometry.index ? geometry.index.count : p.count;
      for (let i = 0; i < count; i++) {
        const index = geometry.index ? geometry.index.getX(i) : i;
        if (underside) {
          const light = THREE.MathUtils.smoothstep(p.getY(index) - p.getX(index) * 0.16, -0.81, 0.24);
          color.lerpColors(bottomColor, topColor, light);
        }
        vertex(
          vec.fromBufferAttribute(p, index).applyMatrix4(pointMatrix),
          normal.fromBufferAttribute(n, index).applyMatrix3(normalMatrix).normalize(),
        );
      }
    },
    tri(a, b, c, hex, bHex = hex, cHex = hex) {
      color.set(hex);
      const A = new THREE.Vector3(...a),
        B = new THREE.Vector3(...b),
        C = new THREE.Vector3(...c);
      const n = new THREE.Vector3()
        .subVectors(B, A)
        .cross(new THREE.Vector3().subVectors(C, A))
        .normalize();
      vertex(A, n);
      color.set(bHex);
      vertex(B, n);
      color.set(cHex);
      vertex(C, n);
    },
    mesh() {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeBoundingSphere();
      return new THREE.Mesh(geo, material);
    },
  };
}

function randomSequence(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function createCoast() {
  const group = new THREE.Group();
  group.name = 'The coast road';
  const rng = randomSequence(72813);
  const pick = (items) => items[Math.floor(rng() * items.length)];
  const range = (a, b) => a + (b - a) * rng();
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const ink = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const water = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const stone = new THREE.IcosahedronGeometry(1, 0);
  const softStone = new THREE.IcosahedronGeometry(1, 1);
  const box = new THREE.BoxGeometry();
  const towerGeometry = new Map();
  const cylinders = (top, bottom, sides) => {
    const key = [top, bottom, sides].join(',');
    if (!towerGeometry.has(key)) towerGeometry.set(key, new THREE.CylinderGeometry(top, bottom, 1, sides));
    return towerGeometry.get(key);
  };
  const cylinder = (p, x, y, z, top, bottom, height, c, sides = 12) =>
    p.form(cylinders(top, bottom, sides), [x, y + height / 2, z], [1, height, 1], c);
  function rod(p, a, b, radius, color, taper = 1, sides = 6) {
    const v = new THREE.Vector3(...a),
      end = new THREE.Vector3(...b),
      diff = end.clone().sub(v);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      diff.clone().normalize(),
    );
    const e = new THREE.Euler().setFromQuaternion(q);
    p.form(cylinders(taper, 1, sides), v.lerp(end, 0.5).toArray(), [radius, diff.length(), radius], color, [
      e.x,
      e.y,
      e.z,
    ]);
  }
  const quad = (p, a, b, c, d, col) => {
    p.tri(a, b, d, col);
    p.tri(b, c, d, col);
  };
  const strip = (p, x0, x1, z0, z1, y, col) =>
    quad(p, [x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], col);
  const add = (p, shadows = false) => {
    const mesh = p.mesh();
    mesh.receiveShadow = shadows;
    group.add(mesh);
    return mesh;
  };

  // Broad planes carry the horizon and receive the rider's shadow.
  const ground = painter(lit);
  strip(ground, -180, 180, -3.36, 38, -0.055, '#d6c493');
  strip(ground, -180, 180, -2.17, 2.38, -0.006, '#c5b792');
  strip(ground, -180, 180, -1.97, -1.92, 0.002, '#f2e6c8');
  strip(ground, -180, 180, 2.13, 2.18, 0.002, '#f2e6c8');
  quad(
    ground,
    [-180, -0.055, -3.36],
    [180, -0.055, -3.36],
    [180, -1.95, -3.75],
    [-180, -1.95, -3.75],
    '#a38762',
  );
  add(ground, true);

  const surface = painter(water);
  // A handful of broad colour bands feather the shallows into open water.
  const waterBands = [
    [-2.75, '#a5d4c1'],
    [-5.5, '#9cd1c2'],
    [-11, '#83c5bc'],
    [-20, '#76bac0'],
    [-42, '#7fbac2'],
    [-85, '#a0cbd1'],
    [-210, '#bdd8d6'],
  ];
  for (let i = 0; i < waterBands.length - 1; i++) {
    const [z0, near] = waterBands[i],
      [z1, far] = waterBands[i + 1];
    const w = new THREE.PlaneGeometry(430, z0 - z1).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(w, water);
    mesh.position.set(0, seaLevel, (z0 + z1) / 2);
    const colours = [],
      pos = w.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const c = new THREE.Color(pos.getZ(j) > 0 ? near : far);
      colours.push(c.r, c.g, c.b);
    }
    w.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    group.add(mesh);
  }

  for (let i = 0; i < 780; i++) {
    // Stagger short, tapered woodcut-like strokes so they read as waves in perspective.
    const z = -3.8 - Math.pow(rng(), 1.35) * 55;
    const x = range(-65, 65),
      y = seaLevel + range(0.005, 0.035);
    const len = range(0.18, 1.0) * (1 - z / 40),
      depth = range(0.018, 0.065) * (1 - z / 55);
    const col = pick(['#c3e2d4', '#c2e1d8', '#b3dbcf', '#a1ccc7', '#e5eadd']);
    quad(
      surface,
      [x - len / 2, y, z],
      [x + len * 0.24, y, z + depth],
      [x + len / 2, y, z],
      [x - len * 0.2, y, z - depth * 0.18],
      col,
    );
  }
  // Short, broken swell crests carry more visual weight than the distant surface glints.
  function swell(x, z, length, width) {
    const y = seaLevel + 0.045;
    const points = [
      [-0.5, 0, 0],
      [-0.31, -0.1, 0.23],
      [-0.1, -0.14, 0.3],
      [0.17, 0.12, 0.2],
      [0.37, 0.03, 0.16],
      [0.5, -0.12, 0],
    ];
    for (let i = 0; i < points.length - 1; i++) {
      const [u, a, wa] = points[i],
        [v, b, wb] = points[i + 1];
      quad(
        surface,
        [x + u * length, y, z + a * width],
        [x + u * length, y + 0.026 * wa, z + (a + wa) * width],
        [x + v * length, y + 0.026 * wb, z + (b + wb) * width],
        [x + v * length, y, z + b * width],
        '#d4e5d6',
      );
    }
  }
  [
    [-8.4, -6.5, 1.23, 0.44],
    [-9.34, -6.54, 0.41, 0.31],
    [-5.1, -9.4, 1.51, 0.48],
    [-11.65, -12.83, 1.76, 0.57],
    [-12.92, -12.8, 0.49, 0.41],
    [1.25, -7.6, 1.18, 0.46],
    [3.4, -10.65, 1.57, 0.52],
    [5.57, -10.74, 0.48, 0.31],
    [6.97, -6.65, 1.52, 0.48],
    [-3.8, -20, 1.8, 0.59],
    [-15.52, -23.6, 1.96, 0.55],
    [13.1, -19.85, 1.81, 0.59],
    [12.2, -5.3, 1.23, 0.4],
  ].forEach((args) => swell(...args));
  const ripples = add(surface);

  const landscape = painter(lit);
  function islet(x, z, rx, rz, height) {
    const n = 17,
      ring = [];
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n,
        r = range(0.79, 1.09),
        h = height * range(0.83, 1.05);
      const dx = Math.cos(a) * rx * r,
        dz = Math.sin(a) * rz * r;
      ring.push({
        shore: [x + dx * 1.12, seaLevel - 0.06, z + dz * 1.12],
        lower: [x + dx * 1.035, seaLevel + h * (0.21 + 0.09 * Math.sin(a * 3)), z + dz * 1.035],
        shelf: [x + dx * 1.018, seaLevel + h * (0.44 + 0.06 * Math.sin(a * 4 + 1)), z + dz * 1.018],
        seam: [x + dx * 0.994, seaLevel + h * (0.51 + 0.07 * Math.sin(a * 4 + 1)), z + dz * 0.994],
        lip: [x + dx * 0.96, seaLevel + h, z + dz * 0.96],
        top: [x + dx * 0.89, seaLevel + h + 0.055, z + dz * 0.89],
      });
    }
    const sandstone = ['#cba27d', '#d4ad84', '#dbb589', '#c49e79'];
    const cap = ['#8d9759', '#acaa69', '#a0a063'];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % n];
      quad(landscape, a.shore, b.shore, b.lower, a.lower, pick(['#aa9179', '#b1977d']));
      const rockColor = pick(sandstone);
      quad(landscape, a.lower, b.lower, b.shelf, a.shelf, i % 4 === 1 ? '#b89878' : rockColor);
      quad(landscape, a.shelf, b.shelf, b.seam, a.seam, i % 5 === 2 ? '#bda084' : '#d7b994');
      quad(landscape, a.seam, b.seam, b.lip, a.lip, rockColor);
      quad(landscape, a.lip, b.lip, b.top, a.top, pick(cap));
      landscape.tri([x, seaLevel + height + 0.095, z], b.top, a.top, pick(cap));
    });
    return seaLevel + height + 0.095;
  }
  // The headland sits to the right of the rider in the three-quarter view.
  const headlandY = islet(7.0, -15.5, 4.85, 2.0, 1.15);
  islet(11.1, -15.1, 1.6, 0.96, 0.61);
  islet(3.1, -14.7, 1.34, 0.71, 0.47);
  function pine(x, y, z, s) {
    // Crooked trunks and asymmetric, flattened foliage echo wind off the water.
    const v = (dx, dy, dz) => [x + dx * s, y + dy * s, z + dz * s];
    rod(landscape, v(0, 0, 0), v(-0.11, 0.64, 0), 0.064 * s, '#6a5841', 0.78);
    rod(landscape, v(-0.11, 0.57, 0), v(0.13, 1.25, 0), 0.051 * s, '#61513e', 0.45);
    rod(landscape, v(-0.08, 0.68, 0), v(-0.42, 0.88, 0.025), 0.043 * s, '#624e38', 0.3);
    landscape.form(stone, v(-0.31, 0.98, 0.01), [0.49 * s, 0.25 * s, 0.34 * s], '#47775a', [0, 0.3, -0.1]);
    landscape.form(softStone, v(0.13, 1.3, 0), [0.62 * s, 0.27 * s, 0.41 * s], '#577f5a', [0, -0.4, -0.13]);
    landscape.form(stone, v(0.41, 1.32, 0.04), [0.4 * s, 0.21 * s, 0.35 * s], '#678958', [0, -0.8, -0.1]);
  }
  [
    [8.4, -15.6, 1.13],
    [9.3, -15.8, 0.84],
    [6.75, -16.1, 0.71],
    [4.1, -15.3, 0.55],
  ].forEach(([x, z, s]) => pine(x, headlandY - 0.08, z, s));
  const lx = 5.66,
    lz = -14.95,
    ly = headlandY;
  const towerProfile = [
    [0, 0.14, 0.42, 0.45, '#c5a27e'],
    [0.14, 0.68, 0.338, 0.4, '#f6e7c9'],
    [0.82, 0.47, 0.302, 0.338, '#c95f44'],
    [1.29, 0.57, 0.263, 0.302, '#fae9c9'],
    [1.86, 0.44, 0.238, 0.263, '#c65a42'],
    [2.3, 0.11, 0.3, 0.238, '#eee1c2'],
    [2.41, 0.065, 0.365, 0.335, '#425856'],
    [2.475, 0.39, 0.208, 0.219, '#6e9594'],
    [2.865, 0.055, 0.261, 0.264, '#324e50'],
    [2.92, 0.19, 0.037, 0.31, '#ad503a'],
  ];
  for (const [base, h, rt, rb, c] of towerProfile) cylinder(landscape, lx, ly + base, lz, rt, rb, h, c, 14);
  for (let i = 0; i < 10; i++) {
    const a = (TAU * i) / 10,
      dx = Math.cos(a),
      dz = Math.sin(a);
    rod(
      landscape,
      [lx + 0.328 * dx, ly + 2.47, lz + 0.328 * dz],
      [lx + 0.328 * dx, ly + 2.62, lz + 0.328 * dz],
      0.012,
      '#44595a',
      1,
      4,
    );
    rod(
      landscape,
      [lx + 0.328 * dx, ly + 2.62, lz + 0.328 * dz],
      [lx + 0.328 * Math.cos(a + TAU / 10), ly + 2.62, lz + 0.328 * Math.sin(a + TAU / 10)],
      0.013,
      '#405658',
      1,
      4,
    );
    if (i % 2 === 0)
      rod(
        landscape,
        [lx + 0.216 * dx, ly + 2.48, lz + 0.216 * dz],
        [lx + 0.21 * dx, ly + 2.87, lz + 0.21 * dz],
        0.015,
        '#385559',
        1,
        4,
      );
  }
  cylinder(landscape, lx, ly + 3.1, lz, 0.012, 0.021, 0.13, '#415755', 7);
  for (const [h, w, d] of [
    [0.32, 0.13, 0.384],
    [1.08, 0.1, 0.317],
    [1.58, 0.087, 0.282],
    [2.06, 0.077, 0.251],
  ]) {
    landscape.form(box, [lx, ly + h, lz + d], [w, 0.15, 0.026], '#476260');
    landscape.form(box, [lx, ly + h + 0.078, lz + d], [w + 0.025, 0.02, 0.04], '#e8d7b6');
  }
  const hx = 6.6,
    hz = -15.05,
    hy = headlandY + 0.01;
  landscape.form(box, [hx, hy + 0.23, hz], [0.84, 0.46, 0.55], '#e8d6b1');
  const gableA = [hx - 0.49, hy + 0.43, hz - 0.34],
    gableB = [hx - 0.49, hy + 0.64, hz],
    gableC = [hx - 0.49, hy + 0.43, hz + 0.34];
  landscape.tri(gableA, gableB, gableC, '#ddccb0');
  quad(
    landscape,
    gableA,
    [hx + 0.49, gableA[1], gableA[2]],
    [hx + 0.49, gableB[1], gableB[2]],
    gableB,
    '#a05c49',
  );
  quad(
    landscape,
    gableB,
    [hx + 0.49, gableB[1], gableB[2]],
    [hx + 0.49, gableC[1], gableC[2]],
    gableC,
    '#bd7053',
  );
  landscape.form(box, [hx, hy + 0.19, hz + 0.279], [0.13, 0.31, 0.012], '#59736c');
  landscape.form(box, [hx + 0.25, hy + 0.28, hz + 0.28], [0.14, 0.12, 0.012], '#698c89');
  // A few outcrops interrupt the straight coast, with chalk highlights on the shore.
  for (let i = 0; i < 32; i++) {
    const x = range(2, 12.7),
      z = range(-16.9, -13.35),
      s = range(0.12, 0.48);
    landscape.form(
      stone,
      [x, seaLevel + 0.07, z],
      [s * 1.5, s * 0.7, s],
      pick(['#a69c89', '#c4af93', '#b9a48a']),
      [0, range(0, 3), range(-0.2, 0.2)],
    );
  }
  // Small piles at the foot of the cliff overlap the exposed bedding planes.
  [
    [3.73, -13.79, 0.34],
    [4.12, -13.78, 0.22],
    [5.36, -13.67, 0.37],
    [5.78, -13.6, 0.24],
    [7.47, -13.28, 0.45],
    [7.94, -13.33, 0.32],
    [9.7, -13.48, 0.36],
    [9.98, -13.42, 0.24],
  ].forEach(([x, z, s], i) => {
    landscape.form(
      stone,
      [x, seaLevel + s * 0.36, z],
      [s * 1.38, s * 0.77, s * 0.86],
      i % 2 ? '#b1a089' : '#cbb695',
      [0.2, i * 0.59, 0.15],
    );
  });
  [
    [3.63, -14.8, 0.31],
    [4.34, -15.04, 0.23],
    [5.03, -14.76, 0.19],
    [7.29, -14.9, 0.22],
    [8.05, -14.86, 0.36],
    [9.2, -14.99, 0.25],
  ].forEach(([x, z, s], i) => {
    landscape.form(
      stone,
      [x, headlandY - 0.015, z],
      [s * 1.4, s * 0.46, s],
      i % 2 ? '#8c9d6c' : '#788d64',
      [0, i * 0.8, 0],
    );
  });
  add(landscape);

  const horizon = painter(ink);
  function hills(x, z, rx, h, c) {
    const n = 17,
      ridge = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const y =
        seaLevel +
        (i === 0 || i === n
          ? 0
          : Math.pow(Math.sin(Math.PI * f), 0.62) *
            h *
            (0.67 + 0.33 * Math.sin(f * 13 + 0.6)) *
            range(0.82, 1.1));
      ridge.push([x + (f - 0.5) * 2 * rx, y, z + 0.55 * Math.sin(i * 1.44)]);
    }
    for (let i = 0; i < n; i++)
      quad(
        horizon,
        [ridge[i][0], seaLevel - 0.09, z],
        ridge[i],
        ridge[i + 1],
        [ridge[i + 1][0], seaLevel - 0.09, z],
        c,
      );
  }
  hills(-16, -49, 12, 1.72, '#91b2aa');
  hills(-24, -43, 7.4, 1.15, '#7fa69f');
  hills(22, -42, 11, 1.48, '#91b5ad');
  hills(29, -35, 8.6, 1.13, '#85aba0');
  hills(-47, -60, 11, 2.18, '#9ab8af');
  hills(51, -61, 17, 2.1, '#96b5af');
  function cloud(x, y, z, size) {
    const parts = [
      [-1.2, -0.12, 0.9, 0.23],
      [-0.61, 0.1, 0.81, 0.44],
      [0.04, 0.24, 0.88, 0.56],
      [0.73, 0.0, 0.83, 0.39],
      [1.35, -0.14, 0.66, 0.2],
    ];
    for (const [dx, dy, w, h] of parts)
      horizon.form(
        softStone,
        [x + dx * size, y + dy * size, z + dx * 0.16],
        [w * size, h * size, 0.41 * size],
        '#fff4dc',
        [0, range(-1, 1), 0],
        '#c2d4ce',
      );
  }
  cloud(-15, 6.35, -29, 1.46);
  cloud(6.8, 7.05, -34, 1.04);
  cloud(-32, 5.7, -37, 1.1);
  cloud(21, 6.0, -40, 1.73);
  cloud(32, 8.3, -36, 0.88);
  function gull(x, y, z, s) {
    const v = (dx, dy, dz = 0) => [x + dx * s, y + dy * s, z + dz * s];
    horizon.tri(v(-0.87, -0.08), v(-0.46, 0.21), v(-0.28, 0.18), '#607f80');
    horizon.tri(v(-0.46, 0.21), v(0, -0.036), v(-0.28, 0.18), '#607f80');
    horizon.tri(v(0, -0.036), v(0.39, 0.18), v(0.24, 0.1), '#607f80');
    horizon.tri(v(0.24, 0.1), v(0.39, 0.18), v(0.74, 0.15), '#607f80');
  }
  gull(-3.6, 4.4, -21, 0.49);
  gull(-4.35, 4.74, -22, 0.34);
  gull(7.6, 4.9, -24, 0.36);
  add(horizon);
  const boats = [];
  function sailboat(x, z, s, ochre) {
    const b = painter(lit);
    b.form(stone, [0, 0.08, 0], [0.65, 0.14, 0.22], '#7e6350', [0, 0.05, 0]);
    rod(b, [0.025, 0.1, 0], [0.025, 1.33, 0], 0.023, '#7f7058', 0.6);
    b.tri([-0.52, 0.24, 0], [0, 1.28, 0], [0, 0.28, 0], '#eee5c7');
    b.tri([0.08, 0.3, 0], [0.08, 1.15, 0], [0.4, 0.28, 0], ochre);
    const mesh = b.mesh();
    mesh.position.set(x, seaLevel + 0.01, z);
    mesh.scale.setScalar(s);
    group.add(mesh);
    boats.push(mesh);
  }
  sailboat(-11.1, -14.1, 0.98, '#cf865c');
  sailboat(-17.5, -29.4, 0.69, '#d7b895');
  sailboat(17.5, -23, 0.66, '#bb8069');

  // The road furniture wraps in equal-length segments. The invisible seams fall between plants.
  const detail = painter(lit);
  const period = 24;
  function postShadow(x, z) {
    const y = -0.051,
      cx = x + 0.1,
      cz = z - 0.105;
    for (let i = 0; i < 12; i++) {
      const edge = (a) => [
        cx + 0.22 * Math.cos(a) + 0.066 * Math.sin(a),
        y,
        cz - 0.22 * Math.cos(a) + 0.066 * Math.sin(a),
      ];
      detail.tri(
        [cx, y, cz],
        edge((i * TAU) / 12),
        edge(((i + 1) * TAU) / 12),
        '#9c906e',
        '#d6c493',
        '#d6c493',
      );
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = -period / 2 + i * 4 + 0.6,
      z = -2.64;
    postShadow(x, z);
    cylinder(detail, x, -0.052, z, 0.079, 0.116, 0.32, '#d4caab', 8);
    cylinder(detail, x, 0.268, z, 0.075, 0.079, 0.076, '#b96744', 8);
    cylinder(detail, x, 0.344, z, 0.051, 0.075, 0.064, '#e9daaf', 8);
  }
  for (let i = 0; i < 225; i++) {
    const x = range(-12, 12),
      z = range(-3.27, 3.25),
      len = range(0.012, 0.067),
      wid = range(0.008, 0.025);
    const c = Math.abs(z) < 2.16 ? pick(['#b9ae90', '#d0c4a0', '#d4c8a6']) : pick(['#c4ac7d', '#e0c99a']);
    if (z < -2.18 || z > 2.4) strip(detail, x, x + len, z, z + wid, -0.052, c);
    else strip(detail, x, x + len, z, z + wid, 0.001, c);
  }
  // Weathered dashes and occasional brass-coloured flecks on the landward half.
  for (let i = 0; i < 4; i++) strip(detail, -11 + i * 6, -9.2 + i * 6, 1.34, 1.385, 0.003, '#dcd0ac');
  const blades = ['#839560', '#a4aa6c', '#909b5f', '#afb07b'];
  for (let i = 0; i < 80; i++) {
    const x = range(-12, 12),
      z = i % 3 === 0 ? range(2.65, 5.5) : range(-3.23, -2.8);
    const scale = range(0.4, 1.1);
    for (let j = 0; j < range(3, 7); j++) {
      const d = range(-0.13, 0.13),
        oz = z + range(-0.066, 0.066),
        s = scale * range(0.058, 0.22),
        xx = x + d * scale,
        w = 0.018 * scale;
      detail.tri(
        [xx - w, -0.048, oz],
        [xx + w, -0.048, oz],
        [xx + d * 0.66, s - 0.05, oz - 0.023],
        pick(blades),
      );
    }
    if (i % 4 === 0)
      detail.form(
        stone,
        [x - 0.13, -0.035, z + 0.04],
        [scale * 0.136, scale * 0.061, scale * 0.108],
        pick(['#bdaa87', '#d4c39e']),
        [0, range(-2, 2), 0],
      );
  }
  // A few cushion plants and low rocks soften the seaward lip of the promenade.
  [
    [-10.1, -3.22, 0.26],
    [-6.23, -3.25, 0.2],
    [-1.94, -3.14, 0.25],
    [2.39, -3.18, 0.22],
    [8.3, -3.26, 0.29],
  ].forEach(([x, z, s], i) => {
    detail.form(stone, [x, -0.031, z], [s * 1.25, s * 0.35, s * 0.76], i % 2 ? '#9ca56b' : '#9da774', [
      0,
      i * 0.51,
      0,
    ]);
    detail.form(stone, [x + s * 0.85, -0.027, z + 0.014], [s * 0.66, s * 0.3, s * 0.56], '#acae76', [
      0,
      -i * 0.42,
      0,
    ]);
    detail.form(stone, [x - s * 0.92, -0.043, z + 0.054], [s * 0.68, s * 0.32, s * 0.45], '#c6b493', [
      0,
      i * 0.66,
      0,
    ]);
  });
  // Beyond the road, dunes and scrub make the reverse angle part of the same landscape.
  for (let i = 0; i < 12; i++) {
    const x = range(-12, 12),
      z = range(8.5, 26),
      s = range(0.85, 2.25);
    detail.form(
      stone,
      [x, -s * 0.22, z],
      [s * 1.65, s * 0.42, s],
      pick(['#acb387', '#b5b88b', '#b9ba91']),
      [0, range(0, 3), 0],
    );
  }
  const tile = detail.mesh(),
    tiles = [];
  for (let i = -3; i <= 3; i++) {
    const mesh = new THREE.Mesh(tile.geometry, lit);
    mesh.receiveShadow = true;
    mesh.position.x = i * period;
    group.add(mesh);
    tiles.push(mesh);
  }
  function update(travel = 0, t = 0) {
    const shift = THREE.MathUtils.euclideanModulo(travel, period);
    for (let i = 0; i < tiles.length; i++) tiles[i].position.x = (i - 3) * period - shift;
    ripples.position.x = Math.sin(t * 0.17) * 0.071;
    for (let i = 0; i < boats.length; i++) {
      boats[i].rotation.z = Math.sin(t * 0.65 + i) * 0.034;
      boats[i].position.y = seaLevel + 0.015 + 0.018 * Math.sin(t * 0.74 + i);
    }
  }
  function setMood(name) {
    const dusk = name === 'sunset';
    ink.color.set(dusk ? '#ffd6b6' : '#ffffff');
    water.color.set(dusk ? '#f5cbac' : '#ffffff');
  }
  update(0, 0);
  return { group, update, setMood };
}
