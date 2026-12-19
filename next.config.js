const isDev = process.env.NODE_ENV === "development";

const withPWA = require('next-pwa')({
  dest: 'public',
  register: true,
  skipWaiting: true,
  disable: isDev,
  publicExcludes: ['!noprecache/**/*', '!data/sultan-kudarat/**/*'],
  buildExcludes: [
    ({ asset, compilation }) => ['voter-editor', 'voter-qr', 'voter-map-panel', 'voter-map-tilt'].some((name) => (
      compilation.namedChunkGroups.get(name)?.chunks.some(
        (chunk) => !chunk.canBeInitial() && chunk.files.has(asset.name),
      )
    )),
  ],
  runtimeCaching: [
    {
      urlPattern: ({ url }) => (
        url.hostname === 'ibasemaps-api.arcgis.com' ||
        /^\/api\/(?:dashboard\/voter-insights|recipients\/(?:list|map))\/?$/.test(url.pathname) ||
        /\/admin\/household-tagging\//.test(url.pathname) ||
        /\/bow\/(?:dashboard\/voter-insights|households(?:\/\d+(?:\/assistance-visits)?)?|voters(?:\/map|\/\d+\/(?:household|assistance-history))?)\/?$/.test(url.pathname)
      ),
      handler: 'NetworkOnly',
    },
    ...require('next-pwa/cache'),
  ],
})

module.exports = withPWA({

  reactStrictMode: false,
  trailingSlash: true,
  // next.js config
  // reactStrictMode: true, 
})


// const withPWA = require("next-pwa");


// module.exports = withPWA({
//   reactStrictMode: false,
//   trailingSlash: true,
//   pwa: {
//     dest: "public",
//     register: true,
//     skipWaiting: true,
//   },
// });



// /** @type {import('next').NextConfig} */
// const nextConfig = {
//   reactStrictMode: false,
//   // swcMinify: true,
//   // experimental: {
//   //   appDir: true
//   // },

//   trailingSlash: true
// }

// module.exports = nextConfig
