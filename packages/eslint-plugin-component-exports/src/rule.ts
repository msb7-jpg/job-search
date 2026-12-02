import path from 'node:path';
import { ESLintUtils, type TSESTree } from '@typescript-eslint/utils';

type MessageIds =
  | 'disallowedTypeExport'
  | 'disallowedInterfaceExport'
  | 'disallowedVariableExport'
  | 'disallowedFunctionExport'
  | 'disallowedClassExport'
  | 'disallowedEnumExport'
  | 'disallowedReExport'
  | 'disallowedExportList'
  | 'disallowedDefaultExport';

const PASCAL_CASE_RE = /^[A-Z][A-Za-z0-9]*$/;
const SKIP_KEYS = new Set(['parent', 'tokens', 'comments', 'loc', 'range']);

const createRule = ESLintUtils.RuleCreator(
  ruleName => `https://github.com/miguelsb/job-search#${ruleName}`
);

/** Returns true if `name` is a valid PascalCase component identifier. */
function isPascalCase(name: string | null | undefined): name is string {
  return Boolean(name && PASCAL_CASE_RE.test(name));
}

/** Checks whether an AST subtree contains any JSX element or fragment. */
function containsJsx(node: TSESTree.Node | null | undefined): boolean {
  if (!node) return false;
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
    return true;
  }

  for (const [key, value] of Object.entries(node)) {
    if (SKIP_KEYS.has(key) || !value || typeof value !== 'object') {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === 'object' && 'type' in item && containsJsx(item as TSESTree.Node)) {
          return true;
        }
      }
    } else if ('type' in value && containsJsx(value as TSESTree.Node)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a function's own `ReturnStatement`s return JSX
 * (without treating nested helper functions' returns as the outer function's return).
 */
function functionReturnsJsx(fn: TSESTree.FunctionDeclaration): boolean {
  if (!fn.body) return false;

  const visit = (node: TSESTree.Node): boolean => {
    if (node.type === 'ReturnStatement') {
      return containsJsx(node.argument);
    }
    if (
      node !== fn.body &&
      (node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' ||
        node.type === 'ClassDeclaration' ||
        node.type === 'ClassExpression')
    ) {
      return false;
    }

    for (const [key, value] of Object.entries(node)) {
      if (SKIP_KEYS.has(key) || !value || typeof value !== 'object') {
        continue;
      }
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object' && 'type' in item && visit(item as TSESTree.Node)) {
            return true;
          }
        }
      } else if ('type' in value && visit(value as TSESTree.Node)) {
        return true;
      }
    }
    return false;
  };

  return visit(fn.body);
}

/** Checks whether a class declaration extends React `Component` or `PureComponent`. */
function isReactClassComponent(decl: TSESTree.ClassDeclaration): boolean {
  if (!decl.id || !isPascalCase(decl.id.name) || !decl.superClass) {
    return false;
  }
  if (decl.superClass.type === 'Identifier') {
    return decl.superClass.name === 'Component' || decl.superClass.name === 'PureComponent';
  }
  if (
    decl.superClass.type === 'MemberExpression' &&
    decl.superClass.property.type === 'Identifier'
  ) {
    return (
      decl.superClass.property.name === 'Component' ||
      decl.superClass.property.name === 'PureComponent'
    );
  }
  return false;
}

/** Checks whether a `FunctionDeclaration` is a React component (PascalCase + returns JSX). */
function isReactFunctionComponent(decl: TSESTree.FunctionDeclaration): boolean {
  return Boolean(decl.id && isPascalCase(decl.id.name) && functionReturnsJsx(decl));
}

