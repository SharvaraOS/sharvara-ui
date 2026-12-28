# Sharvara NAS OS — web dashboard

The web interface of [Sharvara NAS OS](https://github.com/SharvaraOS/sharvara-nas-os): a Next.js app that is exported as static
files and served by the NAS itself.

**This repository holds the dashboard only.** The rest of Sharvara NAS OS (the API, the system services, the installer) is
closed source and not included. The dashboard talks to that API under `/api/`, so on its own it builds, but it has no data to
show.

## Build

You need a recent Node.js (22.6 or newer) and npm.

```sh
npm ci
npm run typecheck
npm run check-nav
npm run build      # static site in out/
```

`npm run dev` starts a development server.

The interface text is written in English in the code; the Dutch text is in `lib/locales/nl.ts`. `npm run build` fails when
the two are out of step.

## Issues and pull requests

Bug reports and suggestions are welcome as issues. **Pull requests are not accepted for now.**
Report security problems privately, see [SECURITY.md](SECURITY.md).

## License

Copyright (c) 2026 techhack.nl.

The source code in this repository is licensed under the [GNU Affero General Public License, version 3 only](LICENSE)
(AGPL-3.0-only). The dashboard that ships inside Sharvara NAS OS is distributed by the copyright holder under the Sharvara
NAS OS license agreement; that does not change your rights to the code here.

Not covered by the AGPL:

- **The app logos in `public/app-icons/`.** They come from [dashboard-icons](https://github.com/homarr-labs/dashboard-icons)
  (Apache-2.0, see `public/app-icons/LICENSE-APACHE-2.0.txt`) and are trademarks or artwork of their projects.
- **The name "Sharvara" and its logo.** The license gives no right to use them for your own product.

Third-party npm packages are under their own licenses.
