# HalleyBakery

## Run locally

1) Install dependencies

```bash
npm install
```

2) Create env file

```bash
cp .env.example .env
```

Fill in your variables in `.env`.

> ⚠️ Do not commit `.env` (it contains secrets). This repo includes `.gitignore` that blocks it.

3) Start dev server

```bash
npm run dev
```

## Notes

- Home feed is fixed to match detail page columns (desktop = 5 cols).
- Product IDs (`pidOf`) now prefer `_id` to avoid React key collisions (fixes wrong cards / masonry drift).
- Products fetched from Google Sheets are cached in localStorage (TTL controlled by `VITE_PRODUCTS_CACHE_TTL_MS`).
- Admin cookies use `Secure` only in production (`NODE_ENV=production`) so local dev login works on `http://localhost`.
