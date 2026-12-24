# Abu’z 14 search setup

## Implemented locally

- `/robots.txt` and `/sitemap.xml` are generated from the live catalogue. Archived products are omitted. The local preview is `noindex` and robots-disallowed. A production HTTPS deployment allows the public catalogue and lists its sitemap.
- Home, category (`/categories/<name>`) and product (`/products/<id>-<name>`) pages have their own title, description, canonical URL, Open Graph image/text and Twitter card metadata. Old slugs, trailing slashes and `/index.html` redirect permanently to current canonical paths.
- Product pages include server-generated `Product` and `Offer` JSON-LD using the actual database price in BDT. `InStock`/`OutOfStock` is emitted only when stock or unavailability is known; unknown stock is not claimed to be available. Breadcrumb JSON-LD is present on product and category pages. No ratings or reviews are generated.
- The home page includes `Florist` structured data for Abu’z 14 and the phone already displayed on the site. The full shop address is deliberately omitted until the owner confirms it.
- Images have names as alt text, with product pages using the catalogue descriptions. Category links are ordinary anchors so crawlers can discover them without clicking buttons.
- The product interface still uses its existing JavaScript rendering, while each product has a direct, crawlable server URL and page-specific metadata. Google’s URL Inspection live test should confirm rendered product content after launch.

## Owner actions before indexing

1. Put the complete Node website on a public HTTPS domain with persistent database storage. Set `NODE_ENV=production` and `ABUZ14_ORIGIN` to that exact origin. Localhost cannot be indexed. The same origin must satisfy the payment gateway configuration separately.
2. Confirm the exact shop street address, city, region and postcode. Put them in the `ABUZ14_BUSINESS_*` environment variables. The existing phone `+8801612209318` matches the site footer and a [public Abu’z 14 listing](https://www.evepla.com/BD/Dhaka/729291010258439/Abu%27z-14); confirm it is still the preferred contact.
3. If the owner has a Google Business Profile, provide its public URL for `ABUZ14_GOOGLE_BUSINESS_PROFILE_URL` and add the new website URL to the profile. Ensure name, address and phone match the profile exactly.
4. Verify ownership of the public domain in Google Search Console. For HTML-tag verification, copy only the token into `GOOGLE_SITE_VERIFICATION` and redeploy. DNS verification is also possible outside this app.
5. Submit `https://<your-domain>/sitemap.xml` in Search Console. Use URL Inspection on the homepage and several product/category URLs, then review the Page indexing and merchant listing reports. Fix any errors after Google crawls the site. A sitemap submission does not guarantee indexing or ranking.

## Notes

Google’s own guidance recommends crawlable links for JavaScript sites, canonical URLs, and accurate product markup. These settings cannot submit a sitemap or inspect indexing until a public domain and verified Search Console owner account exist.

References: [JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), [canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), [product markup](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing), [Search Console](https://developers.google.com/search/docs/monitor-debug/search-console-start).
