# Prelegal
A platform for drafting common legal agreements

## Project status

🚧 This project is in progress and is expected to be completed within 1 week (by 5 January 2027).

## Mutual NDA creator

The `frontend` directory holds a Next.js app that creates a Mutual NDA. Fill in the form, check the agreement in the live preview, and download it as a PDF. Everything runs in the browser, so nothing you enter is sent to a server.

You need Node.js 24.15 or later.

```bash
cd frontend
npm install
npm run dev    # http://localhost:3000
```

Other commands: `npm test`, `npm run lint` and `npm run build`.

The app reads the agreement's wording from `templates/` when it is built. If a change to those files leaves a bracketed blank that the app does not recognise, the build fails rather than producing a wrong NDA.
