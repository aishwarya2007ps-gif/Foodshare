const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'donations.json');
const MAX_BODY = 3 * 1024 * 1024;
const PAGES = {
  '/': ['index.html', 'text/html'],
  '/index.html': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/script.js': ['script.js', 'text/javascript'],
};

const failures = new Map(); // wrong PIN attempts per donation

function readDonations() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function writeDonations(donations) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(donations, null, 2));
  fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

function isValidFutureDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value > today();
}

const hashPin = (pin, salt) => crypto.scryptSync(pin, salt, 32).toString('hex');
const publicView = ({ pinHash, pinSalt, ...item }) => ({
  ...item,
  claims: Array.isArray(item.claims) ? item.claims : [],
  removable: Boolean(pinHash),
});
const fail = (status, message) => Object.assign(new Error(message), { status });

function send(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY) return reject(fail(413, 'The photo is too large.'));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}') || {});
      } catch {
        reject(fail(400, 'Request body must be valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');

  if (req.method === 'GET' && Object.hasOwn(PAGES, pathname)) {
    const [file, type] = PAGES[pathname];
    const staticDir = fs.existsSync(path.join(__dirname, 'public', file))
      ? path.join(__dirname, 'public', file)
      : path.join(__dirname, file);
    const content = fs.readFileSync(staticDir);
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
    return res.end(content);
  }

  if (req.method === 'GET' && pathname === '/api/donations') {
    return send(res, 200, readDonations().filter(d => d.expiry >= today()).map(publicView));
  }

  if (req.method === 'POST' && pathname === '/api/donations') {
    const input = await readBody(req);
    const [name, location, donor, expiry, pin] = ['name', 'location', 'donor', 'expiry', 'pin']
      .map(key => String(input[key] || '').trim());
    const quantity = Number(input.quantity);
    if (!name || !location || !donor || !Number.isInteger(quantity) || quantity < 1) {
      throw fail(400, 'Please fill in the food name, quantity, location and your name.');
    }
    if (!isValidFutureDate(expiry)) throw fail(400, 'Expiry must be a date after today.');
    if (!/^\d{4,8}$/.test(pin)) throw fail(400, 'PIN must be 4 to 8 digits.');
    const image = String(input.image || '');
    if (image && (!/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(image) || image.length > 2_850_000)) {
      throw fail(400, 'Use a JPG, PNG, GIF or WebP photo under 2 MB.');
    }
    const pinSalt = crypto.randomBytes(16).toString('hex');
    const donation = {
      id: crypto.randomUUID(),
      name,
      quantity,
      location,
      donor,
      expiry,
      image,
      status: 'Available',
      claims: [],
      createdAt: new Date().toISOString(),
      pinSalt,
      pinHash: hashPin(pin, pinSalt),
    };
    writeDonations([...readDonations(), donation]);
    return send(res, 201, publicView(donation));
  }

  const claimMatch = pathname.match(/^\/api\/donations\/([\w-]+)\/claim$/);
  if (req.method === 'POST' && claimMatch) {
    const input = await readBody(req);
    const receiverName = String(input.receiverName || '').trim();
    const packets = Number(input.packets ?? 1);
    if (!receiverName) throw fail(400, 'Please enter your name to claim food.');
    if (!Number.isInteger(packets) || packets < 1) {
      throw fail(400, 'Packets must be a whole number of at least 1.');
    }

    const donations = readDonations();
    const index = donations.findIndex(d => d.id === claimMatch[1]);
    if (index === -1) throw fail(404, 'This listing was not found.');

    const item = donations[index];
    const currentQty = Number(item.quantity || 0);
    if (item.status !== 'Available' || currentQty <= 0) {
      throw fail(409, 'This donation is no longer available.');
    }
    if (packets > currentQty) {
      throw fail(400, `Only ${currentQty} packet(s) available.`);
    }

    const nextQty = currentQty - packets;
    const updated = {
      ...item,
      quantity: nextQty,
      status: nextQty === 0 ? 'Claimed' : 'Available',
      claims: [
        ...(Array.isArray(item.claims) ? item.claims : []),
        { receiverName, packets, claimedAt: new Date().toISOString() },
      ],
    };

    donations[index] = updated;
    writeDonations(donations);
    return send(res, 200, publicView(updated));
  }

  const match = pathname.match(/^\/api\/donations\/([\w-]+)$/);
  if (req.method === 'DELETE' && match) {
    const { pin } = await readBody(req);
    const donations = readDonations();
    const item = donations.find(d => d.id === match[1]);
    if (!item) throw fail(404, 'This listing was already removed.');
    if (!item.pinHash) throw fail(403, 'This old listing has no PIN.');
    let record = failures.get(item.id);
    if (!record || Date.now() > record.until) record = { count: 0, until: Date.now() + 15 * 60 * 1000 };
    if (record.count >= 5) throw fail(429, 'Too many wrong PINs. Try again in 15 minutes.');
    if (hashPin(String(pin || ''), item.pinSalt) !== item.pinHash) {
      record.count++;
      failures.set(item.id, record);
      throw fail(403, 'Wrong PIN.');
    }
    writeDonations(donations.filter(d => d !== item));
    return send(res, 200, { removed: true });
  }

  throw fail(404, 'Route not found.');
}

http.createServer((req, res) => {
  handle(req, res).catch(error => {
    if (!error.status) console.error(error);
    send(res, error.status || 500, { error: error.status ? error.message : 'Something went wrong on the server.' });
  });
}).listen(PORT, () => console.log(`FoodShare running at http://localhost:${PORT}`));
