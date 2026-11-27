import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import boundaries from 'eslint-plugin-boundaries';
import jsdoc from 'eslint-plugin-jsdoc';
import reactHooks from 'eslint-plugin-react-hooks';
import tsdoc from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';
import noUntypedStringComparison from '../packages/eslint-plugin-no-untyped-string-comparison/src/index.ts';

const ignoresConfig = {
  ignores: ['dist', 'src/api/openapi.d.ts'],
};

const disabledRulesConfig = {
  rules: {
    'react-hooks/immutability': 'off',
    '@typescript-eslint/no-unused-vars': 'off',
  },
};

const baseConfig = {
  languageOptions: {
    parserOptions: {
      projectService: true,
      tsconfigRootDir: import.meta.dirname,
    },
  },
  plugins: {
    'react-hooks': reactHooks,
    boundaries,
    jsdoc,
    tsdoc,
    'no-untyped-string-comparison': noUntypedStringComparison,
  },
  settings: {
    'boundaries/elements': [
      { type: 'api', pattern: 'src/api/*' },
      { type: 'state', pattern: 'src/state/*' },
      { type: 'lib', pattern: 'src/lib/*' },
      { type: 'components', pattern: 'src/components/*' },
      { type: 'features', pattern: 'src/features/*' },
    ],
  },
  rules: {
    ...reactHooks.configs.recommended.rules,
    'quotes': ['error', 'single', { avoidEscape: true }],
    'arrow-parens': ['error', 'as-needed'],
    '@typescript-eslint/no-explicit-any': 'error',
    'id-length': ['error', { min: 2 }],
    'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
    'tsdoc/syntax': 'error',
    'jsdoc/require-description': 'error',
    'jsdoc/require-jsdoc': [
      'error',
      {
        publicOnly: false,
        require: {
          FunctionDeclaration: true,
          MethodDefinition: true,
        },
        contexts: [
          'TSInterfaceDeclaration',
          'TSTypeAliasDeclaration',
          'TSInterfaceDeclaration > TSInterfaceBody > TSPropertySignature',
        ],
      },
    ],
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'react',
            importNames: ['useState', 'useMemo', 'useEffect', 'useRef', 'useCallback'],
            message:
              "Use useSignal / useComputed from '@preact/signals-react'. Classic lifecycle hooks (useEffect/useRef) are only allowed inside src/**/hooks/*.ts.",
          },
          {
            name: '@preact/signals-react/runtime',
            message: 'useSignals() is unnecessary with @preact/signals-react-transform.',
          },
        ],
      },
    ],
    'no-untyped-string-comparison/no-untyped-string-comparison': [
      'error',
      {
        disallowAny: true,
        disallowUnknown: false,
        allowEmptyString: true,
      },
    ],
    'boundaries/element-types': [
      'error',
      {
        default: 'allow',
        rules: [
          {
            from: ['components'],
            disallow: ['features'],
            message: 'Shared components must not import feature modules.',
          },
          {
            from: ['api', 'state', 'lib'],
            disallow: ['components', 'features'],
            message: 'API/state/lib layers must not import UI components or features.',
          },
        ],
      },
    ],
  },
};

const pagesAndModalsConfig = {
  files: ['src/features/**/*Page.tsx', 'src/features/**/ReviewStudioModal.tsx', 'src/App.tsx'],
  rules: {
    'max-lines': ['error', { max: 120, skipBlankLines: true, skipComments: true }],
  },
};

const hooksConfig = {
  files: ['src/**/hooks/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'react',
            importNames: ['useState', 'useMemo'],
            message:
              "Use useSignal / useComputed from '@preact/signals-react' instead of useState / useMemo.",
          },
          {
            name: '@preact/signals-react/runtime',
            message: 'useSignals() is unnecessary with @preact/signals-react-transform.',
          },
        ],
      },
    ],
  },
};

const uiComponentsOverridesConfig = {
  files: ['src/components/ui/**'],
  rules: {
    'jsdoc/require-jsdoc': 'off',
    'jsdoc/require-description': 'off',
    'tsdoc/syntax': 'off',
    'id-length': 'off',
    'no-restricted-imports': 'off',
  },
};

export default defineConfig([
  ignoresConfig,
  js.configs.recommended,
  ...tseslint.configs.recommended,
  baseConfig,
  disabledRulesConfig,
  pagesAndModalsConfig,
  hooksConfig,
  uiComponentsOverridesConfig,
]);