/** Collects all allowed `<ComponentName>Props` names from exported components and filename. */
function collectAllowedPropsNames(program: TSESTree.Program, filename: string): Set<string> {
  const allowed = new Set<string>();
  const baseName = path.basename(filename, path.extname(filename));
  if (isPascalCase(baseName)) {
    allowed.add(`${baseName}Props`);
  }

  for (const stmt of program.body) {
    if (stmt.type === 'ExportNamedDeclaration' && stmt.declaration) {
      const decl = stmt.declaration;
      if (decl.type === 'FunctionDeclaration' && isReactFunctionComponent(decl) && decl.id) {
        allowed.add(`${decl.id.name}Props`);
      } else if (decl.type === 'ClassDeclaration' && isReactClassComponent(decl) && decl.id) {
        allowed.add(`${decl.id.name}Props`);
      }
    } else if (
      stmt.type === 'ExportDefaultDeclaration' &&
      stmt.declaration.type === 'FunctionDeclaration' &&
      isReactFunctionComponent(stmt.declaration) &&
      stmt.declaration.id
    ) {
      allowed.add(`${stmt.declaration.id.name}Props`);
    }
  }

  return allowed;
}

/**
 * ESLint rule disallowing non-component exports from React component files.
 * Only React component functions/classes and their `<ComponentName>Props` interfaces are permitted.
 */
export const onlyComponentAndProps = createRule<[], MessageIds>({
  name: 'only-component-and-props',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow exporting types, non-Props interfaces, constants, or helper functions from React component files.',
    },
    messages: {
      disallowedTypeExport:
        'Type aliases must not be exported from component files. Move this type to a feature types/constants module.',
      disallowedInterfaceExport:
        'Only `<ComponentName>Props` interfaces may be exported from component files. Move other interfaces to a types/constants module.',
      disallowedVariableExport:
        'Constants and variables must not be exported from component files. Move them to a constants or utility module.',
      disallowedFunctionExport:
        'Helper functions must not be exported from component files. Move non-component functions to a hook or utility module.',
      disallowedClassExport:
        'Only React Component classes may be exported from component files.',
      disallowedEnumExport:
        'Enums must not be exported from component files. Move them to a constants module.',
      disallowedReExport:
        'Re-exports are not allowed in component files.',
      disallowedExportList:
        'Named export lists (`export { ... }`) are not allowed in component files; export the component function directly.',
      disallowedDefaultExport:
        'Only a React component function may be default-exported from a component file.',
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    let allowedPropsNames = new Set<string>();

    return {
      Program(program) {
        allowedPropsNames = collectAllowedPropsNames(program, context.filename);
      },

      ExportAllDeclaration(node) {
        context.report({ node, messageId: 'disallowedReExport' });
      },

      ExportDefaultDeclaration(node) {
        const decl = node.declaration;
        if (decl.type === 'FunctionDeclaration' && isReactFunctionComponent(decl)) {
          return;
        }
        context.report({ node, messageId: 'disallowedDefaultExport' });
      },

      ExportNamedDeclaration(node) {
        if (node.source) {
          context.report({ node, messageId: 'disallowedReExport' });
          return;
        }
        if (!node.declaration) {
          context.report({ node, messageId: 'disallowedExportList' });
          return;
        }

        const decl = node.declaration;
        switch (decl.type) {
          case 'FunctionDeclaration':
            if (!isReactFunctionComponent(decl)) {
              context.report({ node: decl, messageId: 'disallowedFunctionExport' });
            }
            return;
          case 'ClassDeclaration':
            if (!isReactClassComponent(decl)) {
              context.report({ node: decl, messageId: 'disallowedClassExport' });
            }
            return;
          case 'TSInterfaceDeclaration':
            if (!allowedPropsNames.has(decl.id.name)) {
              context.report({ node: decl, messageId: 'disallowedInterfaceExport' });
            }
            return;
          case 'TSTypeAliasDeclaration':
            context.report({ node: decl, messageId: 'disallowedTypeExport' });
            return;
          case 'VariableDeclaration':
            context.report({ node: decl, messageId: 'disallowedVariableExport' });
            return;
          case 'TSEnumDeclaration':
            context.report({ node: decl, messageId: 'disallowedEnumExport' });
            return;
          default:
            return;
        }
      },
    };
  },
});
