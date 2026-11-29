const API_URL = "https://codebase-copilot-gvje.onrender.com";

const els = {
  themeToggle: document.getElementById("theme-toggle"),
  hero: document.getElementById("hero"),
  workspace: document.getElementById("workspace"),
  indexForm: document.getElementById("index-form"),
  repoUrl: document.getElementById("repo-url"),
  analyzeBtn: document.getElementById("analyze-btn"),
  indexStatus: document.getElementById("index-status"),
  indexError: document.getElementById("index-error"),
  repoName: document.getElementById("repo-name"),
  repoBadge: document.getElementById("repo-badge"),
  newRepo: document.getElementById("new-repo"),
  chatSubtitle: document.getElementById("chat-subtitle"),
  clearChat: document.getElementById("clear-chat"),
  messages: document.getElementById("messages"),
  askForm: document.getElementById("ask-form"),
  question: document.getElementById("question"),
  askBtn: document.getElementById("ask-btn"),
  askError: document.getElementById("ask-error")
};

const emptyStateHtml = els.messages.innerHTML;
let readyRepo = "";
let readyRepoId = "";
let isIndexing = false;
let isAsking = false;
let screenTimer = null;

function getMode() {
  const checked = document.querySelector('input[name="mode"]:checked');
  return checked ? checked.value : "simple";
}

