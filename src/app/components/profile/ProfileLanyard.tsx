import { lazy, Suspense, useEffect, useState } from 'react';
import { toString as toQrSvg } from 'qrcode';
import type { AccentColor } from '../../../context/ThemeContext';
import { useTheme } from '../../../context/ThemeContext';
import projectFlowLogo from '../../../../favicon.svg?url';

const Lanyard = lazy(() => import('./Lanyard'));

interface ProfileLanyardProps {
  name: string;
  role: string;
  email: string;
  phone: string;
  location: string;
  website: string;
  bio: string;
  avatar: string;
  isVerified: boolean;
  isSuperAdmin: boolean;
  completedTasks: number;
  activeTasks: number;
}

const ACCENT_COLORS: Record<AccentColor, string> = {
  indigo: '#6366f1',
  emerald: '#10b981',
  blue: '#3b82f6',
  purple: '#a855f7',
  rose: '#f43f5e',
  orange: '#f97316',
};

const truncate = (value: string, length: number) => {
  const characters = Array.from(value);
  return characters.length > length
    ? `${characters.slice(0, length - 1).join('')}…`
    : value;
};

const escapeXml = (value: string) =>
  value.replace(/[<>&'"]/g, (character) => {
    const entities: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      '&': '&amp;',
      "'": '&apos;',
      '"': '&quot;',
    };
    return entities[character] || character;
  });

const toSvgDataUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const addPortfolioQrLabel = (qrSvg: string) => {
  const viewBox = qrSvg.match(/viewBox="([^"]+)"/)?.[1];
  const openTagEnd = qrSvg.indexOf('>');
  const closeTagStart = qrSvg.lastIndexOf('</svg>');
  if (!viewBox || openTagEnd < 0 || closeTagStart <= openTagEnd) {
    throw new Error('Generated portfolio QR code has an invalid SVG format.');
  }

  const qrContent = qrSvg.slice(openTagEnd + 1, closeTagStart);
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1440" viewBox="0 0 1024 1440">
      <rect width="1024" height="1440" fill="#ffffff"/>
      <text x="512" y="128" text-anchor="middle" fill="#111827" font-family="Arial,sans-serif" font-size="36" font-weight="700" letter-spacing="5">SCAN TO VIEW PORTFOLIO</text>
      <svg x="0" y="208" width="1024" height="1024" viewBox="${viewBox}">${qrContent}</svg>
    </svg>
  `;
};

const normalizePortfolioUrl = (value: string) => {
  const input = value.trim();
  if (!input) return null;

  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(input);
  if (hasScheme && !/^https?:\/\//i.test(input)) return null;

  try {
    const url = new URL(hasScheme ? input : `https://${input}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

