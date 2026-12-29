/**
 * ESLint flat config — Next.js (TypeScript)
 * For: nextjs-app, nextjs-landing
 *
 * Dev dependencies:
 *   eslint @eslint/js globals typescript-eslint
 *   eslint-plugin-react eslint-plugin-react-hooks
 *   @next/eslint-plugin-next
 *   eslint-plugin-prettier eslint-config-prettier
 *   eslint-plugin-simple-import-sort
 *   prettier
 */
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import nextPlugin from '@next/eslint-plugin-next';
import tseslint from 'typescript-eslint';
import { globalIgnores } from 'eslint/config';
import prettier from 'eslint-plugin-prettier';
import prettierConfig from 'eslint-config-prettier';
import simpleImportSort from 'eslint-plugin-simple-import-sort';

export default tseslint.config([
  globalIgnores([
    '.next',
    'out',
    'next-env.d.ts',
    'src/shared/ui/button.tsx',
    'src/shared/ui/checkbox.tsx',
    'src/shared/ui/dialog.tsx',
    'src/shared/ui/input.tsx',
    'src/shared/ui/label.tsx',
    'src/shared/ui/select.tsx',
    'src/shared/ui/separator.tsx',
    'src/shared/ui/textarea.tsx',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      prettierConfig,
      react.configs.flat['jsx-runtime'],
    ],
    languageOptions: {
      ecmaVersion: 2024,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      'simple-import-sort': simpleImportSort,
      'react-hooks': reactHooks,
      '@next/next': nextPlugin,
      prettier,
    },
    rules: {
      // React
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',

      // Next.js
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,

      // TypeScript
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],

      // Import sorting
      'simple-import-sort/imports': [
        'error',
        {
          groups: [
            // React, Next.js & external packages
            ['^react', '^next', '^@?\\w'],
            // Path aliases (~/ or @/)
            ['^[~@]/'],
            // Side-effect imports
            ['^\\u0000'],
            // Relative imports
            ['^\\.\\.(?!/?$)', '^\\.\\./?$'],
            ['^\\./(?=.*/)(?!/?$)', '^\\.(?!/?$)', '^\\./?$'],
            // Styles
            ['^.+\\.?(css|scss)$'],
          ],
        },
      ],
      'simple-import-sort/exports': 'error',

      // Prettier
      'prettier/prettier': 'error',
    },
  },
]);
