# rebuild-site-from-live-files

Notes and two small scripts from a real fix: updating a page on a live site when the source code was no longer available.

![mirror.mjs downloading a site, then compare.mjs listing what a rebuild changed](docs/screenshot.png)

## The situation

The site was a React single-page app first built with a hosted AI site builder, later moved to a Cloudflare Worker with static assets. Somewhere in the move the source project went away. What was left was the deployed output: a few HTML files, one large compiled JavaScript bundle, and some images. One page needed new content.

The first attempt patched the bundle inside the Worker at request time. It didn't show up on the site, because the Worker was configured to let Cloudflare serve existing files directly (`run_worker_first: false`), so requests for the bundle never reached the patch. Forcing every request through the Worker would have worked, but it meant rewriting a 1.5 MB file on every page view with no caching, and the page's title, description and link previews would still have been the old ones.

So I rebuilt the site from its live files instead.

## Steps

```mermaid
flowchart LR
    A[Mirror the live site] --> B[Find the content<br/>in the bundle]
    B --> C[Edit and rename<br/>the bundle]
    C --> D[Update HTML<br/>references + meta tags]
    D --> E[Compare live vs rebuild]
    E --> F[Screenshot key pages<br/>before and after]
    F --> G[Deploy, keep the<br/>rollback version id]
```

1. **Mirror the live site.** `node scripts/mirror.mjs https://your-site.example live` downloads every page in the sitemap and every same-origin file they reference. It skips "files" that are really the SPA fallback answering with `index.html`.
2. **Find the content.** In a compiled React bundle, page text usually sits in one data object or a set of JSX calls. Search for a phrase you can see on the page and work outward from there.
3. **Edit and rename.** Make the change, then give the bundle a new file name (for example a new hash suffix). Browsers and CDNs cache hashed files for a long time, and a new name is the only reliable way to make them fetch the new one. Update any lazy-loaded chunks that import the old name.
4. **Update the HTML.** Point each HTML file's `<script src>` at the new bundle. For the page you changed, also update the `<title>`, meta description, Open Graph and Twitter tags, and any JSON-LD. Search engines and link previews read these before the JavaScript runs, so they don't update by themselves.
5. **Compare.** `node scripts/compare.mjs live dist` lists every added, removed and changed file. Anything on the list you didn't mean to change is a bug.
6. **Check visually.** Take full-page screenshots of the homepage and the changed page on the live site and on a local preview (`wrangler dev`), and compare them.
7. **Deploy and keep a way back.** `wrangler deploy` prints a version id. Write down the previous one so `wrangler rollback <id>` can restore it in one command. Leave the old bundle file in place for a while so visitors with an open tab don't hit a missing file.

## What I'd do differently

- Commit the mirrored files to a private repo on day one of a hosting move. A deployed site is a fine starting point for a source tree, but only if someone saves it.
- Check `run_worker_first` before writing any Worker logic for asset paths.
- Treat the per-page HTML meta tags as part of the content. They're easy to forget in an SPA.

## Scripts

Requires Node 20 or later. No dependencies.

```bash
node scripts/mirror.mjs https://your-site.example live   # download the deployed site
cp -r live dist                                           # make your edits in dist/
node scripts/compare.mjs live dist                        # review every changed file
```

`mirror.mjs` only fetches URLs on the same origin and saves a `_manifest.json` with each path's status, content type and ETag.

For serving the result, see [worker-static-site-template](https://github.com/BindaasDavid/worker-static-site-template).

## License

MIT
