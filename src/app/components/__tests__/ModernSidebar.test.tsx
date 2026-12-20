import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ModernSidebar } from '../ModernSidebar';

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('../../../lib/supabaseClient', () => ({
  supabase: {},
}));

vi.mock('../GettingStartedWidget', () => ({
  default: () => null,
}));

describe('ModernSidebar mobile drawer', () => {
  it('closes the mobile drawer when Escape is pressed', () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <ModernSidebar isOpen isMobileMenuOpen onClose={onClose} />
      </MemoryRouter>
    );

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledOnce();
  });
});
