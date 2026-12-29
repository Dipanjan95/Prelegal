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

## Mutual NDA creator

Fill in the form, check the agreement in the live preview, and download it as a PDF. This all happens in the browser, so nothing you enter is sent to a server.

The wording comes from `templates/`, which is read when the frontend is built. If a change to those files leaves a bracketed blank that the app does not recognise, the build fails rather than producing a wrong NDA.

## Development

Prelegal is one Docker container. A FastAPI backend serves the API under `/api`, and serves the frontend as static files.

**Frontend** (`frontend/`, Next.js): needs Node.js 24.15 or later.

```bash
cd frontend
npm install
npm run dev    # http://localhost:3000
```

Other commands: `npm test`, `npm run lint` and `npm run build`.

**Backend** (`backend/`, FastAPI and SQLite): needs [uv](https://docs.astral.sh/uv/). It serves the site from `frontend/out`, so run `npm run build` in `frontend` first.

```bash
cd backend
uv run uvicorn --factory app.main:create_app --reload    # http://localhost:8000
uv run pytest
```

The API is documented at `/api/docs`. To test a running container as well, set `PRELEGAL_URL` to its address, such as `http://127.0.0.1:8000`, before you run `pytest`.
