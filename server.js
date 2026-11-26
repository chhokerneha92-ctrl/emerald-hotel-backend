/**
 * Emerald Hotel Essentials - Production Express Backend
 * Ready for deployment on Render.com & connection to Vercel frontend
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('node:path');
const crypto = require('node:crypto');

const app = express();
const PORT = process.env.PORT || 5000;
const DB_FILE = path.join(__dirname, 'emerald.db');

// ==========================================
// 1. CORS CONFIGURATION
// ==========================================
// Configured to allow live Vercel domains, local dev servers, and FRONTEND_URL env var
const allowedOrigins = [
  'https://vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000'
];

if (process.env.FRONTEND_URL) {
  // Support comma-separated URLs or single URL
  process.env.FRONTEND_URL.split(',').forEach(u => {
    const trimmed = u.trim().replace(/\/$/, '');
    if (trimmed && !allowedOrigins.includes(trimmed)) {
      allowedOrigins.push(trimmed);
    }
  });
}

const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
    if (!origin) return callback(null, true);

    // Allow exact matches in allowedOrigins
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // Allow any Vercel deployment preview or production domain (*.vercel.app)
    if (/^https:\/\/[a-zA-Z0-9_-]+\.vercel\.app$/.test(origin)) {
      return callback(null, true);
    }

    // Allow Render internal calls
    if (/^https:\/\/[a-zA-Z0-9_-]+\.onrender\.com$/.test(origin)) {
      return callback(null, true);
    }

    // Otherwise allow for development if not in strict mode, or reject
    if (process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }

    callback(new Error(`CORS policy: Origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Body Parser Middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Request Logging in non-production
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== 'production') {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  }
  next();
});

// ==========================================
// 2. DATABASE INITIALIZATION (SQLite + Fallback)
// ==========================================
let db = null;
let useFallback = false;

try {
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(DB_FILE);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      hotel_name TEXT NOT NULL,
      hotel_type TEXT DEFAULT 'Boutique Hotel',
      email TEXT UNIQUE NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at DATETIME NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quote_code TEXT UNIQUE NOT NULL,
      user_id INTEGER,
      hotel_name TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      rooms_count INTEGER DEFAULT 0,
      notes TEXT,
      items_json TEXT NOT NULL,
      estimated_total REAL NOT NULL,
      status TEXT DEFAULT 'Under Review',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sample_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      hotel_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_sync (
      user_id INTEGER PRIMARY KEY,
      cart_json TEXT DEFAULT '{}',
      wishlist_json TEXT DEFAULT '[]',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price REAL NOT NULL,
      original_price REAL NOT NULL,
      rating INTEGER NOT NULL,
      image TEXT NOT NULL,
      description TEXT NOT NULL
    );
  `);

  // Pre-seed catalog products if table is empty
  const count = db.prepare('SELECT COUNT(*) as count FROM products').get().count;
  if (count === 0) {
    const insertProduct = db.prepare(`
      INSERT INTO products (id, name, category, price, original_price, rating, image, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const initialProducts = [
      [1, 'Daffodil Shampoo', 'Shampoo · 30 ml', 6, 8, 5, 'https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?auto=format&fit=crop&w=900&q=85', 'Gentle everyday shampoo in a 30 ml bottle for guest bathrooms. Minimum order 500 units.'],
      [2, 'Silk Conditioner', 'Conditioner · 30 ml', 6, 8, 5, 'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85', 'Smoothing conditioner in a 30 ml bottle. Minimum order 500 units.'],
      [3, 'Fresh Body Wash', 'Body Wash · 30 ml', 6, 8, 4, 'https://images.unsplash.com/photo-1556229010-6c3f2c9ca5f8?auto=format&fit=crop&w=900&q=85', 'Soft-lather body wash in a 30 ml bottle. Minimum order 500 units.'],
      [4, 'Emerald Body Soap', 'Body Soap', 12, 15, 5, 'https://images.pexels.com/photos/31865248/pexels-photo-31865248.jpeg?auto=compress&cs=tinysrgb&w=900', 'Wrapped body soap bar with your hotel’s branding available. Minimum order 1000 units.'],
      [5, 'Classic Guest Kit', 'Custom Kit', 28, 35, 5, 'https://images.unsplash.com/photo-1601049541289-9b1b7bbbfe19?auto=format&fit=crop&w=900&q=85', 'Shampoo, conditioner, body wash and soap in a styled box, made for each guest room.'],
      [6, 'Resort Kit', 'Custom Kit', 34, 42, 5, 'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85', 'A kit matched to beachside and hill resorts, with colours and scent chosen for the location.'],
      [7, 'Heritage Kit', 'Custom Kit', 38, 46, 4, 'https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?auto=format&fit=crop&w=900&q=85', 'A kit styled to match heritage and boutique properties.'],
      [8, 'Business Stay Kit', 'Custom Kit', 24, 30, 4, 'https://images.pexels.com/photos/31865248/pexels-photo-31865248.jpeg?auto=compress&cs=tinysrgb&w=900', 'A compact kit for city and business hotels.']
    ];
    for (const p of initialProducts) insertProduct.run(...p);
  }

  // Pre-seed sample admin hotelier if empty
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount === 0) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync('admin123', salt, 100000, 64, 'sha512').toString('hex');
    db.prepare(`
      INSERT INTO users (name, hotel_name, hotel_type, email, phone, password_hash, salt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('Rajesh GM', 'Grand Palace Resort', 'Resort & Spa', 'rajesh@grandpalace.com', '+91 9876543210', hash, salt);
  }
} catch (e) {
  console.warn('SQLite init warning, in-memory fallback enabled:', e.message);
  useFallback = true;
}

// In-Memory fallback store
const memoryStore = {
  users: [{ id: 1, name: 'Rajesh GM', hotel_name: 'Grand Palace Resort', hotel_type: 'Resort & Spa', email: 'rajesh@grandpalace.com', phone: '+91 9876543210', password_hash: '', salt: '' }],
  sessions: {},
  quotes: [],
  samples: [],
  sync: {}
};

// Security Helpers
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

function verifyPassword(password, hash, salt) {
  if (!hash || !salt) return password === 'admin123';
  const verify = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(verify, 'hex'));
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function getAuthenticatedUser(req) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.substring(7).trim();
  if (!token) return null;

  if (!useFallback && db) {
    return db.prepare(`
      SELECT s.token, s.expires_at, u.id, u.name, u.hotel_name, u.hotel_type, u.email, u.phone
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > datetime('now')
    `).get(token) || null;
  } else {
    const s = memoryStore.sessions[token];
    if (s && s.expires_at > Date.now()) {
      return memoryStore.users.find(u => u.id === s.user_id) || null;
    }
    return null;
  }
}

// ==========================================
// 3. RENDER HEALTH CHECK ROUTES
// ==========================================
// Primary health-check route (GET /) for Render verification
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'Emerald Hotel Essentials Backend API',
    environment: process.env.NODE_ENV || 'production',
    renderCompatible: true,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', uptime: process.uptime() });
});

// ==========================================
// 4. API ROUTES
// ==========================================

// Catalog products
app.get('/api/products', (req, res) => {
  if (!useFallback && db) {
    const products = db.prepare('SELECT id, name, category, price, original_price, rating, image, description FROM products').all();
    return res.status(200).json({ success: true, products });
  }
  return res.status(200).json({ success: true, products: [] });
});

// Hotelier Registration
app.post('/api/auth/register', (req, res) => {
  const { name, hotel_name, hotel_type, email, phone, password } = req.body;
  if (!name || !hotel_name || !email || !password) {
    return res.status(400).json({ success: false, error: 'Name, hotel name, email, and password are required.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return res.status(400).json({ success: false, error: 'Please enter a valid business email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
  }

  const cleanEmail = email.toLowerCase().trim();

  if (!useFallback && db) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists. Please sign in.' });
    }

    const { hash, salt } = hashPassword(password);
    const result = db.prepare(`
      INSERT INTO users (name, hotel_name, hotel_type, email, phone, password_hash, salt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(name.trim(), hotel_name.trim(), (hotel_type || 'Boutique Hotel').trim(), cleanEmail, (phone || '').trim(), hash, salt);

    const userId = Number(result.lastInsertRowid);
    const token = generateToken();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime(\'now\', \'+30 days\'))').run(token, userId);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      user: { id: userId, name: name.trim(), hotel_name: hotel_name.trim(), hotel_type: hotel_type || 'Boutique Hotel', email: cleanEmail, phone: phone || '' }
    });
  } else {
    const id = Date.now();
    const token = generateToken();
    const user = { id, name: name.trim(), hotel_name: hotel_name.trim(), hotel_type: hotel_type || 'Boutique Hotel', email: cleanEmail, phone: phone || '' };
    memoryStore.users.push(user);
    memoryStore.sessions[token] = { user_id: id, expires_at: Date.now() + 30 * 86400 * 1000 };
    return res.status(201).json({ success: true, message: 'Account created successfully', token, user });
  }
});

// Hotelier Login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ success: false, error: 'Email and password are required.' });
  }

  const cleanEmail = email.toLowerCase().trim();

  if (!useFallback && db) {
    const user = db.prepare('SELECT id, name, hotel_name, hotel_type, email, phone, password_hash, salt FROM users WHERE email = ?').get(cleanEmail);
    if (!user || !verifyPassword(password, user.password_hash, user.salt)) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const token = generateToken();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime(\'now\', \'+30 days\'))').run(token, user.id);

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully',
      token,
      user: { id: user.id, name: user.name, hotel_name: user.hotel_name, hotel_type: user.hotel_type, email: user.email, phone: user.phone }
    });
  } else {
    const user = memoryStore.users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user || (password !== 'admin123' && user.password && user.password !== password)) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }
    const token = generateToken();
    memoryStore.sessions[token] = { user_id: user.id, expires_at: Date.now() + 30 * 86400 * 1000 };
    return res.status(200).json({ success: true, token, user });
  }
});

// Logout
app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (!useFallback && db) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    } else {
      delete memoryStore.sessions[token];
    }
  }
  res.status(200).json({ success: true, message: 'Logged out successfully' });
});

// Current User Session
app.get('/api/auth/me', (req, res) => {
  const authUser = getAuthenticatedUser(req);
  if (!authUser) {
    return res.status(401).json({ success: false, error: 'Not authenticated' });
  }

  let quotes = [];
  let cart = {};
  let wishlist = [];

  if (!useFallback && db) {
    quotes = db.prepare('SELECT id, quote_code, hotel_name, contact_name, rooms_count, estimated_total, status, items_json, created_at FROM quotes WHERE user_id = ? ORDER BY id DESC LIMIT 10').all(authUser.id);
    const sync = db.prepare('SELECT cart_json, wishlist_json FROM user_sync WHERE user_id = ?').get(authUser.id);
    if (sync) {
      cart = JSON.parse(sync.cart_json || '{}');
      wishlist = JSON.parse(sync.wishlist_json || '[]');
    }
  } else {
    quotes = memoryStore.quotes.filter(q => q.user_id === authUser.id);
    cart = (memoryStore.sync[authUser.id] && memoryStore.sync[authUser.id].cart) || {};
    wishlist = (memoryStore.sync[authUser.id] && memoryStore.sync[authUser.id].wishlist) || [];
  }

  return res.status(200).json({
    success: true,
    user: { id: authUser.id, name: authUser.name, hotel_name: authUser.hotel_name, hotel_type: authUser.hotel_type, email: authUser.email, phone: authUser.phone },
    quotes: quotes.map(q => ({ ...q, items: typeof q.items_json === 'string' ? JSON.parse(q.items_json) : (q.items || []) })),
    cart,
    wishlist
  });
});

// Submit Quote Request
app.post('/api/quotes', (req, res) => {
  const body = req.body;
  const authUser = getAuthenticatedUser(req);

  const hotelName = body.hotel_name || (authUser && authUser.hotel_name) || '';
  const contactName = body.contact_name || (authUser && authUser.name) || '';
  const email = body.email || (authUser && authUser.email) || '';
  const phone = body.phone || (authUser && authUser.phone) || '';
  const roomsCount = parseInt(body.rooms_count, 10) || 0;
  const notes = body.notes || '';
  const items = Array.isArray(body.items) ? body.items : [];
  const estimatedTotal = parseFloat(body.estimated_total) || 0;

  if (!hotelName.trim() || !contactName.trim() || !email.trim()) {
    return res.status(400).json({ success: false, error: 'Hotel name, contact name, and email are required to request a quote.' });
  }
  if (items.length === 0) {
    return res.status(400).json({ success: false, error: 'Your quote bag is empty. Add products before requesting a quote.' });
  }

  const quoteCode = `EMQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  if (!useFallback && db) {
    db.prepare(`
      INSERT INTO quotes (quote_code, user_id, hotel_name, contact_name, email, phone, rooms_count, notes, items_json, estimated_total, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Under Review')
    `).run(quoteCode, authUser ? authUser.id : null, hotelName.trim(), contactName.trim(), email.trim(), phone.trim(), roomsCount, notes.trim(), JSON.stringify(items), estimatedTotal);
  } else {
    memoryStore.quotes.unshift({
      id: Date.now(),
      quote_code: quoteCode,
      user_id: authUser ? authUser.id : null,
      hotel_name: hotelName.trim(),
      contact_name: contactName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      rooms_count: roomsCount,
      notes: notes.trim(),
      items,
      estimated_total: estimatedTotal,
      status: 'Under Review',
      created_at: new Date().toISOString()
    });
  }

  return res.status(201).json({
    success: true,
    message: 'Your hotel quote request has been received. Our hospitality team will prepare your proposal.',
    quote_code: quoteCode
  });
});

// Get User's Quotes
app.get('/api/quotes', (req, res) => {
  const authUser = getAuthenticatedUser(req);
  if (!authUser) {
    return res.status(401).json({ success: false, error: 'Authentication required to view past quotes.' });
  }

  let quotes = [];
  if (!useFallback && db) {
    quotes = db.prepare('SELECT id, quote_code, hotel_name, contact_name, rooms_count, estimated_total, status, items_json, created_at FROM quotes WHERE user_id = ? ORDER BY id DESC').all(authUser.id);
  } else {
    quotes = memoryStore.quotes.filter(q => q.user_id === authUser.id);
  }

  return res.status(200).json({
    success: true,
    quotes: quotes.map(q => ({ ...q, items: typeof q.items_json === 'string' ? JSON.parse(q.items_json) : (q.items || []) }))
  });
});

// Sample Kit Requests
app.post('/api/samples', (req, res) => {
  const { email, hotel_name } = req.body;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return res.status(400).json({ success: false, error: 'Please enter a valid hotel email address.' });
  }

  if (!useFallback && db) {
    db.prepare('INSERT INTO sample_requests (email, hotel_name) VALUES (?, ?)').run(email.toLowerCase().trim(), (hotel_name || '').trim());
  } else {
    memoryStore.samples.push({ email, hotel_name, created_at: new Date().toISOString() });
  }

  return res.status(201).json({
    success: true,
    message: 'Sample kit request received. We will connect with you shortly.'
  });
});

// User Cart / Wishlist Synchronization
app.post('/api/user-sync', (req, res) => {
  const authUser = getAuthenticatedUser(req);
  if (!authUser) return res.status(401).json({ success: false, error: 'Authentication required' });
  const { cart, wishlist } = req.body;

  if (!useFallback && db) {
    db.prepare(`
      INSERT INTO user_sync (user_id, cart_json, wishlist_json, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        cart_json = excluded.cart_json,
        wishlist_json = excluded.wishlist_json,
        updated_at = datetime('now')
    `).run(authUser.id, JSON.stringify(cart || {}), JSON.stringify(wishlist || []));
  } else {
    memoryStore.sync[authUser.id] = { cart, wishlist };
  }

  return res.status(200).json({ success: true, message: 'Sync complete' });
});

// 404 Handler for undefined API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: `API route ${req.originalUrl} not found` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: process.env.NODE_ENV !== 'production' ? err.message : undefined
  });
});

// ==========================================
// 5. SERVER STARTUP
// ==========================================
app.listen(PORT, '0.0.0.0', () => {
  console.log(`====================================================`);
  console.log(` Emerald Hotel Essentials Backend API`);
  console.log(` Port: ${PORT}`);
  console.log(` Environment: ${process.env.NODE_ENV || 'production'}`);
  console.log(` Health check: http://localhost:${PORT}/`);
  console.log(` Allowed Origins: ${allowedOrigins.join(', ')}`);
  console.log(`====================================================`);
});
