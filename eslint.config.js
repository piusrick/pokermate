import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', 'docs/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      // noUncheckedIndexedAccess is on, so `!` after an index we have checked is expected.
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // Rule 4 in CLAUDE.md: logic packages stay free of UI, browser, server and storage code.
    files: ['packages/*/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-*', 'react/*'], message: 'packages/ must not import React.' },
            { group: ['dexie', 'dexie/*'], message: 'packages/ must not import storage code.' },
            {
              group: ['node:*', 'ws', 'socket.io*'],
              message: 'packages/ must not import server code.',
            },
            {
              group: ['@pokermate/web', '@pokermate/server'],
              message: 'packages/ must not import apps.',
            },
          ],
        },
      ],
    },
  },
  prettier,
);
