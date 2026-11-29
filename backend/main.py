import re
from repo_loader import clone_repo, list_code_files
from chunker import chunk_python_file
from indexer import build_index, repo_id_from_url, index_exists
from answerer import answer_question

GITHUB_RE = re.compile(r"^https://github\.com/[\w.-]+/[\w.-]+/?(\.git)?$")
MAX_CHUNKS = 1500   # protects your free API quota

def prepare_repo(url):
    url = url.strip()
    if not GITHUB_RE.match(url):
        raise ValueError("Please enter a valid GitHub repo URL, like https://github.com/owner/repo")

    repo_id = repo_id_from_url(url)
    if index_exists(repo_id):
        print("Repo already indexed.")
        return repo_id

    path = clone_repo(url)
    files = [f for f in list_code_files(path) if f.suffix == ".py"]
    files = [f for f in files if "test" not in str(f).lower()]

    chunks = []
    for f in files:
        chunks.extend(chunk_python_file(f))
    chunks = [c for c in chunks if c["end_line"] - c["start_line"] >= 3]

    if not chunks:
        raise ValueError("No Python code found in this repo. Only Python repos are supported for now.")
    if len(chunks) > MAX_CHUNKS:
        print(f"Large repo: using the first {MAX_CHUNKS} of {len(chunks)} chunks.")
        chunks = chunks[:MAX_CHUNKS]

    print(f"Found {len(files)} files and {len(chunks)} chunks. Building index...")
    build_index(chunks, repo_id)
    print("Ready!")
    return repo_id

if __name__ == "__main__":
    url = input("Paste a GitHub repo URL: ").strip()
    repo_id = prepare_repo(url)

    mode = "simple"
    print("Type 'simple' or 'detailed' to change answer style. Type 'quit' to stop.")

    while True:
        question = input(f"\n[{mode}] Ask a question: ").strip()
        if question.lower() == "quit":
            break
        if question.lower() in ("simple", "detailed"):
            mode = question.lower()
            print(f"Answer style set to: {mode}")
            continue
        if question:
            print("\n" + answer_question(question, repo_id, mode=mode))