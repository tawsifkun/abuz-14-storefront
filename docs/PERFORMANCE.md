# Performance review — Abu’z 14

## Changes made

- Converted the 16 supplied product photos into 360, 720 and 1200 pixel WebP versions. The original PNGs remain as editing sources. No image conversion package was added to the site.
- Replaced embedded base64 photos in the HTML with image URLs. The hero uses a larger desktop image and a smaller mobile image. Product images use responsive `srcset` choices and reserve their width and height to reduce layout shifts.
- Lazy loaded product grid images below the initial view, while prioritizing the main product detail photo. Added asynchronous decoding and kept the existing loading placeholders.
- Reduced cart updates that previously rebuilt the entire product grid. The catalog now fetches product images in one database query instead of a query for each product.
- Load the owner dashboard JavaScript only when the Admin button is opened. This removes a 21.5 KB script (6.9 KB gzipped) from ordinary storefront visits. The owner sign-in screen was checked after the change.
- Added gzip for HTML and JavaScript, conditional requests with ETags, and one-day browser caching for static images. The app continues to avoid remote font downloads and has no new runtime dependency.

## Measurements

| Item | Before | After |
| --- | ---: | ---: |
| Homepage HTML source | about 5.34 MB | 23 KB; 8.1 KB gzipped over HTTP |
| Owner dashboard JavaScript on storefront visits | 21.5 KB (6.9 KB gzipped) | deferred until Admin is opened |
| 16 original PNG photos | 30.37 MB | retained only as editing sources |
| 16 storefront photos at 720-pixel size | full originals | 764 KB total as WebP |
| 16 storefront photos at 360-pixel size | full originals | 283 KB total as WebP |
| 16 detail photos at 1200-pixel size | full originals | 1.47 MB total as WebP |
| Header logo | 660 KB | 41 KB |

The transfer figures above are file sizes, not a full page download. Browsers load only the images needed for the current view. A local browser check found all 16 catalog images and the logo loading; the 390-pixel mobile layout had no horizontal overflow. Product details and the deferred owner sign-in screen opened correctly. Static image requests returned a one-day cache policy and conditional revalidation returned HTTP 304. The automated application test suite passed 37/37 tests after the changes.

## Core Web Vitals and Lighthouse

LCP, INP and CLS have **not** been assigned scores here. The site currently runs at `127.0.0.1`, so Google PageSpeed Insights cannot fetch it and no public Chrome UX Report field data exists. The available automated Chrome launch aborted in this environment, so a trustworthy Lighthouse mobile/desktop score was not produced. An INP field measurement also needs real visitor interactions; a synthetic click is not a substitute.

Once the site is deployed to a public HTTPS URL, run PageSpeed Insights for the homepage, a product page and checkout on both mobile and desktop. Run Lighthouse in Chrome DevTools against the same pages, and record LCP, CLS, total blocking time and accessibility. Review actual INP in Search Console or PageSpeed field data once enough visitors have used the site. Recheck after the final logo, hosting and third-party integrations are added.

## Deployment notes

Serve WebP images with `image/webp`. Preserve gzip and `Vary: Accept-Encoding` if a CDN sits in front of the Node server. Cache the static image paths; avoid caching checkout, admin and order data. Keep originals out of the public CDN package when packaging the site, while retaining them in a private source archive.
