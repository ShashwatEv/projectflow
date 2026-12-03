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

  it('defaults to Aqua Dark with reduced motion disabled', async () => {
    vi.mocked(localStorage.getItem).mockReturnValue(null);

    render(
      <ThemeProvider>
        <ThemeModeProbe />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('aqua-dark');
      expect(document.documentElement).toHaveClass('dark');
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
    ['light', 'aqua-light'],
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

  it('keeps the Aqua palette when the header toggles from dark to light', async () => {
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
      expect(screen.getByText('aqua-light')).toBeInTheDocument();
      expect(document.documentElement.dataset.themeMode).toBe('aqua-light');
      expect(document.documentElement).not.toHaveClass('dark');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', 'aqua-light');
  });

  it('lets Appearance Settings select and persist Aqua Light', async () => {
    render(
      <ThemeProvider>
        <AppearanceSettings />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /Aqua Light/ }));

    await waitFor(() => {
      expect(document.documentElement.dataset.themeMode).toBe('aqua-light');
      expect(document.documentElement).not.toHaveClass('dark');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_theme_mode', 'aqua-light');
  });

  it('lets Appearance Settings disable the Aqua pond background', async () => {
    render(
      <ThemeProvider>
        <AppearanceSettings />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Toggle Aqua pond background' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Toggle Aqua pond background' })).toHaveAttribute(
        'aria-pressed',
        'false'
      );
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('pf_aqua_pond_enabled', 'false');
  });
});