function setLoading(button, loading, label) {
  const text = button.querySelector(".button-label");
  if (!text.dataset.original) text.dataset.original = text.textContent;
  text.textContent = loading ? label : text.dataset.original;
  button.classList.toggle("is-loading", loading);
  button.disabled = loading;
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function hideError(element) {
  element.hidden = true;
  element.textContent = "";
}

function setStatus(message) {
  els.indexStatus.textContent = message;
  els.indexStatus.hidden = !message;
}

function errorText(error, fallback) {
  return error && error.message ? error.message : fallback;
}

function formatDetail(detail) {
  if (Array.isArray(detail)) {
    return detail.map(item => (item && item.msg) || String(item)).join("; ");
  }
  if (detail && typeof detail === "object") return JSON.stringify(detail);
  return String(detail);
}

async function postJson(path, body) {
  let response;
  try {
    response = await fetch(API_URL + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch (error) {
    throw new Error("Can't reach the backend at " + API_URL + ". Start the API server and try again. (" + error.message + ")");
  }

  let text = "";
  try {
    text = await response.text();
  } catch (error) {
    throw new Error("Could not read the backend response. (" + error.message + ")");
  }

  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    const detail = data && (data.detail || data.message || data.error);
    if ((response.status === 400 || response.status === 500) && detail) {
      throw new Error(formatDetail(detail));
    }
    const reason = detail ? formatDetail(detail) : text.trim().slice(0, 300);
    throw new Error("Backend returned " + response.status + (response.statusText ? " " + response.statusText : "") + (reason ? ": " + reason : "."));
  }

  if (!data || typeof data !== "object") {
    throw new Error("Backend returned an invalid response.");
  }

  return data;
}

function switchScreen(target) {
  const current = target === "workspace" ? els.hero : els.workspace;
  const next = target === "workspace" ? els.workspace : els.hero;
  if (current.hidden) return;

  window.clearTimeout(screenTimer);
  current.classList.remove("is-active");
  current.classList.add("is-leaving");

  screenTimer = window.setTimeout(() => {
    current.hidden = true;
    current.classList.remove("is-leaving");
    next.hidden = false;
    next.classList.remove("is-leaving");
    window.requestAnimationFrame(() => next.classList.add("is-active"));
  }, 280);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

const FILE_PATTERN = "[\\w./\\\\-]+\\.(?:py|js|jsx|ts|tsx|go|rs|java|md|rb|php|cs|cpp|cc|c|h|sh|yaml|yml|json|toml|txt)";
const CITATION_PATTERN = new RegExp(
  "\\[[^\\]\\n]{0,180}?lines?\\s*\\d+(?:\\s*[-–]\\s*\\d+)?[^\\]\\n]*\\]" +
  "|" + FILE_PATTERN + ":\\d+(?:\\s*[-–]\\s*\\d+)?" +
  "|" + FILE_PATTERN + "\\s*(?:(?!\\.\\s)[^\\n;]){0,80}?\\blines?\\s*\\d+(?:\\s*[-–]\\s*\\d+)?",
  "gi"
);

function blocksToHtml(text) {
  const blocks = [];
  let paragraph = [];
  let list = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push("<p>" + paragraph.join("<br>") + "</p>");
      paragraph = [];
    }
  };

  const flushList = () => {
    if (list) {
      const tag = list.type === "ol" ? "ol" : "ul";
      blocks.push("<" + tag + ">" + list.items.map(item => "<li>" + item + "</li>").join("") + "</" + tag + ">");
      list = null;
    }
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = line.match(/^#{1,6}\s+(.+)$/);
    const bullet = line.match(/^[-*]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);

    if (heading) {
      flushParagraph();
      flushList();
      blocks.push('<p class="answer-heading">' + heading[1] + "</p>");
      continue;
    }

    if (bullet || numbered) {
      flushParagraph();
      const type = numbered ? "ol" : "ul";
      if (!list || list.type !== type) {
        flushList();
        list = { type: type, items: [] };
      }
      list.items.push(bullet ? bullet[1] : numbered[1]);
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks.join("");
}

function renderAnswer(raw) {
  const codeTokens = [];
  const citationTokens = [];
  let text = escapeHtml(raw);

  text = text.replace(/`([^`\n]+)`/g, (_match, code) => {
    codeTokens.push("<code>" + code + "</code>");
    return "\u0000C" + (codeTokens.length - 1) + "\u0000";
  });

  text = text.replace(CITATION_PATTERN, match => {
    citationTokens.push('<span class="citation">' + match + "</span>");
    return "\u0000R" + (citationTokens.length - 1) + "\u0000";
  });

  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");

  return blocksToHtml(text)
    .replace(/\u0000C(\d+)\u0000/g, (_match, index) => codeTokens[Number(index)] || "")
    .replace(/\u0000R(\d+)\u0000/g, (_match, index) => citationTokens[Number(index)] || "");
}

function scrollToBottom() {
  els.messages.scrollTop = els.messages.scrollHeight;
}

function addMessage(role, html, loading) {
  const empty = els.messages.querySelector(".empty-state");
  if (empty) empty.remove();

  const message = document.createElement("div");
  message.className = "message message-" + role;

  const label = document.createElement("span");
  label.className = "message-label";
  label.textContent = role === "user" ? "YOU" : "COPILOT";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = loading
    ? '<span class="typing" aria-label="Copilot is answering"><span></span><span></span><span></span><em>THINKING</em></span>'
    : html;

  message.append(label, bubble);
  els.messages.appendChild(message);
  scrollToBottom();
  return bubble;
}

function clearMessages() {
  els.messages.innerHTML = emptyStateHtml;
}

function resizeTextarea() {
  els.question.style.height = "auto";
  els.question.style.height = Math.min(els.question.scrollHeight, 150) + "px";
}

function shortRepoName(url) {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    if (parts.length >= 2) return parts.slice(0, 2).join("/").replace(/\.git$/, "");
  } catch (error) {
    return "this repository";
  }
  return "this repository";
}

function validUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (error) {
    return false;
  }
}

function initialTheme() {
  try {
    const saved = localStorage.getItem("copilot-theme");
    if (saved === "dark" || saved === "light") return saved;
  } catch (error) {
    return "dark";
  }
  return "dark";
}

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = theme;
  els.themeToggle.setAttribute("aria-pressed", String(dark));
  els.themeToggle.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
}

applyTheme(initialTheme());

els.themeToggle.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  try {
    localStorage.setItem("copilot-theme", next);
  } catch (error) {
    return;
  }
});

els.indexForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (isIndexing) return;

  hideError(els.indexError);
  const url = els.repoUrl.value.trim();

  if (!url) {
    showError(els.indexError, "Enter a GitHub repository URL to analyze.");
    els.repoUrl.focus();
    return;
  }
  if (!validUrl(url)) {
    showError(els.indexError, "That doesn't look like a valid URL. Try https://github.com/owner/repo.");
    els.repoUrl.focus();
    return;
  }

  isIndexing = true;
  els.repoUrl.disabled = true;
  setLoading(els.analyzeBtn, true, "Analyzing…");
  els.repoBadge.hidden = true;
  els.workspace.hidden = true;
  els.workspace.classList.remove("is-active");
  clearMessages();
  setStatus("Indexing repository — this can take 1–2 minutes. Please keep this tab open.");

  try {
    const data = await postJson("/index", { url: url });
    if (data.status !== "ready") {
      throw new Error("The backend did not report the repository as ready.");
    }
    readyRepo = url;
    readyRepoId = data.repo_id;
    els.repoBadge.hidden = false;
    els.repoName.textContent = shortRepoName(url);
    els.chatSubtitle.textContent = "Ask about " + shortRepoName(url) + ". Answers are grounded in indexed code.";
    setStatus("Repository ready — opening workspace…");
    switchScreen("workspace");
    window.setTimeout(() => els.question.focus(), 420);
  } catch (error) {
    setStatus("");
    showError(els.indexError, errorText(error, "Could not analyze the repository."));
  } finally {
    isIndexing = false;
    els.repoUrl.disabled = false;
    setLoading(els.analyzeBtn, false);
  }
});

els.askForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (isAsking) return;

  hideError(els.askError);

  if (!readyRepo) {
    showError(els.askError, "Analyze a repository before asking questions.");
    return;
  }

  const question = els.question.value.trim();
  if (!question) {
    showError(els.askError, "Type a question first.");
    els.question.focus();
    return;
  }

  addMessage("user", escapeHtml(question).replace(/\r?\n/g, "<br>"), false);
  const answerBubble = addMessage("assistant", "", true);

  els.question.value = "";
  resizeTextarea();

  isAsking = true;
  setLoading(els.askBtn, true, "Thinking…");

  try {
    const data = await postJson("/ask", { question: question, repo_id: readyRepoId, mode: getMode() });
    const answer = typeof data.answer === "string" && data.answer.trim()
      ? data.answer
      : "The backend returned an empty answer.";
    answerBubble.innerHTML = renderAnswer(answer);
  } catch (error) {
    answerBubble.classList.add("is-error");
    answerBubble.textContent = errorText(error, "Could not get an answer.");
  } finally {
    isAsking = false;
    setLoading(els.askBtn, false);
    scrollToBottom();
    els.question.focus();
  }
});

els.question.addEventListener("input", () => {
  resizeTextarea();
  if (!els.askError.hidden) hideError(els.askError);
});

els.question.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (typeof els.askForm.requestSubmit === "function") {
      els.askForm.requestSubmit();
    } else {
      els.askForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }
  }
});

els.clearChat.addEventListener("click", () => {
  clearMessages();
  els.question.value = "";
  resizeTextarea();
  hideError(els.askError);
  els.question.focus();
});

els.newRepo.addEventListener("click", () => {
  readyRepo = "";
  readyRepoId = "";
  clearMessages();
  els.question.value = "";
  resizeTextarea();
  hideError(els.askError);
  hideError(els.indexError);
  setStatus("");
  els.repoBadge.hidden = true;
  els.repoUrl.value = "";
  switchScreen("hero");
  window.setTimeout(() => els.repoUrl.focus(), 420);
});
