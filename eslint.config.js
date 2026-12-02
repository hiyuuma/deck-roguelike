import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // 8.3: コア内で Math.random を使わない。8.5: core から ui を参照しない
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'コアでは決定的乱数（core/rng）を使う' }],
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/ui/**', '../ui/*', '../../ui/*'], message: 'core から ui を参照しない' }] }],
    },
  },
);
