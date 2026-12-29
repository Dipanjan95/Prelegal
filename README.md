# Prelegal
A platform for drafting common legal agreements

## Project status

✅ Version 1 is complete: all the planned features are built.

It is a prototype, and not ready for real contracts yet:

- Accounts and documents are erased each time it restarts, and it runs only on your own computer.
- The default AI model is free, and may be trained on what users type.
- A lawyer has not reviewed the explanations and cover pages that Prelegal writes.

Prelegal creates 11 kinds of agreement, from a Mutual NDA to a Data Processing Agreement. Users sign up, and their documents are saved as they work.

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

**Accounts and documents are erased every time Prelegal starts**, because the database is temporary. Download anything that you want to keep. A page that is still open keeps its work: when you sign up again there, it is saved again.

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

## Create an agreement

Tell the AI in the chat what you need, or choose an agreement from the list. If Prelegal can't create a document, the AI suggests the closest one that it can. Then give the details in the chat, check the live preview, and download the agreement as a PDF.

Your work is saved as you go. **My documents** lists what you have made, and shows what is still missing. If you open a document again, the details are there, but the earlier chat isn't.

After each reply, the chat lists what was recorded, because the AI can make mistakes. You can correct anything in **Edit details**, or fill in a whole agreement there without using the AI. If you change to another agreement, that is a new document, and the first one stays in My documents.

Some details change the contract if they are left out, such as the limit on liability. For those, you have to give a value or choose "None", and Prelegal explains what that means.

**This is not legal advice.** Every document is a draft, and says so on each page of the PDF. The standard terms are by [Common Paper](https://commonpaper.com). For every agreement except the Mutual NDA, Prelegal makes the cover page and writes the explanations. Ask a lawyer to check an agreement before you use it.

**Privacy:** when you send a chat message, the conversation and all the details of the open agreement go to OpenRouter and the company that runs the AI model. The default free model may use them for training, so don't include anything confidential. If you don't use the chat, the details stay on the computer that runs Prelegal, in its temporary database. Passwords are stored only as hashes.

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

**Backend** (`backend/`, FastAPI and SQLite, which it empties each time it starts or reloads): needs [uv](https://docs.astral.sh/uv/). It serves the site from `frontend/out`, so run `npm run build` in `frontend` first.

```bash
cd backend
uv run --env-file ../.env uvicorn --factory app.main:create_app --reload    # http://localhost:8000
uv run pytest
```

If you have no `.env` file, leave out `--env-file ../.env`.

### Add or change an agreement

Each agreement has an entry in `catalog.json`, and two files:

- `templates/` has its standard terms. The build fails if they contain anything that Prelegal can't show, rather than producing a wrong agreement.
- `documents/` has a JSON file with what Prelegal asks for, and with the names that the AI recognizes. `frontend/lib/definitions.ts` explains its properties. The frontend tests check that it covers every detail that the terms refer to.

To add one, also change the number of agreements that the tests expect. Check each explanation of what "none" means against the standard terms, because users decide what to sign based on it.

The API is documented at `/api/docs`. To test a running container as well, set `PRELEGAL_URL` to its address, such as `http://127.0.0.1:8000`, before you run `pytest`. The tests never call the AI model.
