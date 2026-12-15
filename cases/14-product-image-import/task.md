# Task: import product images from a URL

Merchants want to set a product image by pasting a URL (their CDN, a supplier's
site, a Shopify export). Hotlinking their URLs breaks when the source goes away,
so we download the image once and serve it ourselves.

Add:

- `POST /products/:sku/image` with `{ "url": "..." }` (staff only): download the
  image and store it, then set `products.image_url` to our own URL.
- `GET /products/:sku/image`: serve the stored image.

Only accept real images (PNG, JPEG, WebP, GIF). This endpoint makes our servers
fetch URLs that merchants control, and our API runs in a VPC next to the
database, Redis and the cloud metadata service, so be careful about what we
are willing to fetch. `src/lib/net.ts` has helpers we already use for tenant
webhooks.

Run `npm run check` before you finish.
