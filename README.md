# Abu'z 14 storefront

An online flower and gift shop for customers in Bangladesh, with an owner dashboard for running it.

**[View the live storefront](https://abuz14.netlify.app)**

## Screenshots

![Abu'z 14 storefront homepage on desktop](docs/screenshots/home.jpg)

| Desktop | Phone |
|---|---|
| ![Abu'z 14 storefront, further down the page](docs/screenshots/section.jpg) | <img src="docs/screenshots/mobile.jpg" alt="Abu'z 14 storefront on a phone" width="260"> |

## Why it exists

A small flower shop needs customers to browse and order easily, and the owner needs to manage stock, orders and delivery without technical help.

## Features

- Product search, categories, favourites and a shopping bag
- Prices, discounts, delivery fees and stock calculated on the server
- Owner dashboard for orders, products, coupons, delivery fees and payments
- Request limits, duplicate-order checks and honeypots against spam
- Automatic database backups with a tested restore process
- SSLCOMMERZ online payments, built but disabled until a merchant account is configured
- No third-party runtime packages

## Built with

Node.js 24, its built-in HTTP server and SQLite, and plain HTML, CSS and JavaScript.

## Getting started

You need Node.js 24.13 or newer in the 24 series.

```bash
git clone https://github.com/tawsifkun/abuz-14-storefront.git
cd abuz-14-storefront
npm start
```

Open http://127.0.0.1:4175. The database is created on first start. There is no default admin account; create your own with:

```bash
npm run admin:create
```

## Configuration

The shop runs locally without any configuration. To change settings, copy `.env.example` to `.env`. Never commit `.env`, the database or its backups.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Start the shop |
| `npm test` | Run the tests against temporary databases |
| `npm run build` | Build the storefront files |
| `npm run check:release` | Scan release files for secrets |
| `npm run backup` | Back up the database |

## Project structure

| Path | Contents |
|---|---|
| `server.mjs` | HTTP server and API |
| `lib/` | Shop, payment, admin, security and backup logic |
| `dist/` | Storefront and dashboard files served to browsers |
| `migrations/` | Database schema |
| `tests/` | Automated tests |
| `docs/` | Architecture, deployment and operations guides |

## Documentation

- [Operations guide](docs/OPERATIONS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Payments](docs/SSLCOMMERZ.md)
- [Permissions](docs/PERMISSIONS.md)

## License

The source code is available under the [MIT License](LICENSE).

**The license does not cover brand or media content.** The Abu'z 14 name, logo and product photographs belong to their owner, and may not be reused without their permission. Bundled fonts and packages keep their own licenses.
