export const skyWeather = [
  { haze: 0.04, bank: 0.69, wind: 8 },
  { haze: 0.52, bank: 0.49, wind: 12 },
  { haze: 0.23, bank: 0.99, wind: 19 },
] as const;

export type SkyWeather = (typeof skyWeather)[number];
