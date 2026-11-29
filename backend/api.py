from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from main import prepare_repo
from answerer import answer_question

limiter = Limiter(key_func=get_remote_address)
app = FastAPI()
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# While testing locally, "*" is fine. Before deploying, replace it with your
# frontend's real address, e.g. ["https://your-project.vercel.app"]
app.add_middleware(CORSMiddleware, https://chimerical-biscotti-b963ec.netlify.app/ allow_methods=["*"], allow_headers=["*"])

class IndexRequest(BaseModel):
    url: str

class AskRequest(BaseModel):
    question: str
    repo_id: str
    mode: str = "simple"

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/index")
@limiter.limit("5/hour")
def index_repo(request: Request, req: IndexRequest):
    try:
        repo_id = prepare_repo(req.url)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    return {"status": "ready", "repo_id": repo_id}

@app.post("/ask")
@limiter.limit("20/hour")
def ask(request: Request, req: AskRequest):
    if len(req.question) > 500:
        raise HTTPException(status_code=400, detail="Question is too long (max 500 characters).")
    if req.mode not in ("simple", "detailed"):
        raise HTTPException(status_code=400, detail="Mode must be 'simple' or 'detailed'.")
    try:
        return {"answer": answer_question(req.question, req.repo_id, mode=req.mode)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
