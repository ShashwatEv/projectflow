import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import Downloads from '../Downloads';

describe('Downloads', () => {
  it('links to the published Android APK and Windows installer', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <Downloads />
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(
      screen.getByRole('link', { name: 'Download Android APK' }).getAttribute('href')
    ).toBe('https://github.com/ShashwatEv/projectflow/releases/download/Projectflow/ProjectFlow.apk');
    expect(screen.getByRole('link', { name: 'Download for Windows' }).getAttribute('href')).toBe(
      'https://github.com/ShashwatEv/projectflow/releases/download/Projectflow/ProjectFlow-Desktop-Setup.exe'
    );
    expect(screen.getByRole('link', { name: /browse releases/i })).toHaveAttribute(
      'href',
      'https://github.com/ShashwatEv/projectflow/releases'
    );
  });
});
