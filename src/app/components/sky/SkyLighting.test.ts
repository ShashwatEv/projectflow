import { describe, expect, it } from 'vitest';
import { getSkyLighting, MIDDAY_MINUTES } from './lighting';

describe('sky lighting', () => {
  it('moves smoothly between daylight, warm twilight, and night', () => {
    const midday = getSkyLighting(MIDDAY_MINUTES);
    const dawn = getSkyLighting(6 * 60 + 20);
    const dusk = getSkyLighting(18 * 60 + 10);
    const night = getSkyLighting(23 * 60);

    expect(midday.darkness).toBeLessThan(0.1);
    expect(dawn.warm).toBeGreaterThan(midday.warm);
    expect(dusk.warm).toBeGreaterThan(midday.warm);
    expect(night.darkness).toBeGreaterThan(0.9);
    expect(midday.ambient).toBeGreaterThan(night.ambient);
  });
});
