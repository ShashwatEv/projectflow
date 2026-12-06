import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Team from '../Team';

const { mockFrom, mockNavigate } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockNavigate: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../lib/supabaseClient', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    channel: () => {
      const channel = {
        on: () => channel,
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'current-user' } }),
}));

vi.mock('../../../context/WorkspaceContext', () => ({
  ALL_TEAMS_SCOPE: 'all-teams',
  useWorkspace: () => ({
    selectedTeamId: 'all-teams',
    canViewAllTeams: true,
    activeTeam: null,
    teams: [],
  }),
}));

vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

vi.mock('../../../lib/useAccentTheme', () => ({
  useAccentTheme: () => ({
    bgSubtle: 'bg-indigo-50',
    textAccent: 'text-indigo-600',
    borderAccent: 'border-indigo-500',
    btnPrimary: 'bg-indigo-600 text-white',
  }),
}));

vi.mock('../../hooks/useOnlineUsers', () => ({
  useOnlineUsers: () => new Set(['member-1']),
}));

vi.mock('../../components/AvatarWithFrame', () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
  AVATAR_FRAMES: [{ id: 'blue-sparkles' }],
}));

vi.mock('../../components/ProjectInviteModal', () => ({
  default: () => null,
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const member = {
  id: 'member-1',
  name: 'Ada Example',
  email: 'ada@example.com',
  role: 'Developer',
  avatar: '/ada.png',
  bio: 'Builds reliable software.',
  location: 'Toronto',
  is_verified: true,
};

describe('Team directory cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.mockImplementation((table: string) => {
      if (table === 'user_profiles') {
        return {
          select: () => ({
            order: () => Promise.resolve({ data: [member], error: null }),
          }),
        };
      }

      return {
        select: () => Promise.resolve({ data: [], error: null }),
      };
    });
  });

  it('opens the profile popup when the card is clicked or keyboard-activated', async () => {
    render(<Team />);
    const card = await screen.findByRole('button', { name: "Open Ada Example's profile" });

    fireEvent.click(card);
    expect(screen.getByRole('dialog', { name: 'Ada Example profile details' })).toBeInTheDocument();

    fireEvent.keyDown(card, { key: 'Escape' });
    fireEvent.keyDown(card, { key: ' ' });
    expect(screen.getByRole('dialog', { name: 'Ada Example profile details' })).toBeInTheDocument();
  });

  it('keeps the options menu independent from opening the profile popup', async () => {
    render(<Team />);
    await screen.findByRole('button', { name: "Open Ada Example's profile" });

    fireEvent.click(screen.getByRole('button', { name: 'Member options for Ada Example' }));
    fireEvent.click(screen.getByRole('button', { name: 'View Profile' }));

    expect(mockNavigate).toHaveBeenCalledWith('/profile/member-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
