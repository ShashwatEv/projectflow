import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ThreeDSwitch } from '../ThreeDSwitch';

describe('ThreeDSwitch', () => {
  it('toggles state and calls onChange when clicked', () => {
    const handleChange = vi.fn();
    render(
      <ThreeDSwitch
        label="Test Switch"
        checked={false}
        onChange={handleChange}
        color="blue"
      />
    );

    const input = screen.getByRole('checkbox', { name: /test switch/i });
    expect(input).not.toBeChecked();

    fireEvent.click(input);
    expect(handleChange).toHaveBeenCalledWith(true);
  });
});