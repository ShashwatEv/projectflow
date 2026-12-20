import type { CSSProperties } from 'react';
import CloudVolume from './CloudVolume';
import type { SkyWeather } from './weather';

export function CloudGrade({
  sunlight,
  warm,
  evening,
}: {
  sunlight: number;
  warm: number;
  evening: boolean;
}) {
  const ambient = 0.25 + 0.75 * sunlight;
  const curve = (channel: 0 | 1 | 2) => {
    const night = ([0.66, 0.82, 1.12] as const)[channel];
    const warmTip = (evening ? ([1.39, 1.01, 0.7] as const) : ([1.31, 1.03, 0.97] as const))[channel];
    return [0, 0.25, 0.5, 0.75, 1]
      .map((value) => {
        const neutral = 1 + (night - 1) * (1 - sunlight);
        const tint = (warmTip - 1) * warm * value ** 2.5;
        return Math.min(1, value * ambient * (neutral + tint)).toFixed(3);
      })
      .join(' ');
  };

  return (
    <svg width="0" height="0" className="sky-cloud-filter" aria-hidden="true">
      <defs>
        <filter id="sky-cloud-light" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncR type="table" tableValues={curve(0)} />
            <feFuncG type="table" tableValues={curve(1)} />
            <feFuncB type="table" tableValues={curve(2)} />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}

export function ForegroundWeather({
  weather,
  darkness,
  paused,
}: {
  weather: SkyWeather;
  darkness: number;
  paused: boolean;
}) {
  const mist = weather.haze * (1 - darkness * 0.65);
  const motionStyle = {
    '--sky-motion': paused ? 'paused' : 'running',
    '--sky-drift-duration': `${30 - weather.wind}s`,
  } as CSSProperties;

  return (
    <>
      <div
        className="sky-weather-haze"
        style={{ opacity: mist }}
      />
      <div className="sky-foreground-clouds" style={{ ...motionStyle, opacity: weather.bank }}>
        <div className="sky-foreground-parallax">
          <div className="sky-near-cloud">
            <div className="sky-cloud-lighting">
              <CloudVolume still />
            </div>
          </div>
          <div className="sky-low-mist" style={{ opacity: mist }} />
        </div>
      </div>
    </>
  );
}
