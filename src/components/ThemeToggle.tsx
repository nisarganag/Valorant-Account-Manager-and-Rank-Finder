import React from 'react';
import styled from 'styled-components';
import { useTheme } from '../contexts/useTheme';

const ThemeButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 34px;
  height: 34px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: ${props => props.theme.colors.text.secondary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: ${props => props.theme.effects.transition};

  svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &:hover {
    border-color: ${props => props.theme.colors.border};
    background: ${props => props.theme.colors.background};
    color: ${props => props.theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${props => props.theme.colors.primary};
    outline-offset: 2px;
  }
`;

interface ThemeToggleProps {
  showLabel?: boolean;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ showLabel = true }) => {
  const { themeMode, toggleTheme } = useTheme();
  const isDark = themeMode === 'dark';
  const targetMode = isDark ? 'light' : 'dark';

  return (
    <ThemeButton
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${targetMode} mode`}
      title={`Switch to ${targetMode} mode`}
    >
      {isDark ? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.2 15.4A8.3 8.3 0 0 1 8.6 3.8 8.7 8.7 0 1 0 20.2 15.4Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </svg>
      )}
      {showLabel && <span>{isDark ? 'Dark' : 'Light'}</span>}
    </ThemeButton>
  );
};
