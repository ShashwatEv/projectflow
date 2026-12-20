import { describe, expect, it } from 'vitest';
import { BANK_X, BANK_Z, createPond, stepPond } from './simulation';

describe('pond simulation', () => {
  it('swims the expanded koi group smoothly within the pond banks', () => {
    const pond = createPond();
    const newcomers = pond.fish.slice(7);
    const starts = newcomers.map(({ x, z }) => ({ x, z }));

    expect(pond.fish).toHaveLength(9);
    expect(newcomers).toHaveLength(2);
    expect(newcomers.every((fish) => fish.size < 1)).toBe(true);

    for (let frame = 0; frame < 600; frame += 1) {
      stepPond(pond);
    }

    expect(
      newcomers.some(
        (fish, index) =>
          Math.hypot(fish.x - (starts[index]?.x ?? fish.x), fish.z - (starts[index]?.z ?? fish.z)) >
          0.1
      )
    ).toBe(true);
    for (const fish of pond.fish) {
      expect(Number.isFinite(fish.x) && Number.isFinite(fish.z)).toBe(true);
      expect(Math.abs(fish.x)).toBeLessThanOrEqual(BANK_X);
      expect(Math.abs(fish.z)).toBeLessThanOrEqual(BANK_Z);
    }
  });
});
