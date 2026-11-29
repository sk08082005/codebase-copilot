import ast
from pathlib import Path

def chunk_python_file(file_path):
    """Split a Python file into one chunk per function or class."""
    source = Path(file_path).read_text(encoding="utf-8", errors="ignore")
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []

    lines = source.splitlines()
    chunks = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            chunks.append({
                "file": str(file_path),
                "name": node.name,
                "type": type(node).__name__,
                "start_line": node.lineno,
                "end_line": node.end_lineno,
                "code": "\n".join(lines[node.lineno - 1 : node.end_lineno]),
            })
    return chunks