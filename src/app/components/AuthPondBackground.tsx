import { useEffect, useRef } from 'react';

type Koi = {
  x: number;
  y: number;
  angle: number;
  size: number;
  phase: number;
  speed: number;
  color: string;
};

const KOI_COLORS = ['#df602e', '#e5ad4a', '#d95230', '#e9ece0', '#d89c41', '#db6a43', '#d6dbcd'];
const RIPPLE_ORIGINS = [
  { x: 0.12, y: 0.27 },
  { x: 0.83, y: 0.42 },
  { x: 0.72, y: 0.78 },
  { x: 0.26, y: 0.88 },
  { x: 0.94, y: 0.66 },
];

const LOADER_FISH_POSITIONS = [
  { x: 0.05, y: 0.3 },
  { x: 0.95, y: 0.36 },
  { x: 0.05, y: 0.68 },
  { x: 0.95, y: 0.67 },
  { x: 0.28, y: 0.06 },
  { x: 0.72, y: 0.94 },
  { x: 0.5, y: 0.95 },
];

export default function AuthPondBackground({ loaderLayout = false }: { loaderLayout?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const root = document.documentElement;
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let frame = 0;
    let lastFrame = 0;
    let time = 0;
    let isDark = root.classList.contains('dark');
    let reducedMotion = motionPreference.matches || root.classList.contains('reduce-motion');

    const fish: Koi[] = Array.from({ length: 7 }, (_, index) => ({
      x: loaderLayout
        ? (LOADER_FISH_POSITIONS[index]?.x ?? 0.5)
        : 0.18 + ((index * 0.17) % 0.64),
      y: loaderLayout
        ? (LOADER_FISH_POSITIONS[index]?.y ?? 0.5)
        : 0.28 + ((index * 0.14) % 0.56),
      angle: index * 1.9,
      size: index < 4 ? 1.08 : 0.76,
      phase: index * 2.3,
      speed: 1.05,
      color: KOI_COLORS[index % KOI_COLORS.length] ?? '#df602e',
    }));

    const resize = () => {
      width = Math.max(1, canvas.clientWidth);
      height = Math.max(1, canvas.clientHeight);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };

    const ellipse = (
      x: number,
      y: number,
      radiusX: number,
      radiusY: number,
      color: string | CanvasGradient,
    ) => {
      context.beginPath();
      context.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
    };

    const drawFish = (koi: Koi, index: number) => {
      const depth = 0.88 + Math.sin(time * 0.35 + koi.phase) * 0.1;
      const scale = Math.min(width / 470, 1.35) * koi.size * depth;

      context.save();
      context.translate(
        koi.x * width + 12 * scale,
        koi.y * height + (27 + (1 - depth) * 38) * scale,
      );
      context.scale(scale, scale * 0.65);
      context.filter = `blur(${7 + (1 - depth) * 12}px)`;
      ellipse(
        -7,
        0,
        48,
        13,
        isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(12, 42, 36, 0.56)',
      );
      context.restore();

      context.save();
      context.translate(koi.x * width, koi.y * height);
      context.rotate(koi.angle);
      context.scale(scale, scale);

      const tailBeat = Math.sin(time * 4 + koi.phase);
      const bend = tailBeat * 6;

      context.save();
      context.translate(-35, bend);
      context.rotate(tailBeat * 0.34);
      context.beginPath();
      context.moveTo(5, 0);
      context.quadraticCurveTo(-18, -4, -34, -21);
      context.quadraticCurveTo(-25, 0, -34, 21);
      context.quadraticCurveTo(-16, 5, 5, 0);
      context.fillStyle = isDark ? '#e4d9b5b0' : '#f7efd4d9';
      context.fill();
      context.strokeStyle = isDark ? '#fff5d057' : '#355e5466';
      context.lineWidth = 0.8;
      for (let ray = -2; ray <= 2; ray += 1) {
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(-29, ray * 8);
        context.stroke();
      }
      context.restore();

      for (const side of [-1, 1]) {
        context.save();
        context.scale(1, side);
        context.rotate(tailBeat * 0.055);
        context.beginPath();
        context.moveTo(9, 7);
        context.quadraticCurveTo(-5, 34, -21, 24);
        context.quadraticCurveTo(-16, 12, -10, 7);
        context.fillStyle = isDark ? '#e8dac08a' : '#f4ead2b8';
        context.fill();
        context.restore();
      }

      const traceBody = () => {
        context.beginPath();
        context.moveTo(43, 0);
        context.bezierCurveTo(43, -10, 28, -16, 10, -15);
        context.bezierCurveTo(-10, -14, -27, bend - 6, -39, bend);
        context.bezierCurveTo(-26, bend + 6, -10, 14, 10, 15);
        context.bezierCurveTo(28, 16, 43, 10, 43, 0);
        context.closePath();
      };

      const body = context.createLinearGradient(0, -17, 0, 18);
      body.addColorStop(0, '#b7b6a0');
      body.addColorStop(0.3, '#fff9e4');
      body.addColorStop(0.57, '#f4eacd');
      body.addColorStop(1, '#8e9984');
      traceBody();
      context.save();
      context.shadowColor = isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(12, 38, 31, 0.52)';
      context.shadowBlur = 10 + (1 - depth) * 8;
      context.shadowOffsetX = 3;
      context.shadowOffsetY = 8;
      context.fillStyle = body;
      context.fill();
      context.restore();

      context.save();
      traceBody();
      context.clip();
      for (let patch = 0; patch < 3; patch += 1) {
        context.beginPath();
        const patchX = 27 - patch * 25;
        const patchY = patch === 1 ? 4 : -4;
        for (let point = 0; point <= 24; point += 1) {
          const angle = (point / 24) * Math.PI * 2;
          const radius = 1 + Math.sin(point * 2.7 + index * 3 + patch) * 0.16;
          const x = patchX + Math.cos(angle) * (12 - patch) * radius;
          const y = patchY + Math.sin(angle) * 13 * radius;
          if (point === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.closePath();
        context.fillStyle = koi.color;
        context.fill();
      }

      if (index % 3 === 0) {
        ellipse(4, -8, 8, 6, '#343b35');
        ellipse(-22, 6, 5, 7, '#343b35');
      }

      context.strokeStyle = '#766f4228';
      context.lineWidth = 0.7;
      for (let x = -25; x < 30; x += 6) {
        for (let y = -10; y < 14; y += 6) {
          context.beginPath();
          context.arc(x, y + (x % 12 ? 3 : 0), 3, -0.9, 0.9);
          context.stroke();
        }
      }
      const sheen = context.createLinearGradient(0, -14, 0, 16);
      sheen.addColorStop(0, '#fffef145');
      sheen.addColorStop(0.5, '#ffffff12');
      sheen.addColorStop(1, '#173e384b');
      context.fillStyle = sheen;
      traceBody();
      context.fill();

      // Subtle rim edge so white/gold koi remain crisp over light glass surfaces
      if (!isDark) {
        context.strokeStyle = 'rgba(22, 62, 54, 0.34)';
        context.lineWidth = 1.1;
        traceBody();
        context.stroke();
      }
      context.restore();

      context.beginPath();
      context.moveTo(-25, 0);
      context.quadraticCurveTo(0, -3, 21, 0);
      context.strokeStyle = '#fff8d690';
      context.lineWidth = 2;
      context.stroke();
      context.strokeStyle = '#655e4d70';
      context.lineWidth = 0.8;
      for (const side of [-1, 1]) {
        context.beginPath();
        context.moveTo(25, side * 5);
        context.quadraticCurveTo(19, side * 9, 22, side * 12);
        context.stroke();
        context.beginPath();
        context.moveTo(40, side * 3);
        context.quadraticCurveTo(49, side * 6, 47, side * 9);
        context.stroke();
      }
      context.beginPath();
      context.moveTo(-24, bend);
      context.quadraticCurveTo(-2, -6, 15, 0);
      context.strokeStyle = '#fff9d896';
      context.stroke();
      ellipse(41, 0, 1.3, 2.5, '#8b695b');
      ellipse(33, -8, 2.2, 2.2, '#25372f');
      ellipse(33, 8, 2.2, 2.2, '#25372f');
      ellipse(33.6, -8.5, 0.7, 0.7, '#fff');
      ellipse(33.6, 7.5, 0.7, 0.7, '#fff');
      context.restore();
    };

    const draw = (now: number) => {
      const delta = Math.min((now - lastFrame) / 1000 || 0, 0.04);
      const motionDelta = width < 640 ? delta * 0.68 : delta;
      lastFrame = now;
      const moving = !reducedMotion && !document.hidden && canvas.getClientRects().length > 0;
      if (moving) time += motionDelta;

      const water = context.createLinearGradient(0, 0, width, height);
      if (isDark) {
        water.addColorStop(0, '#102b32');
        water.addColorStop(0.42, '#174149');
        water.addColorStop(1, '#0b1c25');
      } else {
        water.addColorStop(0, '#c6dcd2');
        water.addColorStop(0.42, '#86b0a6');
        water.addColorStop(1, '#2b5952');
      }
      context.fillStyle = water;
      context.fillRect(0, 0, width, height);

      for (let index = 0; index < 100; index += 1) {
        const x = ((Math.sin(index * 35.7) + 1) / 2) * width;
        const y = ((Math.cos(index * 17.3) + 1) / 2) * height;
        if (y < height * 0.26) continue;
        const radius = 4 + (index % 11);
        const stone = context.createRadialGradient(x - 3, y - 4, 1, x, y, radius);
        stone.addColorStop(0, isDark ? '#bdc4a620' : '#bdc4a652');
        stone.addColorStop(1, isDark ? '#294f4938' : '#294f4933');
        context.beginPath();
        context.ellipse(x, y, radius, radius * 0.7, 0, 0, Math.PI * 2);
        context.fillStyle = stone;
        context.fill();
      }

      context.lineWidth = 1.3;
      for (let row = 0; row < 18; row += 1) {
        context.beginPath();
        for (let x = -30; x <= width + 30; x += 8) {
          const y =
            height * 0.22 +
            row * 36 +
            Math.sin(x * 0.019 + time * 0.24 + row) * 18 +
            Math.sin(x * 0.04 - time * 0.2) * 9;
          if (x === -30) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.strokeStyle = isDark ? '#e6ffdf12' : '#f2fff048';
        context.stroke();
      }

      fish.forEach((koi, index) => {
        if (moving) {
          let targetAngle = Math.sin(time * 0.12 + koi.phase) * 2 + koi.phase;
          for (const neighbor of fish) {
            if (neighbor === koi) continue;
            const dx = (koi.x - neighbor.x) * width;
            const dy = (koi.y - neighbor.y) * height;
            if (dx * dx + dy * dy < 42 * 42) {
              targetAngle = Math.atan2(
                Math.sin(targetAngle) + dy * 0.025,
                Math.cos(targetAngle) + dx * 0.025,
              );
            }
          }
          if (koi.x < 0.1 || koi.x > 0.9 || koi.y < 0.15 || koi.y > 0.9) {
            targetAngle = Math.atan2((0.55 - koi.y) * height, (0.5 - koi.x) * width);
          }
          const difference = Math.atan2(
            Math.sin(targetAngle - koi.angle),
            Math.cos(targetAngle - koi.angle),
          );
          koi.angle += difference * motionDelta * 0.65;
          koi.x += Math.cos(koi.angle) * motionDelta * 0.026 * koi.speed;
          koi.y += Math.sin(koi.angle) * motionDelta * 0.026 * (width / height) * koi.speed;
        }
        drawFish(koi, index);
      });

      for (let index = 0; index < 35; index += 1) {
        const x =
          ((Math.sin(index * 78) + 1) * 0.5 * width) + Math.sin(time * 0.13 + index) * 8;
        const y = ((index * 0.137 + time * 0.003) % 1) * height;
        ellipse(x, y, index % 3 === 0 ? 1.2 : 0.6, 0.7, '#e8f5d739');
      }

      const reflection = context.createRadialGradient(
        width * 0.23 + Math.sin(time * 0.12) * 18,
        height * 0.4,
        0,
        width * 0.23,
        height * 0.4,
        width * 0.8,
      );
      reflection.addColorStop(0, '#f4ffe313');
      reflection.addColorStop(0.5, '#eafde108');
      reflection.addColorStop(1, '#eafde100');
      context.fillStyle = reflection;
      context.fillRect(0, 0, width, height);

      const lilyPads: [number, number, number, number][] = [
        [0.88, 0.7, 37, 0.5],
        [0.96, 0.79, 29, 1.6],
        [0.08, 0.91, 48, 2],
        [0.18, 0.97, 32, 0.3],
        [0.94, 0.46, 25, 3],
      ];
      for (const [xRatio, yRatio, radius, angle] of lilyPads) {
        context.save();
        context.translate(xRatio * width, yRatio * height);
        context.rotate(angle + Math.sin(time * 0.3) * 0.025);
        context.shadowColor = isDark ? '#00000066' : '#133e3a66';
        context.shadowBlur = 15;
        context.shadowOffsetY = 13;
        const leaf = context.createLinearGradient(-radius, -radius, radius, radius);
        leaf.addColorStop(0, isDark ? '#79935a' : '#a7ba72');
        leaf.addColorStop(1, isDark ? '#315c48' : '#3b7452');
        context.beginPath();
        context.moveTo(0, 0);
        context.arc(0, 0, radius, 0.22, Math.PI * 2 - 0.22);
        context.closePath();
        context.fillStyle = leaf;
        context.fill();
        context.shadowColor = 'transparent';
        context.strokeStyle = isDark ? '#d8e5a530' : '#d8e5a54a';
        context.lineWidth = 1;
        for (let vein = 1; vein < 10; vein += 1) {
          const veinAngle = vein * 0.61;
          context.beginPath();
          context.moveTo(0, 0);
          context.lineTo(Math.cos(veinAngle) * radius * 0.9, Math.sin(veinAngle) * radius * 0.9);
          context.stroke();
        }
        context.restore();
      }

      RIPPLE_ORIGINS.forEach((origin, index) => {
        const x = origin.x * width;
        const y = origin.y * height;
        const radius = ((time * 13 + index * 19) % 54) + 8;
        context.beginPath();
        context.ellipse(x, y, radius, radius * 0.48, 0, 0, Math.PI * 2);
        context.strokeStyle = isDark ? '#e6fff016' : '#f4fff04d';
        context.lineWidth = 1;
        context.stroke();
      });

      if (!reducedMotion) frame = requestAnimationFrame(draw);
      else frame = 0;
    };

    const handleResize = () => {
      resize();
      if (reducedMotion) draw(0);
    };
    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(handleResize);
    if (resizeObserver) {
      resizeObserver.observe(canvas);
    } else {
      window.addEventListener('resize', handleResize);
    }
    resize();

    if (reducedMotion) draw(0);
    else frame = requestAnimationFrame(draw);

    const syncPreferences = () => {
      const nextReducedMotion =
        motionPreference.matches || root.classList.contains('reduce-motion');
      const nextDark = root.classList.contains('dark');
      if (nextReducedMotion === reducedMotion && nextDark === isDark) return;

      reducedMotion = nextReducedMotion;
      isDark = nextDark;
      lastFrame = 0;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (reducedMotion) draw(0);
      else frame = requestAnimationFrame(draw);
    };
    motionPreference.addEventListener('change', syncPreferences);
    const rootObserver = new MutationObserver(syncPreferences);
    rootObserver.observe(root, { attributes: true, attributeFilter: ['class'] });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener('resize', handleResize);
      rootObserver.disconnect();
      motionPreference.removeEventListener('change', syncPreferences);
    };
  }, [loaderLayout]);

  return <canvas ref={canvasRef} className="auth-pond-canvas absolute inset-0 h-full w-full" />;
}
