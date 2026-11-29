import os
import time
from dotenv import load_dotenv
from google import genai
from indexer import search

load_dotenv()
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

# gemini-3.8-flash is first because we confirmed it responds
MODELS = ["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-4-carbon", "gemini-4-argon"]

SIMPLE_RULES = """Style rules:
- Start with a 1-2 sentence plain-English summary that answers the question.
- Then explain the main steps in simple language, as short bullet points.
- Avoid jargon. If you must mention a function or variable, say what it does in plain words.
- Keep the whole answer under 150 words.
- Do not include file paths, function names or line numbers in the answer. Write only plain English."""

DETAILED_RULES = """Style rules:
- Give a thorough technical explanation for an experienced developer.
- Mention the relevant functions, classes and variables by name.
- Explain the flow step by step.
- Do not include file paths or line numbers in the answer."""

def answer_question(question, repo_id, mode="simple", top_k=5):
    chunks = search(question, repo_id, top_k=top_k)

    context = ""
    for c in chunks:
        context += f"[{c['file']}, lines {c['start_line']}-{c['end_line']}]\n{c['code']}\n\n"

    rules = SIMPLE_RULES if mode == "simple" else DETAILED_RULES

    prompt = f"""You are helping a developer who is new to this codebase.
Answer the question using ONLY the code snippets below.

{rules}

If the snippets don't contain the answer, say "I couldn't find this in the code."

Code snippets:
{context}

Question: {question}"""

    last_error = ""
    for attempt in range(4):
        for model in MODELS:
            try:
                response = client.models.generate_content(model=model, contents=prompt)
                return response.text
            except Exception as e:
                last_error = str(e)
                print(f"[{model}] error: {last_error[:300]}")
                if not ("503" in last_error or "429" in last_error or "404" in last_error):
                    raise
        wait = 6 * (attempt + 1)
        print(f"All models failed, retrying in {wait}s...")
        time.sleep(wait)
    raise RuntimeError("All models are busy right now. Please try again in a few minutes.")