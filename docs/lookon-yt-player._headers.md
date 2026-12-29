# Deploy Lookon YouTube middle player to Cloudflare

**Current status:** `https://www.onetone.app/lookon-yt-player.html` returns **404**.
Until this file is published, the extension **will not** iframe `www.onetone.app`
(that was loading the OneTone marketing homepage as an ad). It falls back to the
forum floating player instead.

## Publish checklist

1. Upload `docs/lookon-yt-player.html` to the **www.onetone.app** Cloudflare Pages
   project root (same place as `lookon-privacy.html`).
2. Merge `docs/_headers` into the Pages `_headers` (allow framing from the extension).
3. Confirm in a normal tab (must show a YouTube player, **not** the OneTone landing page):

```text
https://www.onetone.app/lookon-yt-player.html?v=M7lc1UVf-VE
```

4. Reload Lookon → sidepanel **播放**. Chain:

   1. Sidepanel → HTTPS middle page → YouTube (in-place)
   2. On error → floating player on the forum tab
   3. Else → popup / new tab
