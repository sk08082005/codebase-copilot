import os
import re
import time
import chromadb
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()
gclient = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
db = chromadb.PersistentClient(path="chroma_db")

EMBED_MODEL = "gemini-embedding-001"
DIM = 768      # smaller vectors = less storage, still accurate
BATCH = 50

def repo_id_from_url(url):
    """Turn a GitHub URL into a safe collection name, e.g. psf-requests."""
    name = re.sub(r"[^a-zA-Z0-9]+", "-", url.split("github.com/")[-1]).strip("-").lower()
    return ("repo-" + name)[:100]

def embed(texts, task_type):
    vectors = []
    for i in range(0, len(texts), BATCH):
        batch = texts[i : i + BATCH]
        for attempt in range(6):
            try:
                resp = gclient.models.embed_content(
                    model=EMBED_MODEL,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        task_type=task_type, output_dimensionality=DIM
                    ),
                )
                vectors.extend([e.values for e in resp.embeddings])
                break
            except Exception as e:
                if "429" in str(e) or "503" in str(e):
                    wait = 2 ** attempt * 2
                    print(f"Embedding service busy, retrying in {wait}s...")
                    time.sleep(wait)
                else:
                    raise
        else:
            raise RuntimeError("Embedding service is busy. Try again in a few minutes.")
    return vectors

def index_exists(repo_id):
    try:
        return db.get_collection(repo_id).count() > 0
    except Exception:
        return False

def build_index(chunks, repo_id):
    """Embed every chunk and store it in this repo's own collection."""
    if index_exists(repo_id):
        print("Already indexed, reusing.")
        return
    try:
        db.delete_collection(repo_id)
    except Exception:
        pass
    collection = db.create_collection(repo_id, metadata={"hnsw:space": "cosine"})

    texts = [
        f"{c['type']} {c['name']} in {c['file']}\n{c['code']}"[:2000] for c in chunks
    ]
    embeddings = embed(texts, "RETRIEVAL_DOCUMENT")

    collection.add(
        ids=[str(i) for i in range(len(chunks))],
        embeddings=embeddings,
        documents=[c["code"] for c in chunks],
        metadatas=[
            {
                "file": c["file"],
                "name": c["name"],
                "start_line": c["start_line"],
                "end_line": c["end_line"],
            }
            for c in chunks
        ],
    )

def search(question, repo_id, top_k=5):
    """Find the chunks most related to a question, in one repo."""
    collection = db.get_collection(repo_id)
    q_vec = embed([question], "RETRIEVAL_QUERY")
    results = collection.query(query_embeddings=q_vec, n_results=top_k)
    found = []
    for doc, meta in zip(results["documents"][0], results["metadatas"][0]):
        found.append({**meta, "code": doc})
    return found