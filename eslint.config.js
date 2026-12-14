import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'dist-live/', 'node_modules/', 'android/', 'store/', 'build/', '.claude/', 'public/minyan/'] },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
];
