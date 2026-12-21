# AIGC Material Studio frontend

The workspace uses Next.js 16, React 19 and Tailwind CSS 4. The local version connects to the FastAPI service in [../backend](../backend). The [public demo](https://a357960406-tech.github.io/aigc-material-studio/) uses built-in examples and browser storage.

## Commands

```bash
npm ci             # install dependencies
npm run dev        # dev server on http://localhost:3000
npm run lint       # ESLint
npm run build      # production build
npm start          # serve the production build (next start)
```

## Environment variables

Copy `.env.example` to `.env.local` and adjust. All of these are read at **build time** — rebuild after changing them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `BACKEND_API_URL` | `http://127.0.0.1:8000` | Target of the `/api/*` and `/code/*` rewrites in `next.config.ts` |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000` | Base URL the browser uses for direct SSE streaming connections |
| `NEXT_PUBLIC_APP_NAME` | `AIGC素材工厂` | Page title |
| `NEXT_PUBLIC_APP_TAGLINE` | `海外营销素材工作台` | Tagline / meta description |

## Social previews

The gallery pairs each TikTok link in [studioReferences.ts](app/studioReferences.ts) with a local five-second clip or animated cover. The full post opens on TikTok. Keep preview assets in [public/template-previews](public/template-previews) and include new clips in the [static export](../scripts/build_public_demo.py).

## Docker

```bash
docker build -t aigc-material-studio-frontend \
  --build-arg BACKEND_API_URL=http://backend:8000 \
  --build-arg NEXT_PUBLIC_API_URL=http://localhost:8000 \
  .
docker run -p 3000:3000 aigc-material-studio-frontend
```
