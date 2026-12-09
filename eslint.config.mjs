import js from '@eslint/js';

const gjs = {
  ARGV: 'readonly',
  imports: 'readonly',
  log: 'readonly',
  logError: 'readonly',
  print: 'readonly',
  printerr: 'readonly',
  console: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  TextEncoder: 'readonly',
  TextDecoder: 'readonly',
};

export default [
  { ignores: ['build/', '_*.js', '**/x_*'] },
  js.configs.recommended,
  {
    languageOptions: {
      sourceType: 'module',
      globals: { ...gjs, global: 'readonly' },
    },
  },
  {
    files: ['lint/**/*.mjs'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly' } },
  },
];
