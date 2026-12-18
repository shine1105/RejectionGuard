import tseslint from 'typescript-eslint';

export default [
  {
    ignores: [
      '**/dist/**',
      'apps/web/public/local-runtime/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  ...tseslint.configs.recommended,
];
