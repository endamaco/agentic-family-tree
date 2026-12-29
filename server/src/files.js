/* The list of every file the site may serve, made once at start. A request can only name an entry of this list. */
import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const ONLINE = ['online.js', 'online.css', 'admin.js', 'pages.css'];

function* walk(dir, prefix = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) yield* walk(path.join(dir, e.name), `${prefix}${e.name}/`);
    else if (e.isFile()) yield `${prefix}${e.name}`;
  }
}

export function loadFiles(siteDir, publicDir) {
  const files = new Map();
  for (const name of walk(siteDir)) {
    const type = TYPES[path.extname(name).toLowerCase()];
    if (type) files.set(name, { file: path.join(siteDir, name), type });
  }
  for (const name of ONLINE) files.set(name, { file: path.join(publicDir, name), type: TYPES[path.extname(name)] });

  // The online extras go in here and not in site/, so the file to share stays without them.
  const html = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');
  const page = html.replace('</head>', '<link rel="stylesheet" href="online.css">\n</head>').replace('</body>', '<script src="online.js"></script>\n</body>');
  if (page.split('online.').length !== 3) throw new Error('index.html no longer looks as expected');
  files.set('index.html', { body: Buffer.from(page), type: TYPES['.html'] });
  return files;
}

/** The archive as published on the site. */
export function loadArchive(siteDir) {
  const text = fs.readFileSync(path.join(siteDir, 'data.js'), 'utf8');
  return JSON.parse(text.slice(text.indexOf('=') + 1).trim().replace(/;$/, ''));
}
