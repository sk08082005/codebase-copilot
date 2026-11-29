from pathlib import Path
from git import Repo

IGNORED_DIRS = {".git", "node_modules", "venv", "__pycache__", "dist", "build"}
CODE_EXTENSIONS = {".py", ".js", ".ts", ".java", ".go"}

def clone_repo(url, dest="repos"):
    """Download a GitHub repo (only the latest version, to save time)."""
    name = url.rstrip("/").split("/")[-1].removesuffix(".git")
    path = Path(dest) / name
    if not path.exists():
        Repo.clone_from(url, path, depth=1)
    return path

def list_code_files(repo_path):
    """Return all code files, skipping folders we don't care about."""
    files = []
    for p in Path(repo_path).rglob("*"):
        if any(part in IGNORED_DIRS for part in p.parts):
            continue
        if p.is_file() and p.suffix in CODE_EXTENSIONS:
            files.append(p)
    return files