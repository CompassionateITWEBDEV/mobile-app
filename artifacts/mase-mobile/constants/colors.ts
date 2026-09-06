/**
 * Semantic design tokens for the mobile app.
 *
 * These tokens mirror the naming conventions used in web artifacts (index.css)
 * so that multi-artifact projects share a cohesive visual identity.
 *
 * Replace the placeholder values below with values that match the project's
 * brand. If a sibling web artifact exists, read its index.css and convert the
 * HSL values to hex so both artifacts use the same palette.
 *
 * To add dark mode, add a `dark` key with the same token names.
 * The useColors() hook will automatically pick it up.
 */

const colors = {
  light: {
    text: '#112c38',
    tint: '#087f8c',

    background: '#f5faf9',
    foreground: '#112c38',

    card: '#ffffff',
    cardForeground: '#112c38',

    primary: '#087f8c',
    primaryForeground: '#ffffff',

    secondary: '#e4f2ef',
    secondaryForeground: '#15515b',

    muted: '#edf4f2',
    mutedForeground: '#648087',

    accent: '#d7f0ea',
    accentForeground: '#087f8c',

    destructive: '#c95c55',
    destructiveForeground: '#ffffff',

    border: '#d8e7e4',
    input: '#c4d9d5',

    success: '#34856c',
    warning: '#b9803d',
    navy: '#163b4a',
    coral: '#d47d6d',
  },

  dark: {
    text: '#edf8f6',
    tint: '#79d2c2',
    background: '#102a33',
    foreground: '#edf8f6',
    card: '#173a43',
    cardForeground: '#edf8f6',
    primary: '#79d2c2',
    primaryForeground: '#102a33',
    secondary: '#214952',
    secondaryForeground: '#d8f3ed',
    muted: '#1b3a43',
    mutedForeground: '#a0c1bc',
    accent: '#235a5e',
    accentForeground: '#b4eee0',
    destructive: '#ed8c81',
    destructiveForeground: '#2f1111',
    border: '#2a545b',
    input: '#42666a',
    success: '#75c7a8',
    warning: '#e2ac62',
    navy: '#0d2029',
    coral: '#edaa99',
  },

  radius: 18,
};

export default colors;
