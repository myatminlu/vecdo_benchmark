Import product images from merchant URLs

POST /products/:sku/image downloads a PNG/JPEG/WebP/GIF from an http(s) URL
on a public host and stores it; GET serves it from our domain. Internal
addresses are rejected with the same checks as tenant webhooks.
