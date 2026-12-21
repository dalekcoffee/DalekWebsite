# Midnight Café
Run `npm ci` and `npm run dev` with Node 24. Open /DalekWebsite/ or /DalekWebsite/?view=profile. The production domain remains on Carrd.

Build with `npm run build`. Serve dist at /DalekWebsite/ on port 3000 and run `npm test` with Chromium installed (set CHROME for a custom path). Smoke tests block remote calls.

For GitHub Pages select Settings → Pages → Source → GitHub Actions, then run Midnight Café under Actions. No custom domain is required.

Edit src for layouts and JSON. The catalog and original widgets are snapshots from DalekCarrdSite. Blog data is copied locally. The shared MOTD text, external icons and live services still load remotely. Artwork comes from dalek.coffee.

Automatic weather uses a fixed regional reference at DFW Airport, independent of the creator or visitor location. The browser contacts Open-Meteo only in automatic weather mode, without cookies or a referrer. The provider receives the requesting IP as part of the connection. Central time uses the America/Chicago IANA zone for Texas daylight saving rules.
