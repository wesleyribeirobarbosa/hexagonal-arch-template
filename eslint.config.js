import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  prettier,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  // The core must not reach into adapters: dependencies point inward.
  {
    files: ['src/domain/**/*.ts', 'src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/adapters/**', '**/config/**', '**/container*'],
              message: 'The core must not depend on adapters or wiring.',
            },
            { group: ['fastify*', 'mongodb', 'pino*', 'zod'], message: 'Keep frameworks and drivers out of the core.' },
          ],
        },
      ],
    },
  },
);
