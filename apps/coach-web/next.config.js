const fs = require('node:fs');
const path = require('node:path');

// my-gi.app is the public website in apps/website. Coach Web answers for that
// address, so copy the site in here each time Coach Web is built.
const website = path.join(__dirname, '..', 'website');
const copied = path.join(__dirname, 'public', 'site');
if (fs.existsSync(website)) {
  fs.rmSync(copied, { recursive: true, force: true });
  for (const name of ['index.html', 'styles.css', 'site.js', 'img']) {
    fs.cpSync(path.join(website, name), path.join(copied, name), { recursive: true });
  }
}

const onPublicSite = [{ type: 'host', value: '(?:www\\.)?my-gi\\.app' }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@openmat/shared'],
  reactStrictMode: true,
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', has: onPublicSite, destination: '/site/index.html' },
        { source: '/styles.css', has: onPublicSite, destination: '/site/styles.css' },
        { source: '/site.js', has: onPublicSite, destination: '/site/site.js' },
        { source: '/img/:file', has: onPublicSite, destination: '/site/img/:file' },
      ],
    };
  },
};

module.exports = nextConfig;
