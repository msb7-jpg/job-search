import { describe, expect, test } from 'bun:test';
import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import plugin from '../src/index.ts';

function lintComponent(code: string, filename = 'MyCard.tsx'): Linter.LintMessage[] {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(
    code,
    [
      {
        files: ['**/*.tsx'],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: {
            ecmaFeatures: { jsx: true },
          },
        },
        plugins: {
          'component-exports': plugin,
        },
        rules: {
          'component-exports/only-component-and-props': 'error',
        },
      },
    ],
    filename
  );
}

describe('component-exports/only-component-and-props', () => {
  test('allows single component and its <ComponentName>Props interface', () => {
    const messages = lintComponent(`
      export interface MyCardProps {
        title: string;
      }
      export function MyCard({ title }: MyCardProps) {
        return <div>{title}</div>;
      }
    `);
    expect(messages).toHaveLength(0);
  });

  test('allows multiple React components and their matching *Props interfaces', () => {
    const messages = lintComponent(
      `
      export interface FirstSectionProps { label: string; }
      export function FirstSection({ label }: FirstSectionProps) {
        return <section>{label}</section>;
      }
      export function SecondSection() {
        return <section>Second</section>;
      }
    `,
      'RunDetailsSections.tsx'
    );
    expect(messages).toHaveLength(0);
  });

  test('allows React class components like ErrorBoundary and ErrorBoundaryProps', () => {
    const messages = lintComponent(
      `
      import { Component } from 'react';
      export interface ErrorBoundaryProps { children: unknown; }
      export class ErrorBoundary extends Component<ErrorBoundaryProps> {
        render() { return this.props.children; }
      }
    `,
      'ErrorBoundary.tsx'
    );
    expect(messages).toHaveLength(0);
  });

  test('allows default-exported React component function', () => {
    const messages = lintComponent(
      `
      export default function App() {
        return <main>Hello</main>;
      }
    `,
      'App.tsx'
    );
    expect(messages).toHaveLength(0);
  });

  test('allows non-exported helpers, types, and constants inside component file', () => {
    const messages = lintComponent(`
      type LocalItem = { id: number };
      const LABELS = ['a', 'b'];
      function formatLabel(item: LocalItem) { return String(item.id); }
      export function MyCard() {
        return <div>{LABELS[0]}{formatLabel({ id: 1 })}</div>;
      }
    `);
    expect(messages).toHaveLength(0);
  });

  test('disallows exported types, non-Props interfaces, constants, and helper functions', () => {
    const messages = lintComponent(`
      export type ExtraType = string;
      export interface ProviderSummary { count: number; }
      export interface UnmatchedProps { ok: boolean; }
      export const TOAST_COPY = 'Saved';
      export function summarizeItems() { return 42; }
      export function PascalHelperWithoutJsx() { return 'not-jsx'; }
      export function MyCard() {
        return <div />;
      }
    `);
    expect(messages).toHaveLength(6);
  });

  test('disallows re-exports and export lists', () => {
    const messages = lintComponent(`
      function MyCard() { return <div />; }
      export { MyCard };
      export * from './other';
    `);
    expect(messages).toHaveLength(2);
  });
});
