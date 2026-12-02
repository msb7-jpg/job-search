import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import boundaries from 'eslint-plugin-boundaries';
import jsdoc from 'eslint-plugin-jsdoc';
import reactHooks from 'eslint-plugin-react-hooks';
import tsdoc from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';
import noUntypedStringComparison from '../packages/eslint-plugin-no-untyped-string-comparison/src/index.ts';
import componentExports from '../packages/eslint-plugin-component-exports/src/index.ts';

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
      { type: 'services', pattern: 'src/services/*' },
      { type: 'api', pattern: 'src/api/*' },
      { type: 'state', pattern: 'src/state/*' },
      { type: 'lib', pattern: 'src/lib/*' },
      { type: 'components', pattern: 'src/components/*' },
      { type: 'features', pattern: 'src/features/*' },
    ],
  },
  rules: {
    ...reactHooks.configs.recommended.rules,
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
          {
            name: '@/services/client',
            message: 'Use a domain service function in src/services/ instead of calling apiFetch/buildApiUrl directly.',
          },
          {
            name: '@/services/sse',
            message: 'Use a domain service function in src/services/ instead of calling readSseStream directly.',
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
    'boundaries/dependencies': [
      'error',
      {
        default: 'allow',
        policies: [
          {
            from: { element: { type: 'components' } },
            disallow: { to: { element: { type: 'features' } } },
            message: 'Shared components must not import feature modules.',
          },
          {
            from: { element: { type: ['services', 'api', 'state', 'lib'] } },
            disallow: { to: { element: { type: ['components', 'features'] } } },
            message: 'Services/API/state/lib layers must not import UI components or features.',
          },
          {
            from: { element: { type: 'services' } },
            disallow: { to: { element: { type: 'state' } } },
            message: 'Services must remain pure transport functions and not import UI state.',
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
          {
            name: '@/services/client',
            message: 'Use a domain service function in src/services/ instead of calling apiFetch/buildApiUrl directly.',
          },
          {
            name: '@/services/sse',
            message: 'Use a domain service function in src/services/ instead of calling readSseStream directly.',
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

const componentExportsConfig = {
  files: [
    'src/components/*.tsx',
    'src/features/**/components/*.tsx',
    'src/features/**/*Page.tsx',
    'src/features/**/ReviewStudioModal.tsx',
    'src/App.tsx',
  ],
  plugins: {
    'component-exports': componentExports,
  },
  rules: {
    'component-exports/only-component-and-props': 'error',
  },
};

const servicesConfig = {
  files: ['src/services/**/*.ts'],
  rules: {
    'no-restricted-imports': 'off',
  },
};

const nonUiDocsConfig = {
  files: ['src/services/**/*.ts', 'src/api/**/*.ts', 'src/state/**/*.ts', 'src/lib/**/*.ts', 'src/**/hooks/*.ts'],
  rules: {
    'jsdoc/require-param': 'error',
    'jsdoc/require-param-description': 'error',
    'jsdoc/require-returns': 'error',
    'jsdoc/require-returns-description': 'error',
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
  servicesConfig,
  nonUiDocsConfig,
  componentExportsConfig,
  uiComponentsOverridesConfig,
]);
