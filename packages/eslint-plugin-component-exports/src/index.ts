import type { TSESLint } from '@typescript-eslint/utils';
import { onlyComponentAndProps } from './rule.ts';

export { onlyComponentAndProps };

/**
 * Local ESLint plugin enforcing that React component files only export
 * their React component(s) and matching `<ComponentName>Props` interfaces.
 */
const plugin = {
  meta: {
    name: 'eslint-plugin-component-exports',
    version: '0.1.0',
  },
  rules: {
    'only-component-and-props': onlyComponentAndProps,
  },
} satisfies TSESLint.FlatConfig.Plugin;

export default plugin;
