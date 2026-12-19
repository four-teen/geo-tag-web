# eedo-frontend
eedo-frontend

Deployment refresh

For optimized local loading, run `npm run build` and then `npm start`.
Use `npm run dev` when you need hot reloading. Both commands use `PORT` from `.env`.

### Voter Map satellite imagery

Satellite uses the public [EOxCloudless 2016 imagery](https://cloudless.eox.at/documentation/faq) by default. It provides regional context at 10 m resolution.

For more detail, set `NEXT_PUBLIC_ARCGIS_BASEMAP_KEY` before building the web app. Use a browser API key with access to [ArcGIS World Imagery tiles](https://developers.arcgis.com/rest/basemap-styles/service-data/) and restrict it to the app's allowed referrers.
