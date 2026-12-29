# Prelegal
A platform for drafting common legal agreements

## Project status

🚧 This project is in progress and is expected to be completed within 1 week (by 5 January 2027).

Prelegal can create one document so far, a Mutual NDA. The sign-in screen is a placeholder: it accepts anything, and nothing typed there is sent or saved.

## Run Prelegal

You need [Docker](https://docs.docker.com/get-started/get-docker/). Run the script for your computer, then open http://localhost:8000.

| | Start | Stop |
|---|---|---|
| Mac | `scripts/start-mac.sh` | `scripts/stop-mac.sh` |
| Linux | `scripts/start-linux.sh` | `scripts/stop-linux.sh` |
| Windows | `scripts\start-windows.ps1` | `scripts\stop-windows.ps1` |

If Windows blocks the script, use `powershell -ExecutionPolicy Bypass -File scripts\start-windows.ps1`.

If port 8000 is in use, set `PRELEGAL_PORT` to another port first:

```bash
# Mac, or start-linux.sh on Linux
PRELEGAL_PORT=8010 scripts/start-mac.sh
```

```powershell
# Windows
$env:PRELEGAL_PORT = 8010
scripts\start-windows.ps1
```

The database is temporary. It is created from scratch every time Prelegal starts.

### Set up the AI chat

The chat needs an API key from [OpenRouter](https://openrouter.ai/settings/keys). Put it in a file named `.env` in the project's root folder, then start Prelegal again:

```
OPENROUTER_API_KEY=your-key
```

Everything else works without a key. To use a different AI model, add these to `.env` too:

| | Default | |
|---|---|---|
| `PRELEGAL_LLM_MODEL` | `openrouter/nvidia/nemotron-3.5-super-vl:free` | A [LiteLLM name](https://docs.litellm.ai/docs/providers/openrouter) for a model on OpenRouter that supports structured outputs |
| `PRELEGAL_LLM_REASONING` | `none` | `low`, `medium` or `high`, for a model that has to reason |

The default model is free, but it can be slow, and OpenRouter allows 50 requests a day until you have bought 10 credits. Each message in the chat is one request.

## Mutual NDA creator

Tell the AI about your agreement in the chat, check the live preview, and download the agreement as a PDF. After each reply, the chat lists what was recorded, because the AI can make mistakes. You can correct anything in **Edit details**, or fill in the whole NDA there without using the AI.

**Privacy:** when you send a chat message, the conversation and all the details of the NDA go to OpenRouter and the company that runs the AI model. The default free model may use them for training, so don't include anything confidential. If you don't use the chat, nothing you enter leaves the browser. Prelegal itself doesn't store any of it, so reloading the page clears everything.

The wording comes from `templates/`, which is read when the frontend is built. If a change to those files leaves a bracketed blank that the app does not recognise, the build fails rather than producing a wrong NDA.

## Development

Prelegal is one Docker container. A FastAPI backend serves the API under `/api`, and serves the frontend as static files.

**Frontend** (`frontend/`, Next.js): needs Node.js 24.15 or later.

```bash
cd frontend
npm install
npm run dev    # http://localhost:3000
```

The chat also needs the backend, which is described below. If port 8000 is in use, add `--port 8010` to the `uvicorn` command, and set `PRELEGAL_PORT` to `8010` before you run `npm run dev`.

Other commands: `npm test`, `npm run lint` and `npm run build`.

**Backend** (`backend/`, FastAPI and SQLite): needs [uv](https://docs.astral.sh/uv/). It serves the site from `frontend/out`, so run `npm run build` in `frontend` first.

```bash
cd backend
uv run --env-file ../.env uvicorn --factory app.main:create_app --reload    # http://localhost:8000
uv run pytest
```

If you have no `.env` file, leave out `--env-file ../.env`.

The API is documented at `/api/docs`. To test a running container as well, set `PRELEGAL_URL` to its address, such as `http://127.0.0.1:8000`, before you run `pytest`. The tests never call the AI model.
