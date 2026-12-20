export const STEP = 1 / 60;
export const BANK_X = 8.25;
export const BANK_Z = 4.65;
export const RIPPLE_LIFE = 2.2;
export const RIPPLE_SPEED = 2.85;
export const RIPPLE_LIMIT = 6;

const seeds = [
  [1.9, -2.38, -0.43, 1.32],
  [4.95, -0.98, 1.82, 1.03],
  [-0.95, -0.6, -0.73, 1.16],
  [2.0, 0.8, 2.42, 1.45],
  [5.2, 2.44, -2.89, 1.19],
  [-4.75, 1.77, 0.61, 1.23],
  [-1.6, 3.09, -2.66, 1.11],
  [-6.15, -1.1, 0.58, 0.82],
  [0.35, 3.7, -1.0, 0.78],
] as const;

export const FISH_COUNT = seeds.length;

export interface Koi {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  turn: number;
  phase: number;
  bank: number;
  depth: number;
  size: number;
  startle: number;
  escape: number;
  effort: number;
  pitch: number;
}
export interface Ripple {
  x: number;
  z: number;
  age: number;
  hits: number;
}
export interface Pond {
  time: number;
  fish: Koi[];
  ripples: Ripple[];
}

export function createPond(): Pond {
  return {
    time: 0,
    ripples: [],
    fish: seeds.map(([x, z, heading, size], i) => ({
      x,
      z,
      heading,
      size,
      vx: Math.cos(heading) * 0.63,
      vz: Math.sin(heading) * 0.63,
      phase: i * 1.93,
      depth: -0.32 - (i % 3) * 0.29,
      bank: 0,
      startle: 0,
      escape: heading,
      turn: 0,
      effort: 0.5,
      pitch: 0,
    })),
  };
}

export function addRipple(pond: Pond, x: number, z: number) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  if (pond.ripples.length >= RIPPLE_LIMIT) pond.ripples.shift();
  pond.ripples.push({ x, z, age: 0, hits: 0 });
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const angleDiff = (to: number, from: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function stepPond(pond: Pond, dt = STEP) {
  pond.time += dt;
  for (const r of pond.ripples) r.age += dt;
  while (pond.ripples[0] && pond.ripples[0].age > RIPPLE_LIFE) {
    pond.ripples.shift();
  }

  pond.fish.forEach((f, i) => {
    f.startle = Math.max(0, f.startle - dt * 0.92);
    for (const r of pond.ripples) {
      if (r.hits & (1 << i)) continue;
      const dx = f.x - r.x;
      const dz = f.z - r.z;
      const distance = Math.hypot(dx, dz);
      if (
        distance > 2.85 ||
        distance > r.age * RIPPLE_SPEED + 0.15 ||
        distance < (r.age - dt) * RIPPLE_SPEED - 0.3
      ) {
        continue;
      }
      r.hits |= 1 << i;
      f.escape = distance > 0.08 ? Math.atan2(dz, dx) : f.heading + Math.PI * 0.62;
      f.startle = Math.max(f.startle, 0.95 - distance * 0.14);
    }
    const wander =
      Math.sin(pond.time * 0.28 + i * 2.34) * 0.68 + Math.sin(pond.time * 0.69 + i) * 0.2;
    let sx = Math.cos(f.heading + wander) * 0.85;
    let sz = Math.sin(f.heading + wander) * 0.85;
    for (const other of pond.fish) {
      if (other === f) continue;
      const dx = f.x - other.x;
      const dz = f.z - other.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 1.74 && distance > 0.001) {
        const push =
          (1 - distance / 1.74) * Math.exp(-Math.abs(f.depth - other.depth) * 2.6) * 2.4;
        sx += (dx / distance) * push;
        sz += (dz / distance) * push;
      }
    }
    sx += Math.cos(f.escape) * f.startle * 2.9;
    sz += Math.sin(f.escape) * f.startle * 2.9;
    sx -= Math.sign(f.x) * Math.max(0, Math.abs(f.x + f.vx * 0.8) - (BANK_X - 1.58)) * 2.8;
    sz -= Math.sign(f.z) * Math.max(0, Math.abs(f.z + f.vz * 0.8) - (BANK_Z - 1.42)) * 3.4;

    const error = angleDiff(Math.atan2(sz, sx), f.heading);
    const limit = 1.5 + f.startle * 1.25;
    const desiredTurn = clamp(error * 2.9, -limit, limit);
    f.turn += (desiredTurn - f.turn) * (1 - Math.exp(-dt * (4.6 + f.startle * 3.0)));
    f.heading += f.turn * dt;
    f.bank += (f.turn * -0.14 - f.bank) * (1 - Math.exp(-dt * 3.6));

    const glide = 0.5 + 0.5 * Math.cos(pond.time * (1.18 + i * 0.055) + i * 2.38);
    const effortGoal = clamp(
      0.31 + glide * 0.5 + Math.abs(f.turn) * 0.12 + f.startle * 0.75,
      0.28,
      1.28
    );
    f.effort += (effortGoal - f.effort) * (1 - Math.exp(-dt * 4.4));
    const forwardX = Math.cos(f.heading);
    const forwardZ = Math.sin(f.heading);
    const forward = f.vx * forwardX + f.vz * forwardZ;
    const thrust =
      0.56 +
      (i % 4) * 0.122 +
      f.effort * 0.96 +
      f.startle * 1.8 +
      Math.sin(f.phase * 2) * 0.095 * f.effort;
    f.vx += (forwardX * (thrust - forward * 1.6) - (f.vx - forward * forwardX) * 4.9) * dt;
    f.vz += (forwardZ * (thrust - forward * 1.6) - (f.vz - forward * forwardZ) * 4.9) * dt;
    const speed = Math.hypot(f.vx, f.vz);
    if (speed > 2.05) {
      f.vx *= 2.05 / speed;
      f.vz *= 2.05 / speed;
    }
    f.x = clamp(f.x + f.vx * dt, -BANK_X, BANK_X);
    f.z = clamp(f.z + f.vz * dt, -BANK_Z, BANK_Z);
    if (Math.abs(f.x) === BANK_X && f.x * f.vx > 0) f.vx = 0;
    if (Math.abs(f.z) === BANK_Z && f.z * f.vz > 0) f.vz = 0;
    const depthGoal =
      -0.34 - (i % 3) * 0.29 + Math.sin(pond.time * 0.38 + i * 1.62) * 0.135 - f.startle * 0.18;
    const dive = (depthGoal - f.depth) * 1.08;
    f.depth += dive * dt;
    f.pitch += (clamp(dive * 0.25, -0.125, 0.1) - f.pitch) * (1 - Math.exp(-dt * 3.8));
    f.phase += dt * (2.28 + speed * 1.48 + f.effort * 1.65 + f.startle * 1.2);
  });
}

export function rippleNearKoi(pond: Pond) {
  const f = pond.fish[3];
  if (!f) return;
  addRipple(
    pond,
    clamp(f.x + Math.cos(f.heading) * 1.22, -BANK_X, BANK_X),
    clamp(f.z + Math.sin(f.heading) * 1.22, -BANK_Z, BANK_Z)
  );
}