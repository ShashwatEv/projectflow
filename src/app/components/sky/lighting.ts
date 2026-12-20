export const DAY_LENGTH_MINUTES = 24 * 60;
export const SKY_CYCLE_DURATION_MS = 240_000;
export const MIDDAY_MINUTES = 11 * 60 + 30;

export const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
export const smoothRange = (start: number, end: number, value: number) => {
  const t = clamp01((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};

export function getSkyLighting(minutes: number) {
  const hour = minutes / 60;
  const height = Math.sin(((hour - 6.5) * Math.PI) / 12);
  const sunlight = smoothRange(-0.22, 0.4, height);
  const darkness = 1 - smoothRange(-0.32, -0.035, height);
  const ambient = 0.24 + 0.76 * sunlight;
  const warm = smoothRange(-0.18, 0.02, height) * (1 - smoothRange(0.05, 0.46, height));
  const afternoon = hour >= 12.5;

  return {
    sunlight,
    darkness,
    ambient,
    glowX: afternoon ? 91 : 18,
    twilight: afternoon ? '242 131 65' : '233 127 142',
    warm,
    afternoon,
    filter: `brightness(${ambient}) saturate(${0.58 + sunlight * 0.42 + warm * 0.14}) sepia(${warm * 0.3})`,
    moonProgress: ((hour + 5.5) % 24) / 13,
  };
}
