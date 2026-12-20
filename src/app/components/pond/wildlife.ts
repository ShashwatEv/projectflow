import * as T from 'three';
import { RIPPLE_SPEED, type Pond } from './simulation';

const TAU = Math.PI * 2;

export function addWildlife(scene: T.Scene, floor: number, shadowTexture: T.Texture) {
  let seed = 9230;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const ellipsoid = new T.SphereGeometry(1, 24, 16);
  const detail = (
    parent: T.Object3D,
    material: T.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    const mesh = new T.Mesh(ellipsoid, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  };

  const schoolCount = 24;
  const bodyGeo = new T.SphereGeometry(1, 16, 10);
  bodyGeo.scale(0.235, 0.065, 0.073);
  const bodyColors: number[] = [];
  const bodyPosition = bodyGeo.attributes.position;
  if (!bodyPosition) throw new Error('Minnow geometry is missing position data.');
  const silver = new T.Color('#b5c7ba');
  const olive = new T.Color('#455744');
  const stripe = new T.Color('#395558');
  for (let i = 0; i < bodyPosition.count; i++) {
    const y = bodyPosition.getY(i);
    const color = silver
      .clone()
      .lerp(olive, T.MathUtils.smoothstep(y, 0.003, 0.063) * 0.78)
      .lerp(stripe, Math.exp(-(((y + 0.002) / 0.012) ** 2)) * 0.56);
    bodyColors.push(color.r, color.g, color.b);
  }
  bodyGeo.setAttribute('color', new T.Float32BufferAttribute(bodyColors, 3));
  const school = new T.InstancedMesh(
    bodyGeo,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.29, metalness: 0.2 }),
    schoolCount
  );
  const tailShape = new T.Shape();
  tailShape.moveTo(0.025, 0);
  tailShape.quadraticCurveTo(-0.081, 0.046, -0.168, 0.082);
  tailShape.lineTo(-0.119, 0);
  tailShape.lineTo(-0.168, -0.082);
  tailShape.quadraticCurveTo(-0.046, -0.047, 0.025, 0);
  const tailGeo = new T.ShapeGeometry(tailShape, 8);
  tailGeo.rotateX(-Math.PI / 2);
  const tail = new T.InstancedMesh(
    tailGeo,
    new T.MeshStandardMaterial({ color: '#9fae8d', roughness: 0.49, side: T.DoubleSide }),
    schoolCount
  );
  school.frustumCulled = tail.frustumCulled = false;
  scene.add(school, tail);
  const fishTints = ['#bdc99e', '#9fb6b3', '#d7c69f', '#b8cabe'].map((color) => new T.Color(color));
  const minnows = Array.from({ length: schoolCount }, (_, i) => {
    const tint = fishTints[i % fishTints.length];
    if (tint) school.setColorAt(i, tint);
    const angle = i * 2.39996;
    const radius = Math.sqrt((i % 12 + 0.5) / 12);
    return {
      lag: Math.cos(angle) * radius * 1.32,
      side: Math.sin(angle) * radius * 0.83,
      phase: rand() * TAU,
      scale: 0.69 + rand() * 0.5,
      depth: rand() * 0.25,
    };
  });

  const turtle = new T.Group();
  const shell = new T.MeshStandardMaterial({ color: '#716a3e', roughness: 0.46 });
  const skin = new T.MeshStandardMaterial({ color: '#536441', roughness: 0.6 });
  const yellow = new T.MeshStandardMaterial({ color: '#c7a55b', roughness: 0.62 });
  const eye = new T.MeshStandardMaterial({ color: '#100f0c', roughness: 0.24 });
  shell.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec3 shellP;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nshellP = position;'
      );
    shader.fragmentShader =
      `varying vec3 shellP;\n${shader.fragmentShader}`.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 s = shellP.xz;
        float closest = 3.0, second = 3.0;
        for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
          vec2 a = vec2(float(j) * 0.63 + float(abs(k)) * 0.15, float(k) * 0.59);
          float d = length((s - a) * vec2(1.0, 1.12));
          second = min(second, max(d, closest));
          closest = min(closest, d);
        }
        float joint = smoothstep(0.018, 0.088, second - closest);
        float rings = sin(closest * 43.0 + sin(s.x * 35.0 + s.y * 22.0) * 0.75) * 0.05;
        float rim = 1.0 - smoothstep(0.09, 0.22, abs(shellP.y - 0.23));
        diffuseColor.rgb *= mix(0.38, 1.13, joint) + rings + rim * 0.29;`
      );
  };

  detail(turtle, shell, 0, 0.025, 0, 0.69, 0.37, 0.48);
  detail(turtle, yellow, 0, -0.09, 0, 0.657, 0.16, 0.447);
  const head = new T.Group();
  head.position.set(0.55, -0.03, 0);
  detail(head, skin, 0.19, 0.001, 0, 0.28, 0.103, 0.132);
  for (const side of [-1, 1]) {
    detail(head, yellow, 0.194, 0.028, side * 0.103, 0.148, 0.018, 0.024);
    detail(head, eye, 0.314, 0.049, side * 0.087, 0.032, 0.029, 0.025);
  }
  turtle.add(head);
  const legs = [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => {
      const pivot = new T.Group();
      pivot.position.set(end * 0.37, -0.073, side * 0.32);
      const foot = detail(pivot, skin, -0.072, -0.021, side * 0.168, 0.17, 0.045, 0.25);
      foot.rotation.y = side * -0.51;
      for (let i = 0; i < 3; i++) {
        detail(
          pivot,
          yellow,
          -0.161 + i * 0.058,
          -0.012,
          side * (0.329 + i * 0.012),
          0.031,
          0.017,
          0.081
        );
      }
      turtle.add(pivot);
      return { pivot, side, end };
    })
  );
  const rear = detail(turtle, skin, -0.63, -0.1, 0, 0.24, 0.04, 0.065);
  scene.add(turtle);
  const turtleShadow = new T.Mesh(
    new T.PlaneGeometry(2.6, 1.9),
    new T.MeshBasicMaterial({
      map: shadowTexture,
      opacity: 0.59,
      transparent: true,
      depthWrite: false,
    })
  );
  scene.add(turtleShadow);

  const particles = Array.from({ length: 85 }, (_, i) => ({
    x: i < 30 ? 5.8 + rand() * 2.6 : i < 58 ? -6.8 + rand() * 2.5 : -6.4 + rand() * 13.6,
    z: i < 30 ? -4.4 + rand() * 2.1 : i < 58 ? 2.1 + rand() * 2 : -3.6 + rand() * 7.4,
    clock: rand(),
    speed: 0.035 + rand() * 0.12,
    phase: rand() * TAU,
    size: 0.85 + rand() * 2.5,
  }));
  const dustGeo = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute(new Float32Array(particles.length * 3), 3);
  const sizes = new T.Float32BufferAttribute(particles.map((particle) => particle.size), 1);
  dustGeo.setAttribute('position', position);
  dustGeo.setAttribute('pointSize', sizes);
  const dust = new T.Points(
    dustGeo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float pointSize;
        varying float brightness;
        void main() {
          brightness = smoothstep(-2.15, -1.8, position.y) * (1.0 - smoothstep(-0.3, -0.05, position.y));
          gl_PointSize = pointSize;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying float brightness;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = (1.0 - smoothstep(0.08, 0.5, d)) * brightness;
          gl_FragColor = vec4(0.48, 0.68, 0.53, a * 0.56);
          #include <colorspace_fragment>
        }`,
    })
  );
  dust.frustumCulled = false;
  scene.add(dust);

  const transform = new T.Object3D();
  return (time: number, pond: Pond) => {
    let i = 0;
    for (const fish of minnows) {
      const group = i < schoolCount / 2 ? 0 : 1;
      const angle = time * (group ? -0.29 : 0.24) + (group ? -1.24 : 2.12);
      const centerX = (group ? 4.13 : -3.38) + Math.cos(angle) * 2.06;
      const centerZ = (group ? -0.69 : -0.12) + Math.sin(angle) * 1.63;
      const sign = group ? -1 : 1;
      const heading = Math.atan2(Math.cos(angle) * 1.63 * sign, -Math.sin(angle) * 2.06 * sign);
      const forwardX = Math.cos(heading);
      const forwardZ = Math.sin(heading);
      const wave = time * 6.2 + fish.phase;
      let x = centerX + forwardX * (fish.lag + 0.1 * Math.sin(wave * 0.56)) -
        forwardZ * (fish.side + 0.1 * Math.sin(wave));
      let z = centerZ + forwardZ * (fish.lag + 0.1 * Math.sin(wave * 0.56)) +
        forwardX * (fish.side + 0.1 * Math.sin(wave));
      let dive = 0;
      for (const ripple of pond.ripples) {
        const dx = x - ripple.x;
        const dz = z - ripple.z;
        const distance = Math.hypot(dx, dz);
        const waveAge = ripple.age - distance / RIPPLE_SPEED;
        if (distance > 1.9 || waveAge <= 0 || waveAge >= 0.76) continue;
        const kick = Math.sin((waveAge / 0.76) * Math.PI) ** 2 * (1 - distance / 1.9);
        x += (dx / Math.max(distance, 0.16)) * kick * 0.48;
        z += (dz / Math.max(distance, 0.16)) * kick * 0.48;
        dive += kick * 0.2;
      }
      const y = (group ? -1.12 : -1.52) - fish.depth - dive + 0.081 * Math.sin(time * 1.2 + fish.phase);
      const yaw = heading + 0.115 * Math.sin(wave);
      transform.position.set(x, y, z);
      transform.rotation.set(0.175 * Math.sin(wave * 0.7), -yaw, 0.1 * Math.sin(wave * 0.45));
      transform.scale.setScalar(fish.scale);
      transform.updateMatrix();
      school.setMatrixAt(i, transform.matrix);
      transform.position.set(
        x - Math.cos(yaw) * 0.202 * fish.scale,
        y,
        z - Math.sin(yaw) * 0.202 * fish.scale
      );
      transform.rotation.y -= Math.sin(wave - 0.61) * 0.55;
      transform.updateMatrix();
      tail.setMatrixAt(i++, transform.matrix);
    }
    school.instanceMatrix.needsUpdate = true;
    tail.instanceMatrix.needsUpdate = true;

    const orbit = time * 0.195 - 1.45;
    const x = -3.25 + Math.cos(orbit) * 1.6;
    const z = 1.03 - Math.sin(orbit) * 1.67;
    const yaw = Math.atan2(-Math.cos(orbit) * 1.67, -Math.sin(orbit) * 1.6);
    const stroke = time * 3.7;
    turtle.position.set(x, -0.79 + 0.135 * Math.sin(time * 0.58) + Math.sin(stroke) * 0.022, z);
    turtle.rotation.set(Math.sin(stroke) * 0.043, -yaw, Math.sin(time * 0.72) * 0.067);
    head.rotation.y = Math.sin(time * 1.15) * 0.17;
    rear.rotation.y = Math.sin(stroke + 0.8) * 0.18;
    for (const { pivot, side, end } of legs) {
      const angle = stroke + (side === end ? 0 : Math.PI);
      pivot.rotation.set(
        Math.cos(angle) * 0.24 * side,
        Math.sin(angle) * 0.56 * side * (end === 1 ? 1 : 0.72),
        0
      );
    }
    turtleShadow.position.set(x + 0.24, floor + 0.046, z + 0.24);
    turtleShadow.rotation.set(-Math.PI / 2, 0, -yaw);
    particles.forEach((particle, index) => {
      const age = (particle.clock + time * particle.speed) % 1;
      position.setXYZ(
        index,
        particle.x + Math.sin(particle.phase + time * 0.34) * 0.22 + age * 0.42,
        floor + 0.035 + age * 2.1,
        particle.z + Math.cos(particle.phase + time * 0.42) * 0.27
      );
    });
    position.needsUpdate = true;
  };
}
