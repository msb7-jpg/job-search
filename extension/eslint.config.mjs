import { createRequire } from 'node:module';

const webRequire = createRequire(new URL('../web/package.json', import.meta.url));
const js = webRequire('@eslint/js');
const jsdoc = webRequire('eslint-plugin-jsdoc');

export default [
  {
    ignores: ['dist/**'],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'src/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        chrome: 'readonly',
        document: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        window: 'readonly',
      },
    },
    plugins: {
      jsdoc,
    },
    rules: {
      'id-length': ['error', { min: 2 }],
      'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      'jsdoc/require-description': 'error',
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: false,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
          },
        },
      ],
    },
  },
];
