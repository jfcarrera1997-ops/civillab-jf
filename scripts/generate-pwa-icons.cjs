const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ table[(c ^ buf[i]) & 0xff];
  }
  return (c ^ 0xffffffff) >>> 0;
}
const table = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  table[i] = c;
}

function createChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makePng(width, height, getPixel) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (1 + width * 4));
  let offset = 0;
  for (let y = 0; y < height; y++) {
    raw[offset++] = 0; // Filter: None
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = getPixel(x, y, width, height);
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a;
    }
  }

  const idatData = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    createChunk('IHDR', ihdr),
    createChunk('IDAT', idatData),
    createChunk('IEND', Buffer.alloc(0))
  ]);
}

// Procedural rendering of CivilLab brand badge
function drawCivilLabIcon(x, y, w, h, isMaskable = false) {
  const nx = x / w; // 0..1
  const ny = y / h; // 0..1
  const cx = 0.5;
  const cy = 0.5;
  const dx = nx - cx;
  const dy = ny - cy;
  const dist = Math.sqrt(dx * dx + dy * dy);

  // Background
  let r = 15, g = 23, b = 42, a = 255; // #0f172a
  if (!isMaskable) {
    // Rounded squircle mask for standard icon
    const cornerR = 0.22;
    const qx = Math.max(0, Math.abs(dx) - (0.5 - cornerR));
    const qy = Math.max(0, Math.abs(dy) - (0.5 - cornerR));
    const cornerDist = Math.sqrt(qx * qx + qy * qy);
    if (cornerDist > cornerR) {
      return [0, 0, 0, 0]; // Transparent outside squircle
    }
  }

  // Gradient bg towards bottom
  const bgGrad = 15 + Math.floor(ny * 18);
  r = bgGrad; g = bgGrad + 8; b = bgGrad + 24;

  // Scale factor for content
  const scale = isMaskable ? 0.72 : 0.88;
  const sx = (nx - 0.5) / scale + 0.5;
  const sy = (ny - 0.5) / scale + 0.5;

  // Inside content area
  if (sx >= 0 && sx <= 1 && sy >= 0 && sy <= 1) {
    // Shield boundary
    const shieldTop = 0.15;
    const shieldBottom = 0.85;
    const shieldLeft = 0.18;
    const shieldRight = 0.82;

    if (sy >= shieldTop && sy <= shieldBottom && sx >= shieldLeft && sx <= shieldRight) {
      // Shield curve
      const yRel = (sy - shieldTop) / (shieldBottom - shieldTop);
      let maxWidth = 0.32;
      if (yRel > 0.4) {
        maxWidth = 0.32 * (1 - Math.pow((yRel - 0.4) / 0.6, 1.8));
      }
      if (Math.abs(sx - 0.5) <= maxWidth) {
        // Shield background
        r = 30; g = 41; b = 59; // slate-800
        
        // Hard hat dome (sy between 0.28 and 0.52, sx between 0.30 and 0.70)
        const hatDx = (sx - 0.5) / 0.18;
        const hatDy = (sy - 0.48) / 0.18;
        if (sy <= 0.48 && (hatDx * hatDx + hatDy * hatDy) <= 1.0) {
          // Emerald hat
          r = 16; g = 185; b = 129; // #10b981
          if (sy < 0.35) {
            r = 52; g = 211; b = 153; // highlight #34d399
          }
        }

        // Hard hat brim (sy around 0.47 to 0.52)
        if (sy >= 0.47 && sy <= 0.52 && Math.abs(sx - 0.5) <= 0.24) {
          r = 5; g = 150; b = 105; // #059669
        }

        // Concrete test cylinder (sy 0.56 to 0.78, sx 0.40 to 0.60)
        if (sy >= 0.56 && sy <= 0.78 && Math.abs(sx - 0.5) <= 0.11) {
          r = 2; g = 132; b = 199; // #0284c7
          // ASTM stress lines across cylinder
          if (Math.abs(sy - 0.62) < 0.008 || Math.abs(sy - 0.68) < 0.008 || Math.abs(sy - 0.74) < 0.008) {
            r = 255; g = 255; b = 255;
          }
        }

        // Quality check badge (circle at sx 0.66, sy 0.68)
        const badgeDist = Math.sqrt(Math.pow(sx - 0.66, 2) + Math.pow(sy - 0.68, 2));
        if (badgeDist <= 0.09) {
          r = 16; g = 185; b = 129; // Emerald badge
          if (badgeDist > 0.075) {
            r = 15; g = 23; b = 42; // border
          }
        }
      }
    }
  }

  return [r, g, b, a];
}

const publicDir = path.resolve(__dirname, '../public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

console.log('Generating PWA icons...');
const icon192 = makePng(192, 192, (x, y, w, h) => drawCivilLabIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), icon192);

const icon512 = makePng(512, 512, (x, y, w, h) => drawCivilLabIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), icon512);

const iconMaskable = makePng(512, 512, (x, y, w, h) => drawCivilLabIcon(x, y, w, h, true));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), iconMaskable);

const appleIcon = makePng(180, 180, (x, y, w, h) => drawCivilLabIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), appleIcon);

const favicon = makePng(64, 64, (x, y, w, h) => drawCivilLabIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'favicon.ico'), favicon);

console.log('PWA icons generated successfully:');
fs.readdirSync(publicDir).forEach(f => console.log(' -', f));
