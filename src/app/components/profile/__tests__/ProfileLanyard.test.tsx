import { render, screen, waitFor } from '@testing-library/react';
import type { AccentColor, ThemeMode } from '../../../../context/ThemeContext';
import ProfileLanyard from '../ProfileLanyard';

const themeState = vi.hoisted(() => ({
  value: {
    theme: 'light' as 'light' | 'dark',
    themeMode: 'aqua-light' as ThemeMode,
    accentColor: 'emerald' as AccentColor,
  },
}));

vi.mock('../../../../context/ThemeContext', () => ({
  useTheme: () => themeState.value,
}));

vi.mock('qrcode', () => ({
  toString: vi.fn((value: string) =>
    Promise.resolve(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21"><text>${value}</text></svg>`
    )
  ),
}));

vi.mock('../Lanyard', () => ({
  default: ({
    frontImage,
    backImage,
    backBadgeImage,
    avatarImage,
    cardColor,
    cardOpacity,
    strapColor,
  }: {
    frontImage: string;
    backImage: string;
    backBadgeImage?: string;
    avatarImage: string;
    cardColor: string;
    cardOpacity: number;
    strapColor: string;
  }) => (
    <div
      data-testid="lanyard"
      data-front-image={frontImage}
      data-back-image={backImage}
      data-back-badge-image={backBadgeImage}
      data-avatar-image={avatarImage}
      data-card-color={cardColor}
      data-card-opacity={cardOpacity}
      data-strap-color={strapColor}
    />
  ),
}));

describe('ProfileLanyard', () => {
  beforeEach(() => {
    themeState.value = {
      theme: 'light',
      themeMode: 'aqua-light',
      accentColor: 'emerald',
    };
  });

  it('renders profile data on the card and applies the active theme and accent', async () => {
    render(
      <ProfileLanyard
        name="Ada & <Co>"
        role="Engineer"
        email="ada@example.com"
        phone="+1 555 123 4567"
        location="New York"
        website="ada.example.com"
        bio="Builds useful tools"
        avatar="/profile.jpg"
        isVerified
        isSuperAdmin
        completedTasks={2}
        activeTasks={3}
      />
    );

    const card = await screen.findByTestId('lanyard');
    const dataUrl = card.getAttribute('data-front-image');
    const svg = decodeURIComponent(dataUrl?.split(',')[1] || '');
    expect(svg).toContain('Ada &amp; &lt;Co&gt;');
    expect(svg).toContain('ada@example.com');
    expect(svg).toContain('+1 555 123 4567');
    expect(svg).toContain('New York');
    expect(svg).toContain('ada.example.com');
    expect(svg).toContain('COMPLETED  2     ·     IN FLIGHT  3');
    expect(svg).toContain('data-verified-badge="true"');
    expect(svg).toContain('stroke="#3b82f6"');
    expect(svg).toContain('d="m9 12 2 2 4-4"');
    expect(svg).not.toContain('VERIFIED WORKSPACE MEMBER');
    expect(svg).toContain('ROOT ADMIN');
    expect(svg).toContain('data-contact="email"');
    expect(svg).toContain('data-contact="phone"');
    expect(svg).toContain('data-contact="location"');
    expect(svg).toContain('data-contact="website"');
    expect(card).toHaveAttribute('data-avatar-image', '/profile.jpg');
    await waitFor(() => {
      const backImage = card.getAttribute('data-back-image');
      expect(backImage).not.toBeNull();
      const backSvg = decodeURIComponent(backImage?.split(',')[1] || '');
      expect(backSvg).toContain('SCAN TO VIEW PORTFOLIO');
      expect(backSvg).toContain('https://ada.example.com/');
      expect(card.getAttribute('data-back-badge-image')).toBeTruthy();
    });
    expect(card).toHaveAttribute('data-card-color', '#f5fffd');
    expect(card).toHaveAttribute('data-card-opacity', '0.78');
    expect(card).toHaveAttribute('data-strap-color', '#10b981');
  });

  it('uses the dark surface when the active theme is dark', async () => {
    themeState.value = {
      theme: 'dark',
      themeMode: 'aqua-dark',
      accentColor: 'indigo',
    };

    render(
      <ProfileLanyard
        name="Ada"
        role="Member"
        email=""
        phone=""
        location=""
        website=""
        bio=""
        avatar=""
        isVerified={false}
        isSuperAdmin={false}
        completedTasks={0}
        activeTasks={0}
      />
    );

    const card = await screen.findByTestId('lanyard');
    expect(card).toHaveAttribute('data-card-color', '#0c2e35');
    const frontImage = card.getAttribute('data-front-image');
    const svg = decodeURIComponent(frontImage?.split(',')[1] || '');
    expect(svg).not.toContain('data-contact=');
    expect(svg).not.toContain('data-verified-badge=');
  });
});
