# Static catalogue thumbnails

The web app can package content-addressed WebP copies of its catalogue images as
static deployment assets. Product cards and the detail/gallery view use those
files when present and fall back to the existing image route otherwise. Social
sharing images are unchanged. Normal builds and PR previews stay unchanged
unless the feature flag below is set.

## Rollout

1. With Node 22 or newer, set `CATALOG_STATIC_THUMBNAILS=1` on a preview and reuse
   the project's existing `PRODUCTS_API_URL` / `PRODUCTS_API_KEY`. The normal
   `pnpm build` now generates thumbnails before Vite packages them. No bucket,
   API key in the bundle, or Vercel runtime transform is needed for mirrored
   images. Generated images and the generated manifest must not be committed.
2. Verify the generator's success count and try the catalogue and a detail page
   at mobile and desktop widths. Confirm that images use
   `/catalog-thumbnails/<hash>-<width>.webp`, and measure the fallback request
   rate. Do not enable the production flag on an unverified preview.
3. After a successful rollout and separate approval, connect the production
   scraper's **successful completion** to a single frontend deploy hook. The
   hook must be a secret in the scraper repo. This reuses the existing scraper
   schedule, avoids ordering races, and requires no recurring frontend job.
   Validate the scrape-to-build path before relying on it. Until that hook is
   configured, regenerate by building again after a scrape.

The builder uses the existing catalogue pagination and retailer allowlist,
never forwards the API key to image hosts, and fails the build when the
catalogue is incomplete, output exceeds the deployment budget, or image
coverage is too low. Individual unavailable images keep the runtime fallback.
If rolling back, remove the flag and redeploy from a clean checkout.