export default function ProfileLanyard({
  name,
  role,
  email,
  phone,
  location,
  website,
  bio,
  avatar,
  isVerified,
  isSuperAdmin,
  completedTasks,
  activeTasks,
}: ProfileLanyardProps) {
  const { theme, themeMode, accentColor } = useTheme();
  const [portfolioQr, setPortfolioQr] = useState<string | null>(null);
  const isAqua = themeMode === 'aqua-dark' || themeMode === 'aqua-light';
  const isDark = theme === 'dark';
  const accent = ACCENT_COLORS[accentColor];
  const surface = isAqua ? (isDark ? '#0c2e35' : '#f5fffd') : isDark ? '#161b22' : '#ffffff';
  const foreground = isAqua ? (isDark ? '#def5f2' : '#12363b') : isDark ? '#f3f4f6' : '#111827';
  const muted = isAqua ? (isDark ? '#9abbb8' : '#52716f') : isDark ? '#9ca3af' : '#6b7280';
  const safeName = name.trim() || 'Workspace Member';
  const truncatedName = truncate(safeName, 25);
  const displayName = escapeXml(truncatedName);
  const estimatedNameWidth = Math.min(
    800,
    Array.from(truncatedName).reduce((width, character) => {
      if (/[ilI1.,' ]/.test(character)) return width + 18;
      if (/[MW@]/.test(character)) return width + 52;
      return width + 34;
    }, 0)
  );
  const nameCenterX = isVerified ? 484 : 512;
  const verifiedBadgeX = 518 + estimatedNameWidth / 2;
  const displayRole = escapeXml(truncate(role || 'Member', 28));
  const displayEmail = escapeXml(truncate(email.trim(), 34));
  const displayBio = escapeXml(truncate(bio || 'A member of the ProjectFlow workspace', 58));
  const displayPhone = escapeXml(truncate(phone.trim(), 34));
  const displayLocation = escapeXml(truncate(location.trim(), 36));
  const displayWebsite = escapeXml(truncate(website.trim().replace(/^https?:\/\//i, ''), 36));
  const portfolioUrl = normalizePortfolioUrl(website);
  const initials = escapeXml(
    safeName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || '')
      .join('')
      .toUpperCase()
  );
  const contactDetails = [
    {
      type: 'email',
      value: displayEmail,
      icon: '<rect x="2" y="4" width="24" height="18" rx="3"/><path d="m3 6 11 9 11-9"/>',
    },
    {
      type: 'phone',
      value: displayPhone,
      icon: '<path d="M7 3h4l2 5-2.5 2a16 16 0 0 0 6 6l2-2.5 5 2v4c0 1-1 2-2 2C11 20 4 13 3 5c0-1 1-2 2-2z"/>',
    },
    {
      type: 'location',
      value: displayLocation,
      icon: '<path d="M14 26s8-7 8-14a8 8 0 1 0-16 0c0 7 8 14 8 14z"/><circle cx="14" cy="12" r="2.5"/>',
    },
    {
      type: 'website',
      value: displayWebsite,
      icon: '<circle cx="14" cy="14" r="10"/><path d="M4 14h20M14 4a16 16 0 0 1 0 20M14 4a16 16 0 0 0 0 20"/>',
    },
  ].filter(({ value }) => value);
  const contactLines = contactDetails
    .map(
      ({ type, value, icon }, index) => {
        const y = 930 + index * 58;
        return `<g data-contact="${type}"><g transform="translate(220 ${y - 23})" fill="none" stroke="${muted}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${icon}</g><text x="265" y="${y}" fill="${muted}" font-family="Arial,sans-serif" font-size="28">${value}</text></g>`;
      }
    )
    .join('');
  const frontImage = toSvgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1440" viewBox="0 0 1024 1440">
      <path d="M0 0h1024v34H0z" fill="${accent}"/>
      <circle cx="512" cy="305" r="142" fill="${accent}" opacity=".14"/>
      <circle cx="512" cy="305" r="120" fill="${accent}"/>
      <text x="512" y="340" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="100" font-weight="700">${initials}</text>
      <text x="512" y="125" text-anchor="middle" fill="${muted}" font-family="Arial,sans-serif" font-size="30" font-weight="700" letter-spacing="8">PROJECTFLOW</text>
      <text x="${nameCenterX}" y="535" text-anchor="middle" fill="${foreground}" font-family="Arial,sans-serif" font-size="62" font-weight="700">${displayName}</text>
      ${isVerified ? `<svg data-verified-badge="true" x="${verifiedBadgeX - 23}" y="491" width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/></svg>` : ''}
      <rect x="162" y="555" width="700" height="58" rx="29" fill="${accent}" fill-opacity=".12" stroke="${accent}" stroke-width="2"/>
      <text x="512" y="593" text-anchor="middle" fill="${foreground}" font-family="Arial,sans-serif" font-size="27" font-weight="700" letter-spacing="2">${displayRole}${isSuperAdmin ? ' · ROOT ADMIN' : ''}</text>
      <path d="M145 690h734" stroke="${accent}" stroke-opacity=".35" stroke-width="3"/>
      <text x="512" y="745" text-anchor="middle" fill="${foreground}" font-family="Arial,sans-serif" font-size="32" font-weight="700">COMPLETED  ${completedTasks}     ·     IN FLIGHT  ${activeTasks}</text>
      <text x="512" y="815" text-anchor="middle" fill="${muted}" font-family="Arial,sans-serif" font-size="29" font-style="italic">${displayBio}</text>
      ${contactLines}
      <circle cx="390" cy="1265" r="9" fill="#10b981"/>
      <text x="420" y="1273" fill="${muted}" font-family="Arial,sans-serif" font-size="24" font-weight="700" letter-spacing="2">ACTIVE IN WORKSPACE</text>
      <text x="512" y="1350" text-anchor="middle" fill="${accent}" font-family="Arial,sans-serif" font-size="26" font-weight="700" letter-spacing="6">WORKSPACE ID</text>
    </svg>
  `);

  useEffect(() => {
    let active = true;
    setPortfolioQr(null);
    if (!portfolioUrl) return () => {
      active = false;
    };

    void toQrSvg(portfolioUrl, {
      type: 'svg',
      errorCorrectionLevel: 'H',
      margin: 4,
      width: 640,
      color: { dark: '#111827ff', light: '#ffffffff' },
    })
      .then((svg) => {
        if (active) setPortfolioQr(toSvgDataUrl(addPortfolioQrLabel(svg)));
      })
      .catch((error: unknown) => {
        if (active) console.error('Unable to generate the portfolio QR code.', error);
      });

    return () => {
      active = false;
    };
  }, [portfolioUrl]);

  return (
    <div
      className="relative h-[640px] w-full overflow-hidden bg-transparent"
      role="group"
      aria-label={`Interactive profile card for ${name || 'Workspace Member'}`}
    >
      <Suspense
        fallback={<div className="h-full w-full animate-pulse bg-card" aria-label="Loading card" />}
      >
        <Lanyard
          frontImage={frontImage}
          backImage={portfolioQr || projectFlowLogo}
          backBadgeImage={portfolioQr ? projectFlowLogo : undefined}
          avatarImage={avatar}
          cardColor={surface}
          cardOpacity={0.78}
          strapColor={accent}
          imageFit="contain"
          orientation="portrait"
          finish="glossy"
          size={0.74}
          strapLength={0.4}
          cornerRadius={0.35}
          interactive
          intro
        />
      </Suspense>
      <span className="sr-only">Drag the card to spin it, or click to flip it.</span>
    </div>
  );
}
