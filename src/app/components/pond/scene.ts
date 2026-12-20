import * as T from 'three';
import {
  BANK_X,
  BANK_Z,
  FISH_COUNT,
  RIPPLE_LIFE,
  RIPPLE_LIMIT,
  RIPPLE_SPEED,
  type Koi,
  type Pond,
} from './simulation';
import { addWildlife } from './wildlife';

const floorY = -2.2;
const tau = Math.PI * 2;
const vshader = `
  varying vec3 p;
  void main() {
    p = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;
const noise = `
  float hash(vec2 p){return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){
    vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  float fbm(vec2 p){return noise(p)*.56+noise(p*2.03+9.)*.27+noise(p*4.07+16.)*.12+noise(p*8.01)*.05;}
  float caustic(vec2 q,float t){
    vec2 a=q*.73 + vec2(sin(q.y*.95+t*.56),cos(q.x*.72-t*.37))*.43;
    float l=sin(a.x*4.5+sin(a.y*2.8+t*.38)*1.65+t*.43)
      +sin(a.y*4.15-sin(a.x*2.36-t*.44)*1.5-t*.35)
      +sin((a.x+a.y)*3.15+t*.38)*.39;
    return pow(max(0.,1.-abs(l)*2.8),3.);
  }
  float daylight(vec2 q,float t){
    vec2 window=(q-vec2(2.9,-1.68))/vec2(7.25,4.8);
    float leaves=fbm(q*.48+vec2(sin(t*.22),cos(t*.25))*.15);
    return exp(-dot(window,window))*(.25+.75*smoothstep(.31,.69,leaves));
  }`;

function textureMaterial(
  material: T.MeshStandardMaterial | T.MeshPhysicalMaterial,
  key: string,
  surface: string,
  clock: { value: number }
) {
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.pondTime = clock;
    shader.vertexShader = `varying vec3 localP, pondP;\nuniform float pondTime;\n`
      + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        localP = position;
        ${key === 'pond-grass' ? `
          float sway = max(0.0, position.y + 2.2);
          transformed.x += sway * sway * sin(position.z * 0.72 + pondTime * 1.04) * 0.15;
          transformed.z += sway * sway * cos(position.x * 0.92 + pondTime * 0.79) * 0.11;` : ''}
        vec4 pt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          pt = instanceMatrix * pt;
        #endif
        pondP = (modelMatrix * pt).xyz;`
      );
    shader.fragmentShader = `varying vec3 localP, pondP;\nuniform float pondTime;\n${noise}\n`
      + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${surface}`
      );
  };
}

function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function lerpAngle(from: number, to: number, alpha: number) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * alpha;
}

function makeRockGeometry() {
  const geo = new T.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position;
  if (!p) return geo;
  const colors: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n =
      Math.sin(x * 5.1 + y * 4.2 - z * 2.9) * 0.13 +
      Math.sin(z * 7.7 + x * 3.2) * 0.08;
    p.setXYZ(i, x * (1 + n), y * (1 + n), z * (1 + n));
    const c = 0.86 + n * 0.57 + Math.sin(x * 15 + y * 13 + z * 20) * 0.059;
    colors.push(c, c, c);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeShadowTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot((x + 0.5 - size / 2) / (size / 2), (y + 0.5 - size / 2) / (size / 2));
      data[(x + y * size) * 4 + 3] = Math.round(Math.max(0, 1 - d * d) ** 3 * 255);
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function addBed(scene: T.Scene, clock: { value: number }) {
  const bed = new T.Mesh(
    new T.PlaneGeometry(110, 110),
    new T.ShaderMaterial({
      uniforms: { clock },
      vertexShader: vshader,
      fragmentShader: `
      varying vec3 p; uniform float clock;
      ${noise}
      void main() {
        vec2 q=p.xz;
        float large=fbm(q*.32), grit=fbm(q*9.);
        float edge=smoothstep(.48,1.22,length(q/vec2(10.0,6.25)));
        float lit=daylight(q,clock);
        vec3 c=mix(vec3(.010,.047,.042),vec3(.033,.147,.118),large*.51+lit*.62);
        c+=vec3(.034,.059,.039)*(grit-.41+noise(q*27.)*.22);
        float sand=fbm(q*1.2+vec2(5.,2.));
        c=mix(c,c*vec3(1.36,1.08,.74),smoothstep(.38,.68,sand)*.56);
        c=mix(c,c*.35,edge*.92);
        float ca=caustic(q,clock)*.46+caustic(q*1.51+9.,-clock*.69)*.2;
        c+=vec3(.058,.098,.068)*ca*lit*(.6+.5*large);
        gl_FragColor=vec4(max(c,0.),1.);
        #include <colorspace_fragment>
      }`,
    })
  );
  bed.position.y = floorY;
  bed.rotation.x = -Math.PI / 2;
  scene.add(bed);
}

function addScenery(scene: T.Scene, shadowTex: T.Texture, clock: { value: number }) {
  const random = rng(2717);
  const rockGeo = makeRockGeometry();
  const rockMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  textureMaterial(
    rockMat,
    'pond-stone',
    `float pits = fbm(pondP.xz * 30.0 + pondP.y * 11.0);
    float layers = sin(localP.y * 22.0 + fbm(localP.xz * 3.0) * 5.0);
    float moss = smoothstep(0.39, 0.69, fbm(pondP.xz * 3.5 + pondP.y * 0.9))
      * smoothstep(-0.2, 0.56, localP.y);
    diffuseColor.rgb *= 0.66 + pits * 0.32 + layers * 0.072;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 1.28, 0.49), moss * 0.78);
    diffuseColor.rgb += vec3(0.052, 0.066, 0.035)
      * caustic(pondP.xz * 0.88, pondTime) * daylight(pondP.xz, pondTime);`,
    clock
  );
  const colors = ['#435b4c', '#586150', '#323d38', '#58655c', '#797765', '#394b46', '#6b745c'].map(
    (c) => new T.Color(c)
  );
  const fallbackColor = colors[0]!;
  const rocks = new T.InstancedMesh(rockGeo, rockMat, 580);
  const shadows = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.43,
      depthWrite: false,
    }),
    580
  );
  const pose = new T.Object3D();
  let count = 0;
  const rock = (x: number, z: number, size: number, bank = false) => {
    if (count >= rocks.instanceMatrix.count) return;
    const width = size * (0.62 + random() * 0.44);
    const height = size * (bank ? 0.37 + random() * 0.38 : 0.31 + random() * 0.34);
    const angle = random() * tau;
    pose.rotation.set(random() * 0.28, angle, random() * 0.23);
    pose.scale.set(size, height, width);
    pose.position.set(x, floorY + height * 0.6, z);
    pose.updateMatrix();
    rocks.setMatrixAt(count, pose.matrix);
    rocks.setColorAt(count, colors[Math.floor(random() * colors.length)] ?? fallbackColor);
    pose.rotation.set(-Math.PI / 2, 0, angle);
    pose.position.set(x + 0.045, floorY + 0.015, z + 0.09);
    pose.scale.set(size * 3.0, width * 3.1, 1);
    pose.updateMatrix();
    shadows.setMatrixAt(count++, pose.matrix);
  };
  for (let i = 0; i < 325; i++) {
    const a = random() * tau;
    const r = 0.43 + random() * 0.78;
    rock(Math.cos(a) * 12 * r, Math.sin(a) * 7.8 * r, 0.045 + random() ** 2 * 0.15);
  }
  const banks = [
    [-7.35, 3.9, 1.5],
    [7.72, -3.92, 1.85],
    [9.7, 2.27, 1.27],
    [-9.4, -1.25, 1.2],
    [2.1, 5.85, 1.1],
    [-2.7, -6.12, 1.35],
  ];
  for (const [x = 0, z = 0, span = 1] of banks) {
    for (let i = 0; i < 39; i++) {
      const a = random() * tau;
      const d = random() ** 0.78 * span;
      rock(
        x + Math.cos(a) * d * 1.55,
        z + Math.sin(a) * d,
        0.09 + random() ** 2.5 * (i < 7 ? 1.22 : 0.59),
        true
      );
    }
  }
  rocks.count = shadows.count = count;
  scene.add(rocks, shadows);

  const blades = new T.BufferGeometry();
  const bladeP: number[] = [];
  const bladeC: number[] = [];
  const bladeColor = new T.Color();
  const plantSites = [
    [-7.5, 3.48],
    [-6.63, 4.18],
    [-8.62, 2.25],
    [7.36, -3.48],
    [6.72, -4.55],
    [8.71, -2.7],
    [8.8, 2.52],
    [-8.6, -1.05],
    [3.05, 5.5],
    [-3.9, -5.54],
  ];
  for (const [x = 0, z = 0] of plantSites) {
    for (let i = 0; i < 26; i++) {
      const a = random() * tau;
      const ex = Math.cos(a);
      const ez = Math.sin(a);
      const bx = x + (random() - 0.5) * 1.08;
      const bz = z + (random() - 0.5) * 0.9;
      const len = 0.24 + random() ** 1.35 * 1.08;
      const w = 0.025 + random() * 0.063;
      const lean = 0.21 + random() * 0.65;
      for (let j = 0; j < 5; j++) {
        for (const [k = 0, side = 1] of [
          [j, -1],
          [j + 1, -1],
          [j, 1],
          [j, 1],
          [j + 1, -1],
          [j + 1, 1],
        ]) {
          const t = k / 5;
          const spread = w * Math.sin(Math.PI * (0.16 + 0.84 * t)) * side;
          bladeP.push(
            bx + ex * lean * t * t - ez * spread,
            floorY + len * t,
            bz + ez * lean * t * t + ex * spread
          );
          bladeColor.setHSL(0.25 + (0.09 * (i % 5)) / 5, 0.29 + t * 0.15, 0.05 + t * 0.18);
          bladeC.push(bladeColor.r, bladeColor.g, bladeColor.b);
        }
      }
    }
  }
  blades.setAttribute('position', new T.Float32BufferAttribute(bladeP, 3));
  blades.setAttribute('color', new T.Float32BufferAttribute(bladeC, 3));
  blades.computeVertexNormals();
  const grass = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.86,
  });
  textureMaterial(
    grass,
    'pond-grass',
    `diffuseColor.rgb *= 0.83 + fbm(pondP.xz * 31.0) * 0.30;
    diffuseColor.rgb += vec3(0.028, 0.046, 0.013)
      * caustic(pondP.xz * 0.91, pondTime) * daylight(pondP.xz, pondTime);`,
    clock
  );
  scene.add(new T.Mesh(blades, grass));
}

function makePad(radius: number, seed: number) {
  const random = rng(seed);
  const g = new T.BufferGeometry();
  const p: number[] = [];
  const cols: number[] = [];
  const hue = 0.232 + random() * 0.075;
  const n = 58;
  const rings = 10;
  const colors = new T.Color();
  const vertex = (ri: number, j: number) => {
    const s = ri / rings;
    const a = 0.22 + ((tau - 0.44) * j) / n;
    const r =
      radius * s * (1 + Math.sin(a * 3 + seed) * 0.044 + Math.sin(a * 8 + seed) * 0.022);
    p.push(
      Math.cos(a) * r,
      0.012 + s * s * (0.03 + Math.sin(a * 5 + seed) * 0.018),
      Math.sin(a) * r * 0.93
    );
    const veins = Math.pow(Math.max(0, Math.cos(a * 12 + s * 0.24)), 12) * 0.038;
    colors.setHSL(
      hue + s * 0.043,
      0.35 + s * 0.08,
      0.23 + 0.085 * (1 - s) + veins + Math.sin(a * 4 + seed) * 0.029
    );
    cols.push(colors.r, colors.g, colors.b);
  };
  for (let r = 0; r < rings; r++) {
    for (let j = 0; j < n; j++) {
      vertex(r, j);
      vertex(r + 1, j + 1);
      vertex(r + 1, j);
      vertex(r, j);
      vertex(r, j + 1);
      vertex(r + 1, j + 1);
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

function addSurfacePlants(scene: T.Scene, shadowTex: T.Texture, clock: { value: number }) {
  const pads: { mesh: T.Mesh; angle: number; phase: number; y: number }[] = [];
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.53,
    side: T.DoubleSide,
  });
  textureMaterial(
    mat,
    'pond-pad',
    `vec2 q = localP.xz + 0.0004;
    float r = length(q), a = atan(q.y, q.x);
    float veins = pow(max(0.0, cos(a * 12.0 + r * 0.79)), 40.0);
    float fibers = pow(max(0.0, cos(a * 65.0 + r * 25.0)), 15.0) * 0.035;
    float mottling = fbm(q * 9.0 + pondP.xz * 2.0);
    float speckles = smoothstep(0.65, 0.81, noise(q * 47.0 + pondP.z * 5.0));
    diffuseColor.rgb *= 0.66 + mottling * 0.48 + veins * 0.23 + fibers - speckles * 0.22;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.20, 1.08, 0.66), veins * 0.59);`,
    clock
  );
  const padShadow = new T.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  const shadowGeo = new T.PlaneGeometry(1, 1);
  const padCoords: [number, number, number, number][] = [
    [-7.15, 3.15, 0.77, 0.32],
    [-6.33, 3.84, 0.64, 1.42],
    [-7.13, 4.32, 0.52, 3.1],
    [-8.03, 3.86, 0.57, 4.1],
    [7.59, -3.46, 0.8, 2.1],
    [6.48, -3.86, 0.54, 1.8],
    [8.13, -4.22, 0.5, 0.6],
    [7.51, -4.77, 0.62, 1.9],
    [8.32, 2.76, 0.38, 3.5],
    [7.83, 3.15, 0.28, 2.5],
    [-8.27, -2.03, 0.44, 0.75],
  ];
  for (const [i, [x, z, r, a]] of padCoords.entries()) {
    const mesh = new T.Mesh(makePad(r, 509 + i * 37), mat);
    const y = 0.061 + (i % 3) * 0.015;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    pads.push({ mesh, angle: a, phase: i * 1.72, y });
    const sh = new T.Mesh(shadowGeo, padShadow);
    sh.scale.set(r * 3.4, r * 3.15, 1);
    sh.position.set(x + 0.084, -0.14, z + 0.13);
    sh.rotation.x = -Math.PI / 2;
    scene.add(sh);
  }
  const bloom = new T.Group();
  bloom.position.set(7.51, 0.095, -4.78);
  const petalGeo = new T.SphereGeometry(1, 12, 8);
  const petalMats = ['#e0aa9a', '#ecc5b3', '#f4d9bc'].map(
    (color) => new T.MeshStandardMaterial({ color, roughness: 0.72 })
  );
  const fallbackPetalMat = petalMats[0]!;
  for (let ring = 0; ring < 3; ring++) {
    const ringMat = petalMats[ring] ?? fallbackPetalMat;
    for (let j = 0; j < 8 - ring; j++) {
      const a = (j * tau) / (8 - ring) + ring * 0.37;
      const pivot = new T.Group();
      pivot.rotation.y = a;
      const petal = new T.Mesh(petalGeo, ringMat);
      petal.scale.set(0.208 - ring * 0.036, 0.021, 0.071 - ring * 0.009);
      petal.position.set(0.212 - ring * 0.06, 0.046 + ring * 0.038, 0);
      petal.rotation.z = 0.24 + ring * 0.19;
      pivot.add(petal);
      bloom.add(pivot);
    }
  }
  const heart = new T.Mesh(petalGeo, new T.MeshStandardMaterial({ color: '#ecc475', roughness: 0.81 }));
  heart.position.y = 0.125;
  heart.scale.set(0.079, 0.041, 0.079);
  bloom.add(heart);
  scene.add(bloom);
  return (time: number) => {
    for (const { mesh, angle, phase, y } of pads) {
      mesh.position.y = y + Math.sin(time * 1.08 + phase) * 0.012;
      mesh.rotation.set(
        Math.sin(time * 0.73 + phase) * 0.021,
        angle + Math.sin(time * 0.4 + phase) * 0.034,
        Math.sin(time * 0.8 + phase) * 0.021
      );
    }
    bloom.position.y = 0.094 + Math.sin(time * 0.87) * 0.014;
  };
}

const palette: [string, string, string][] = [
  ['#efdaca', '#d65420', '#211f1a'],
  ['#edc574', '#d68b32', '#c77a24'],
  ['#f3e9d3', '#dc6435', '#302920'],
  ['#e9d9c3', '#da572b', '#38302b'],
  ['#e8d6aa', '#c98d2d', '#764d26'],
  ['#ede2d5', '#ce5935', '#272e31'],
  ['#f1e7d3', '#9b8f77', '#4a4c40'],
  ['#f2eadc', '#b94f39', '#422b29'],
  ['#dfe8df', '#638a87', '#293d43'],
];

function fishBody(index: number) {
  const geometry = new T.BufferGeometry();
  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const colorsHex = palette[index] ?? palette[0]!;
  const [ivory, gold, ink] = colorsHex.map((hex) => new T.Color(hex)) as [T.Color, T.Color, T.Color];
  const pick = rng(1469 + index * 3127);
  const markingCount = index === 6 ? 3 : index >= 7 ? 4 : 6;
  const markingSpacing = index === 6 ? 0.27 : index >= 7 ? 0.235 : 0.144;
  const markings = Array.from({ length: markingCount }, (_, i) => ({
    x: 0.09 + i * markingSpacing + pick() * 0.087,
    a: (pick() - 0.5) * 2.65,
    width: 0.067 + pick() * 0.113,
    height: 0.56 + pick() * 1.02,
    color: (i % 3 === 1 && index % 3 === 0) || (index === 5 && i % 2 === 0) ? ink : gold,
  }));
  const length = 64;
  const around = 27;
  const c = new T.Color();
  for (let i = 0; i <= length; i++) {
    const t = i / length;
    const x = -1.11 + t * 1.88;
    const profile = Math.max(0.018, Math.sin(Math.PI * t) ** 0.74 * (0.48 + 0.78 * t) + 0.1 * (1 - t));
    for (let j = 0; j < around; j++) {
      const a = (j / around) * tau;
      const angle = j < around / 2 ? a : a - tau;
      vertices.push(x, 0.235 * profile * Math.cos(a), 0.336 * profile * Math.sin(a));
      c.copy(ivory);
      for (const mark of markings) {
        const eu = (t - mark.x) / mark.width;
        const ev = (angle - mark.a) / mark.height;
        const d = eu * eu + ev * ev + Math.sin(t * 109 + angle * 3 + index) * 0.105 + Math.sin(t * 48 - angle * 7) * 0.14;
        c.lerp(mark.color, T.MathUtils.smoothstep(1 - d, -0.12, 0.15) * (index === 6 ? 0.59 : 0.97));
      }
      const scales =
        Math.cos(t * 267 + Math.cos(angle * 16) * 0.81) * 0.021 +
        Math.cos(angle * 32 + t * 108) * 0.016;
      c.multiplyScalar(0.9 + Math.max(0, Math.cos(a)) * 0.17 + scales);
      colors.push(c.r, c.g, c.b);
      if (i < length) {
        const id = i * around + j;
        const next = i * around + ((j + 1) % around);
        indices.push(id, next, id + around, next, next + around, id + around);
      }
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

type Point = [number, number, number];
function finGeometry(root: Point, outline: Point[], color: T.Color) {
  const curve = new T.CatmullRomCurve3(outline.map((pt) => new T.Vector3(...pt)));
  const p: number[] = [];
  const col: number[] = [];
  const c = new T.Color();
  const tip = new T.Color('#a5b7a4');
  for (let i = 0; i < 32; i++) {
    for (const [u = 0, v = 0] of [
      [i / 32, 0],
      [i / 32, 1],
      [(i + 1) / 32, 1],
    ]) {
      const d = curve.getPoint(u);
      p.push(
        T.MathUtils.lerp(root[0], d.x, v),
        T.MathUtils.lerp(root[1], d.y, v),
        T.MathUtils.lerp(root[2], d.z, v)
      );
      c.copy(color).lerp(tip, v * (0.54 + (i % 3 === 0 ? 0.16 : 0)));
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function makeKoi(
  index: number,
  scene: T.Scene,
  shadowGeo: T.PlaneGeometry,
  shadowMat: T.Material,
  eyeGeo: T.SphereGeometry,
  eyeMat: T.Material,
  bodyMat: T.Material,
  finMat: T.Material
) {
  const fish = new T.Group();
  const anatomy = new T.Group();
  const body = new T.Mesh(fishBody(index), bodyMat);
  anatomy.add(body);
  fish.add(anatomy);
  scene.add(fish);
  const colorsHex = palette[index] ?? palette[0]!;
  const base = new T.Color(colorsHex[0]);
  const tail = new T.Group();
  tail.position.x = -1.07;
  tail.add(
    new T.Mesh(
      finGeometry(
        [0.1, 0, 0],
        [
          [0.04, 0, -0.058],
          [-0.31, 0.043, -0.235],
          [-0.66, 0.04, -0.31],
          [-0.52, 0, -0.127],
          [-0.385, -0.015, 0],
          [-0.55, 0.027, 0.135],
          [-0.68, 0.06, 0.31],
          [-0.3, 0.04, 0.236],
          [0.04, 0, 0.058],
        ],
        base
      ),
      finMat
    )
  );
  anatomy.add(tail);
  const fins = [-1, 1].map((side) => {
    const fin = new T.Group();
    fin.position.set(0.25, -0.03, side * 0.182);
    fin.add(
      new T.Mesh(
        finGeometry(
          [0.09, 0, -side * 0.02],
          [
            [0.08, 0, 0],
            [0.004, -0.015, side * 0.13],
            [-0.21, -0.058, side * 0.405],
            [-0.4, -0.067, side * 0.33],
            [-0.44, -0.047, side * 0.16],
            [-0.24, 0, -side * 0.02],
          ],
          base
        ),
        finMat
      )
    );
    anatomy.add(fin);
    const eye = new T.Mesh(eyeGeo, eyeMat);
    eye.position.set(0.58, 0.086, side * 0.143);
    eye.scale.set(0.046, 0.035, 0.029);
    anatomy.add(eye);
    const gill = new T.Mesh(
      finGeometry(
        [0.431, 0.113, side * 0.177],
        [
          [0.437, 0.148, side * 0.153],
          [0.378, 0.109, side * 0.205],
          [0.365, 0.058, side * 0.234],
          [0.336, 0.025, side * 0.238],
        ],
        new T.Color(colorsHex[0]).multiplyScalar(0.61)
      ),
      finMat
    );
    anatomy.add(gill);
    return fin;
  });
  const dorsal = new T.Mesh(
    finGeometry(
      [-0.48, 0.128, 0],
      [
        [0.15, 0.205, 0],
        [0.03, 0.307, 0],
        [-0.23, 0.286, 0.008],
        [-0.57, 0.185, 0.014],
        [-0.82, 0.079, 0],
      ],
      base
    ),
    finMat
  );
  anatomy.add(dorsal);
  const shadow = new T.Mesh(shadowGeo, shadowMat);
  scene.add(shadow);
  const p = body.geometry.attributes.position;
  const original = p ? new Float32Array(p.array) : new Float32Array(0);
  const bend = (x: number, f: Koi) => {
    const t = Math.max(0, (0.58 - x) / 1.71);
    return Math.sin(f.phase - t * 4.9) * t * t * (0.057 + f.effort * 0.102) + f.bank * t * t * 0.45;
  };
  return (f: Koi) => {
    fish.position.set(f.x, f.depth, f.z);
    fish.rotation.y = -f.heading;
    fish.scale.setScalar(f.size * 0.76);
    anatomy.rotation.x = f.bank;
    anatomy.rotation.z = f.pitch;
    if (p) {
      for (let i = 0; i < p.count; i++) {
        const x = original[i * 3] ?? 0;
        const z = original[i * 3 + 2] ?? 0;
        p.setZ(i, z + bend(x, f));
      }
      p.needsUpdate = true;
      body.geometry.computeVertexNormals();
    }
    tail.position.z = bend(-1.07, f);
    tail.rotation.y =
      (bend(-1.12, f) - bend(-1.02, f)) * 8.4 +
      Math.sin(f.phase - 5.65) * (0.055 + f.effort * 0.08);
    const scull = f.phase * 0.59;
    const leftFin = fins[0];
    const rightFin = fins[1];
    if (leftFin) {
      leftFin.rotation.y = Math.sin(scull) * 0.13 - f.bank * 0.64;
      leftFin.rotation.x = Math.cos(scull) * 0.12 + f.bank * 0.3;
      leftFin.position.z = -0.182 + bend(0.25, f);
    }
    if (rightFin) {
      rightFin.rotation.y = Math.sin(scull + 0.49) * -0.13 - f.bank * 0.64;
      rightFin.rotation.x = Math.cos(scull + 0.49) * -0.12 + f.bank * 0.3;
      rightFin.position.z = 0.182 + bend(0.25, f);
    }
    dorsal.position.z = bend(-0.28, f) * 0.65;
    shadow.position.set(f.x + 0.27, floorY + 0.039, f.z + 0.24);
    shadow.rotation.set(-Math.PI / 2, 0, -f.heading);
    shadow.scale.set(
      (2.33 + (f.depth - floorY) * 0.16) * f.size,
      (0.64 + (f.depth - floorY) * 0.085) * f.size,
      1
    );
  };
}

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 100);
  camera.position.set(0, 21, 5.1);
  camera.lookAt(0, 0, 0);
  scene.add(new T.HemisphereLight('#e7f8e0', '#254638', 2.05));
  const sun = new T.DirectionalLight('#fff3d8', 2.15);
  sun.position.set(-5, 8, -2);
  scene.add(sun);
  const fill = new T.DirectionalLight('#96cabc', 0.56);
  fill.position.set(6, 4, 3);
  scene.add(fill);
  const clock = { value: 0 };
  const shadowTex = makeShadowTexture();
  addBed(scene, clock);
  addScenery(scene, shadowTex, clock);
  const firstSurfaceObject = scene.children.length;
  const updatePads = addSurfacePlants(scene, shadowTex, clock);
  for (const object of scene.children.slice(firstSurfaceObject)) {
    if (object instanceof T.Mesh && object.material instanceof T.MeshBasicMaterial) continue;
    object.traverse((child) => child.layers.set(1));
  }
  sun.layers.enable(1);
  fill.layers.enable(1);
  scene.children.find((object) => object instanceof T.HemisphereLight)?.layers.enable(1);

  const shadowGeo = new T.PlaneGeometry(1, 1);
  const shadowMat = new T.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
  });
  const eyeGeo = new T.SphereGeometry(1, 12, 8);
  const eyeMat = new T.MeshStandardMaterial({ color: '#161916', roughness: 0.29 });
  const bodyMat = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.45,
    clearcoat: 0.3,
    clearcoatRoughness: 0.34,
  });
  textureMaterial(
    bodyMat,
    'pond-koi',
    `float around = atan(localP.z, localP.y + 0.0001) * 6.2;
    float row = floor(around), scaleX = fract(localP.x * 23.0 + mod(row, 2.0) * 0.5) - 0.5;
    float scaleEdge = smoothstep(0.036, 0.095, abs(abs(scaleX) - (0.24 + fract(around) * 0.15)));
    float fine = fbm(localP.xy * 66.0 + localP.z * 28.0);
    float flank = smoothstep(0.035, 0.20, length(localP.yz))
      * (1.0 - smoothstep(0.39, 0.72, localP.x));
    diffuseColor.rgb *= 1.0 + flank * (0.105 * (scaleEdge - 0.57) + 0.08 * (fine - 0.51));
    float focused = caustic(pondP.xz * 1.16, pondTime) * daylight(pondP.xz, pondTime);
    diffuseColor.rgb += vec3(0.095, 0.113, 0.069) * focused * smoothstep(-0.045, 0.17, localP.y);`,
    clock
  );
  const finMat = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.69,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const fish = Array.from({ length: FISH_COUNT }, (_, index) =>
    makeKoi(index, scene, shadowGeo, shadowMat, eyeGeo, eyeMat, bodyMat, finMat)
  );
  const updateWildlife = addWildlife(scene, floorY, shadowTex);
  const ripples = Array.from({ length: RIPPLE_LIMIT }, () => new T.Vector3(0, 0, -1));
  const wakes = Array.from({ length: fish.length }, () => new T.Vector4());
  const viewDirection = new T.Vector3();
  const resolution = new T.Vector2();
  const underwater = new T.WebGLRenderTarget(1, 1, { depthBuffer: true });
  underwater.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const water = new T.Mesh(
    new T.PlaneGeometry(100, 100),
    new T.ShaderMaterial({
      uniforms: {
        clock,
        ripples: { value: ripples },
        wakes: { value: wakes },
        viewDirection: { value: viewDirection },
        resolution: { value: resolution },
        below: { value: underwater.texture },
        belowDepth: { value: underwater.depthTexture },
        depthRange: { value: camera.far - camera.near },
      },
      vertexShader: vshader,
      fragmentShader: `
      varying vec3 p; uniform float clock; uniform vec3 ripples[${RIPPLE_LIMIT}];
      uniform vec4 wakes[${fish.length}];
      uniform vec2 resolution;
      uniform vec3 viewDirection;
      uniform sampler2D below, belowDepth;
      uniform float depthRange;
      ${noise}
      void main(){
        vec2 q=p.xz;
        float t=clock;
        vec2 slopes=vec2(.92,.39)*sin(dot(q,vec2(2.9,1.23))-t*1.48)*.023
          +vec2(-.42,.91)*sin(dot(q,vec2(-2.54,5.44))+t*1.86)*.014
          +vec2(.74,.67)*sin(dot(q,vec2(7.24,6.61))-t*2.71+sin(q.y*1.5)*.55)*.009;
        float crest=0.;
        for(int i=0;i<${RIPPLE_LIMIT};i++){
          vec3 r=ripples[i];
          if(r.z>=0.){
            vec2 delta=q-r.xy;
            float d=length(delta), w=d-r.z*${RIPPLE_SPEED.toFixed(2)};
            float spread=.24+r.z*.23;
            float waveDistance=(w+.13)/spread;
            float pulse=exp(-waveDistance*waveDistance)
              *smoothstep(0.,.14,r.z)*pow(max(0.,1.-r.z/${RIPPLE_LIFE.toFixed(2)}),1.36)
              *smoothstep(.03,.23,d)/(1.+d*.31);
            float train=sin(w*(23.-r.z*3.)+sin(atan(delta.y,delta.x)*5.+t)*.13);
            slopes+=delta/max(.04,d)*train*pulse*.18;
            crest+=max(0.,train)*pulse*.31;
          }
        }
        for(int i=0;i<${fish.length};i++){
          vec4 k=wakes[i];
          vec2 ahead=vec2(cos(k.z),sin(k.z)), across=vec2(-ahead.y,ahead.x), delta=q-k.xy;
          float back=-dot(delta,ahead), side=dot(delta,across);
          float bow=abs(side)-back*.32-.13;
          float wake=smoothstep(.25,.72,back)*(1.-smoothstep(.86,1.95,back))
            *exp(-bow*bow*34.)*sin(bow*18.-back*4.2)*k.w;
          slopes+=across*sign(side)*wake*.095;
          crest+=max(0.,wake)*.056;
        }
        vec3 normal=normalize(vec3(-slopes.x,1.,-slopes.y));
        vec2 uv=gl_FragCoord.xy/resolution;
        float depth=clamp((texture2D(belowDepth,uv).r-gl_FragCoord.z)*depthRange,0.,3.5);
        vec2 offset=vec2(dot(slopes,vec2(viewDirection.z,-viewDirection.x))/max(.1,length(viewDirection.xz)),
          dot(slopes,viewDirection.xz)/max(.1,length(viewDirection.xz)));
        vec2 bent=clamp(uv+offset*vec2(resolution.y/resolution.x,1.)*(.023+.023*depth),.001,.999);
        vec3 substrate=texture2D(below,bent).rgb;
        vec3 scatter=vec3(.023,.144,.121);
        vec3 transmission=exp(-vec3(.28,.125,.105)*depth);
        vec3 waterColor=substrate*transmission+scatter*(1.-transmission)*.83;

        vec3 reflected=reflect(-viewDirection,normal);
        float fresnel=.027+.973*pow(1.-clamp(dot(normal,viewDirection),0.,1.),5.);
        vec2 canopyUV=q*.31+reflected.xz*6.1;
        float canopy=smoothstep(.37,.66,fbm(canopyUV));
        float skyWindow=daylight(q,t);
        vec3 sky=mix(vec3(.022,.055,.052),vec3(.38,.56,.51),canopy*.81);
        float shimmer=pow(max(0.,dot(reflected,normalize(vec3(-.14,.94,-.22)))),64.)
          *skyWindow*(.18+canopy*.82);
        waterColor=mix(waterColor,sky,fresnel*(1.+canopy*1.65));
        float band=sin(dot(q,vec2(.67,-.92))*2.7+sin(q.x*.57+t*.11)*.62);
        float shafts=pow(max(0.,band),4.)*skyWindow*smoothstep(.13,2.3,depth);
        waterColor+=vec3(.045,.078,.057)*shafts+vec3(.075,.106,.087)*shimmer
          +vec3(.28,.43,.34)*min(crest, .52);
        gl_FragColor=vec4(waterColor,1.);
        #include <colorspace_fragment>
      }`,
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.layers.set(1);
  scene.add(water);
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  const intersection = new T.Vector3();
  const surface = new T.Plane(new T.Vector3(0, 1, 0), 0);
  return {
    resize(w: number, h: number) {
      const aspect = w / Math.max(1, h);
      const portrait = aspect < 0.78;
      camera.position.set(portrait ? 5.1 : 0, 21, portrait ? 0 : 5.1);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      camera.getWorldDirection(viewDirection).negate();
      const halfH = portrait ? Math.max(9.5, 5.46 / aspect) : Math.max(5.55, 9.45 / aspect);
      const halfW = halfH * aspect;
      camera.left = -halfW;
      camera.right = halfW;
      camera.top = halfH;
      camera.bottom = -halfH;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
      renderer.getDrawingBufferSize(resolution);
      underwater.setSize(
        Math.max(1, Math.round(resolution.x * 0.84)),
        Math.max(1, Math.round(resolution.y * 0.84))
      );
    },
    pick(x: number, y: number) {
      pointer.set(x * 2 - 1, 1 - y * 2);
      ray.setFromCamera(pointer, camera);
      if (!ray.ray.intersectPlane(surface, intersection)) return null;
      if (Math.abs(intersection.x) > BANK_X + 1.6 || Math.abs(intersection.z) > BANK_Z + 1.7)
        return null;
      return { x: intersection.x, z: intersection.z };
    },
    render(pond: Pond, previous?: Pond, alpha = 1) {
      const time = previous ? T.MathUtils.lerp(previous.time, pond.time, alpha) : pond.time;
      clock.value = time;
      for (let i = 0; i < RIPPLE_LIMIT; i++) {
        const r = pond.ripples[i];
        const target = ripples[i];
        if (!target) continue;
        if (r) target.set(r.x, r.z, Math.max(0, r.age - (pond.time - time)));
        else target.z = -1;
      }
      pond.fish.forEach((f, i) => {
        const last = previous?.fish[i];
        const pose = last
          ? {
              ...f,
              x: T.MathUtils.lerp(last.x, f.x, alpha),
              z: T.MathUtils.lerp(last.z, f.z, alpha),
              depth: T.MathUtils.lerp(last.depth, f.depth, alpha),
              heading: lerpAngle(last.heading, f.heading, alpha),
              phase: T.MathUtils.lerp(last.phase, f.phase, alpha),
              bank: T.MathUtils.lerp(last.bank, f.bank, alpha),
              effort: T.MathUtils.lerp(last.effort, f.effort, alpha),
              pitch: T.MathUtils.lerp(last.pitch, f.pitch, alpha),
            }
          : f;
        fish[i]?.(pose);
        wakes[i]?.set(
          pose.x,
          pose.z,
          pose.heading,
          T.MathUtils.smoothstep(pose.depth, -0.67, -0.23) *
            T.MathUtils.smoothstep(Math.hypot(f.vx, f.vz), 0.3, 1.5) *
            T.MathUtils.clamp(pose.size, 0.65, 1.35)
        );
      });
      updatePads(time);
      updateWildlife(time, pond);
      camera.layers.set(0);
      renderer.setRenderTarget(underwater);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      camera.layers.set(1);
      renderer.render(scene, camera);
    },
    dispose() {
      const geometries = new Set<T.BufferGeometry>();
      const materials = new Set<T.Material>();
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Points) {
          geometries.add(o.geometry);
          for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
            materials.add(mat);
          }
        }
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      underwater.dispose();
      shadowTex.dispose();
      renderer.dispose();
    },
  };
}