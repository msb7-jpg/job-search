"""Deterministic AST, structural-budget, and line-count hygiene gate for Python files."""

import ast
import sys
from pathlib import Path

MAX_FILE_LINES = 300
MAX_PUBLIC_METHODS = 15
MAX_STATEMENTS_PER_FUNC = 50
TARGET_DIRS = ("app", "proxy_pool", "tests", "scripts")
STRUCTURAL_BUDGET_DIRS = ("app", "proxy_pool")


class _HygieneVisitor(ast.NodeVisitor):
    """AST visitor enforcing single-letter var ban, method/statement budgets, and private import ban."""

    def __init__(self, *, rel_path: Path, enforce_budgets: bool) -> None:
        self.rel_path = rel_path
        self.enforce_budgets = enforce_budgets
        self.violations: list[tuple[int, str]] = []
        self._package_prefix = rel_path.parts[:2] if len(rel_path.parts) >= 2 else rel_path.parts

    def _check_name(self, name: str, lineno: int) -> None:
        if len(name) == 1 and name.isalpha():
            self.violations.append((lineno, f"single-letter variable '{name}' is forbidden"))

    def _check_function(self, node: ast.FunctionDef | ast.AsyncFunctionDef) -> None:
        self._check_arguments(node.args)
        if self.enforce_budgets:
            stmt_count = sum(1 for child in ast.walk(node) if isinstance(child, ast.stmt))
            if stmt_count > MAX_STATEMENTS_PER_FUNC:
                self.violations.append((node.lineno, f"function '{node.name}' has {stmt_count} statements (max {MAX_STATEMENTS_PER_FUNC})"))
        self.generic_visit(node)

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._check_function(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._check_function(node)

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        if self.enforce_budgets:
            public_methods = [
                item for item in node.body if isinstance(item, ast.FunctionDef | ast.AsyncFunctionDef) and not item.name.startswith("_")
            ]
            if len(public_methods) > MAX_PUBLIC_METHODS:
                self.violations.append(
                    (node.lineno, f"class '{node.name}' has {len(public_methods)} public methods (max {MAX_PUBLIC_METHODS})")
                )
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        if self.enforce_budgets and node.module and node.module.startswith(("app.", "proxy_pool.")):
            imported_prefix = tuple(node.module.split(".")[:2])
            if imported_prefix != self._package_prefix:
                for alias in node.names:
                    if alias.name.startswith("_") and not alias.name.startswith("__"):
                        self.violations.append((node.lineno, f"cross-module private import '{node.module}.{alias.name}' is forbidden"))
        self.generic_visit(node)

    def _check_arguments(self, args: ast.arguments) -> None:
        all_args = [*args.posonlyargs, *args.args, *args.kwonlyargs]
        if args.vararg:
            all_args.append(args.vararg)
        if args.kwarg:
            all_args.append(args.kwarg)
        for arg in all_args:
            self._check_name(arg.arg, arg.lineno)

    def visit_Name(self, node: ast.Name) -> None:
        if isinstance(node.ctx, ast.Store):
            self._check_name(node.id, node.lineno)
        self.generic_visit(node)

    def visit_ExceptHandler(self, node: ast.ExceptHandler) -> None:
        if node.name:
            self._check_name(node.name, node.lineno)
        self.generic_visit(node)

    def visit_alias(self, node: ast.alias) -> None:
        if node.asname:
            self._check_name(node.asname, node.lineno)


def main() -> int:
    root = Path.cwd()
    errors: list[str] = []

    for folder in TARGET_DIRS:
        base = root / folder
        if not base.exists():
            continue
        enforce_budgets = folder in STRUCTURAL_BUDGET_DIRS
        for py_file in sorted(base.rglob("*.py")):
            rel = py_file.relative_to(root)
            source = py_file.read_text(encoding="utf-8")
            line_count = len(source.splitlines())

            if line_count > MAX_FILE_LINES:
                errors.append(f"{rel}: {line_count} lines exceeds max {MAX_FILE_LINES} lines (god-file ban)")

            tree = ast.parse(source, filename=str(rel))
            visitor = _HygieneVisitor(rel_path=rel, enforce_budgets=enforce_budgets)
            visitor.visit(tree)
            for lineno, message in visitor.violations:
                errors.append(f"{rel}:{lineno}: {message}")

    if errors:
        for err in errors:
            print(err, file=sys.stderr)
        return 1

    print("Python hygiene check passed (0 single-letter vars, 0 oversized files, 0 structural violations).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
