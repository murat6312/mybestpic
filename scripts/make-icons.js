// Usage: node scripts/make-icons.js assets
// Generates Golden Frame app, adaptive, monochrome, splash and notification icons as PNGs.
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const OUT = process.argv[2];
if (!OUT) throw new Error('usage: node make-icons.js <assets dir>');

const INDIGO = '#4F46E5';
const VIOLET = '#9333EA';

const gradientDefs = `
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#6366F1"/>
    <stop offset="0.55" stop-color="${INDIGO}"/>
    <stop offset="1" stop-color="${VIOLET}"/>
  </linearGradient>
  <linearGradient id="spark" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#F59E0B"/>
    <stop offset="1" stop-color="#F97316"/>
  </linearGradient>`;

/** Concave four-point sparkle centred on (cx, cy). */
function sparkle(cx, cy, r) {
  return `M ${cx} ${cy - r} Q ${cx} ${cy} ${cx + r} ${cy} Q ${cx} ${cy} ${cx} ${cy + r} Q ${cx} ${cy} ${cx - r} ${cy} Q ${cx} ${cy} ${cx} ${cy - r} Z`;
}

/**
 * Three fanned photo cards; the front one has film perforations (it came from a video)
 * and a sparkle (the best frame). Drawn in a 1024 box around (512, 512), scaled by s.
 */
function cards({ s = 1, mono = false } = {}) {
  const w = 430 * s;
  const h = 560 * s;
  const rx = 56 * s;
  const x = 512 - w / 2;
  const y = 512 - h / 2;
  const back = mono ? 'white' : 'white';
  const holes = [];
  const holeW = 26 * s;
  const holeH = 34 * s;
  for (let i = 0; i < 6; i++) {
    const hy = y + 70 * s + i * ((h - 140 * s - holeH) / 5);
    holes.push(`<rect x="${x + 26 * s}" y="${hy}" width="${holeW}" height="${holeH}" rx="${8 * s}"/>`);
    holes.push(`<rect x="${x + w - 26 * s - holeW}" y="${hy}" width="${holeW}" height="${holeH}" rx="${8 * s}"/>`);
  }
  const holeFill = mono ? 'black' : '#C7D2FE';
  const sparkFill = mono ? 'black' : 'url(#spark)';
  return `
  <g>
    ${mono ? "" : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${back}" opacity="0.35" transform="rotate(-16 512 ${512 + 120 * s})"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${back}" opacity="0.6" transform="rotate(12 512 ${512 + 120 * s})"/>`}
    ${mono ? '' : `<rect x="${x}" y="${y + 10 * s}" width="${w}" height="${h}" rx="${rx}" fill="#1E1B4B" opacity="0.18"/>`}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="white"/>
    <g fill="${holeFill}">${holes.join('')}</g>
    <path d="${sparkle(512, 500 * 1, 150 * s)}" fill="${sparkFill}"/>
    <path d="${sparkle(512 + 105 * s, 500 - 120 * s, 46 * s)}" fill="${sparkFill}"/>
  </g>`;
}

function svg(body, { size = 1024, background = false } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  <defs>${gradientDefs}</defs>
  ${background ? '<rect width="1024" height="1024" fill="url(#bg)"/>' : ''}
  ${body}
</svg>`;
}

function render(name, markup, size = 1024) {
  const png = new Resvg(markup, { fitTo: { mode: 'width', value: size } }).render().asPng();
  fs.writeFileSync(path.join(OUT, name), png);
  console.log(name, size, png.length);
}

// For monochrome variants the cut-outs are drawn black and turned transparent with a mask.
function monoMarkup(s) {
  return svg(`<mask id="m"><rect width="1024" height="1024" fill="black"/>${cards({ s, mono: true })}</mask>
  <rect width="1024" height="1024" fill="white" mask="url(#m)"/>`);
}

// iOS / store icon: full-bleed square, no transparency.
render('icon.png', svg(cards({ s: 1 }), { background: true }));
// Android adaptive: content inside the central 66% safe zone.
render('android-icon-foreground.png', svg(cards({ s: 0.82 })));
render('android-icon-background.png', svg('', { background: true }));
render('android-icon-monochrome.png', monoMarkup(0.82));
// Splash: white cards on the brand colour (background set in app.json).
render('splash-icon.png', svg(cards({ s: 0.9 })));
// Android notification icon: white silhouette, transparent, 96 px.
render('notification-icon.png', svg(`<path d="${sparkle(470, 540, 380)}" fill="white"/><path d="${sparkle(760, 250, 150)}" fill="white"/>`), 96);
render('favicon.png', svg(cards({ s: 1 }), { background: true }), 48);
