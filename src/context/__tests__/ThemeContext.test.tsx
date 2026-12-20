import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '../ThemeContext';
import AppearanceSettings from '../../app/pages/settings/AppearanceSettings';

function ThemeModeProbe() {
  const {
    theme,
    themeMode,
    reduceMotion,
    setTheme,
    setThemeMode,
    showAquaPond,
    setShowAquaPond,
  } = useTheme();
  return (
    <div>
      <span>{themeMode}</span>
      <span>{theme}</span>
      <span>{String(reduceMotion)}</span>
      <span data-testid="pond-enabled">{String(showAquaPond)}</span>
      <button type="button" onClick={() => setTheme('light')}>
        Switch to light
      </button>
      <button type="button" onClick={() => setThemeMode('light')}>
        Use standard light
      </button>
      <button type="button" onClick={() => setThemeMode('sky-light')}>
        Use Sky Light
      </button>
      <button type="button" onClick={() => setShowAquaPond(false)}>
        Disable pond
      </button>
    </div>
  );
}

describe('ThemeProvider Aqua modes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(localStorage.getItem).mockImplementation((key) =>
      key === 'pf_theme_mode' ? 'aqua-dark' : null
    );
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.themeMode;
  });

  it('defaults to Sky Light with reduced motion disabled when no theme is saved', async () => {
    vi.mocked(localStorage.getItem).mockReturnValue(null);

    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('sky-light');
      expect(document.documentElement).not.toHaveClass('dark');
    });
    expect(screen.getByText('false')).toBeInTheDocument();
    expect(screen.getByTestId('pond-enabled')).toHaveTextContent('true');
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_reduce_motion', 'false');
  });

  it('persists the Aqua pond background preference', async () => {
    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Disable pond' }));

    expect(screen.getByTestId('pond-enabled')).toHaveTextContent('false');
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_aqua_pond_enabled', 'false');
  });

  it('respects a previously saved disabled pond preference', () => {
    vi.mocked(localStorage.getItem).mockImplementation((key) =>
      key === 'pf_theme_mode'
        ? 'aqua-dark'
        : key === 'pf_aqua_pond_enabled'
          ? 'false'
          : null
    );

    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('pond-enabled')).toHaveTextContent('false');
  });

  it.each([
    ['light', 'aqua-dark'],
    ['dark', 'aqua-dark'],
  ] as const)('migrates a saved %s theme to %s once', async (storedMode, migratedMode) => {
    vi.mocked(localStorage.getItem).mockImplementation((key) =>
      key === 'pf_theme_mode' ? storedMode : null
    );

    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    expect(await screen.findByText(migratedMode)).toBeInTheDocument();
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', migratedMode);
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode_aqua_migrated', 'true');
  });

  it('migrates a previously saved Aqua Light preference to Aqua Dark', async () => {
    vi.mocked(localStorage.getItem).mockImplementation((key) =>
      key === 'pf_theme_mode'
        ? 'aqua-light'
        : key === 'pf_theme_mode_aqua_migrated'
          ? 'true'
          : null
    );

    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('aqua-dark');
      expect(document.documentElement).toHaveClass('dark');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', 'aqua-dark');
  });

  it('keeps a standard theme when the user explicitly selects it after migration', async () => {
    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Use standard light' }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-theme-mode', 'light');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', 'light');
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode_aqua_migrated', 'true');
  });

  it('resolves Sky Light to the light color scheme', async () => {
    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Use Sky Light' }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-theme-mode', 'sky-light');
      expect(document.documentElement).not.toHaveClass('dark');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', 'sky-light');
  });

  it('switches from Aqua Dark to standard Light when the header toggles', async () => {
    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('aqua-dark');
      expect(document.documentElement).toHaveClass('dark');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Switch to light' }));

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('light');
      expect(document.documentElement).not.toHaveClass('dark');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', 'light');
  });

  it('offers Sky Light and Aqua Dark without the removed Aqua Light option', async () => {
    render(
      <ThemeProvider>
        <AppearanceSettings />
      </ThemeProvider>
    );

    expect(screen.queryByRole('button', { name: /Aqua Light/ })).not.toBeInTheDocument();
    const skyLightButton = screen.getByRole('button', { name: /Sky Light/ });
    fireEvent.click(skyLightButton);

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('sky-light');
      expect(document.documentElement).not.toHaveClass('dark');
      expect(skyLightButton).toHaveAttribute('aria-pressed', 'true');
    });

    const aquaDarkButton = screen.getByRole('button', { name: /Aqua Dark/ });
    fireEvent.click(aquaDarkButton);

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('aqua-dark');
      expect(document.documentElement).toHaveClass('dark');
      expect(aquaDarkButton).toHaveAttribute('aria-pressed', 'true');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', 'aqua-dark');
  });

  it('lets Appearance Settings disable the animated background', async () => {
    render(
      <ThemeProvider>
        <AppearanceSettings />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Toggle animated background' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Toggle animated background' })).toHaveAttribute(
        'aria-pressed',
        'false'
      );
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_aqua_pond_enabled', 'false');
  });
});
