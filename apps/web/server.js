import http from 'node:http';
import { openDatabase } from './database.js';
import { randomBytes, randomInt, createHash, createHmac, timingSafeEqual, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
const root = path.dirname(fileURLToPath(import.meta.url));
const DAY = 86400000;
const derivePassword = promisify(scrypt);
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (status, message) => {
  throw Object.assign(new Error(message), {
    status
  });
};
const id = () => randomBytes(16).toString('hex');
const clean = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const publicUser = u => ({
  id: u.id,
  name: u.name,
  college: u.college,
  age: u.age,
  course: u.course,
  year: u.year,
  bio: u.bio,
  intent: u.intent,
  exam: !!u.exam,
  photos: JSON.parse(u.photos || '[]').map(x => '/api/photos/' + x)
});
export async function createApp(options = {}) {
  const env = options.env || process.env;
  if ((env.VERCEL || env.RENDER) && !env.CODE_SECRET) throw new Error('CODE_SECRET is required in hosting environments.');
  const db = options.database || await openDatabase(env);
  await db.schema(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '',
      college TEXT NOT NULL DEFAULT '', age INTEGER NOT NULL DEFAULT 0, course TEXT NOT NULL DEFAULT '',
      year TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', intent TEXT NOT NULL DEFAULT '',
      photos TEXT NOT NULL DEFAULT '[]', exam INTEGER NOT NULL DEFAULT 0, complete INTEGER NOT NULL DEFAULT 0, created BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires BIGINT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS credentials (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, digest TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, expires BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, mime TEXT NOT NULL, bytes BYTEA NOT NULL);
    CREATE TABLE IF NOT EXISTS likes (from_id TEXT REFERENCES users(id) ON DELETE CASCADE, to_id TEXT REFERENCES users(id) ON DELETE CASCADE, note TEXT NOT NULL DEFAULT '', created BIGINT NOT NULL, PRIMARY KEY(from_id,to_id));
    CREATE TABLE IF NOT EXISTS like_actions (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, created BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY, a TEXT REFERENCES users(id) ON DELETE CASCADE, b TEXT REFERENCES users(id) ON DELETE CASCADE, created BIGINT NOT NULL, UNIQUE(a,b));
    CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, match_id TEXT REFERENCES matches(id) ON DELETE CASCADE, sender TEXT REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created BIGINT NOT NULL, seq BIGSERIAL UNIQUE);
    CREATE INDEX IF NOT EXISTS messages_match ON messages(match_id,created);
    CREATE TABLE IF NOT EXISTS blocks (from_id TEXT REFERENCES users(id) ON DELETE CASCADE, to_id TEXT REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(from_id,to_id));
    CREATE TABLE IF NOT EXISTS passes (from_id TEXT REFERENCES users(id) ON DELETE CASCADE, to_id TEXT REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(from_id,to_id));
    CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, from_id TEXT REFERENCES users(id) ON DELETE CASCADE, to_id TEXT REFERENCES users(id) ON DELETE CASCADE, reason TEXT NOT NULL, created BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS votes (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, choice TEXT NOT NULL);
  `);
  const {
    get,
    all,
    run,
    transaction
  } = db;
  const origin = env.PUBLIC_ORIGIN || env.RENDER_EXTERNAL_URL || (env.VERCEL_URL ? 'https://' + env.VERCEL_URL : 'http://localhost:3000');
  const secure = origin.startsWith('https://');
  const allowedOrigins = new Set([origin]);
  if (env.RENDER) allowedOrigins.add('https://college-love.vercel.app');
  const codeSecret = options.codeSecret || env.CODE_SECRET || randomBytes(32).toString('hex');
  const digestCode = (email, code) => createHmac('sha256', codeSecret).update(email + ':' + code).digest('hex');
  const transport = env.SMTP_HOST && env.MAIL_FROM ? nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    ...(env.SMTP_USER ? {
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS
      }
    } : {})
  }) : null;
  const sendMail = options.sendMail || (env.BREVO_API_KEY && env.MAIL_FROM ? async (email, code) => {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        sender: {name: 'Campus Love', email: env.MAIL_FROM},
        to: [{email}],
        subject: 'Your Campus Love verification code',
        textContent: 'Your verification code is ' + code + '. It expires in 10 minutes.'
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      const code = /^[a-z_]{1,50}$/.test(result?.code || '') ? result.code : 'unknown';
      console.warn('Brevo OTP request rejected', {status: response.status, code});
      throw new Error('Brevo email delivery failed.');
    }
  } : env.RESEND_API_KEY && env.MAIL_FROM ? async (email, code) => {
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({from:env.MAIL_FROM,to:[email],subject:'Your Campus Love verification code',text:'Your verification code is '+code+'. It expires in 10 minutes.'}),
      signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('Email delivery failed.');
  } : transport ? async (email, code) => transport.sendMail({
    from: env.MAIL_FROM,
    to: email,
    subject: 'Your Campus Love verification code',
    text: 'Your verification code is ' + code + '. It expires in 10 minutes.'
  }) : null);
  const domains = (env.COLLEGE_DOMAINS || 'edu,ac.in').split(',').map(x => x.trim().toLowerCase().replace(/^\./, '')).filter(Boolean);
  const allowedEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && domains.some(d => email.split('@')[1].endsWith('.' + d) || email.split('@')[1] === d);
  const blocked = async (a, b) => !!(await get('SELECT 1 FROM blocks WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)', a, b, b, a));
  const userFor = async req => {
    const bearer = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    const cookie = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('campus_session='))?.slice(15);
    const token = bearer || cookie;
    if (!token) return null;
    return (await get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.digest=? AND s.expires>?', hash(token), Date.now())) || null;
  };
  const requireUser = async req => (await userFor(req)) || fail(401, 'Sign in to continue.');
  const requireComplete = u => {
    if (!u.complete) fail(403, 'Complete your profile first.');
  };
  const matchFor = async (u, matchId) => {
    const m = await get('SELECT * FROM matches WHERE id=? AND (a=? OR b=?)', matchId, u.id, u.id);
    if (!m || (await blocked(m.a, m.b))) fail(404, 'Match not found.');
    return m;
  };
  async function rate(key, max, windowMs) {
    const now = Date.now();
    const entry = await get(`INSERT INTO rate_limits(key,n,expires) VALUES(?,1,?)
      ON CONFLICT(key) DO UPDATE SET n=CASE WHEN rate_limits.expires<? THEN 1 ELSE rate_limits.n+1 END,
      expires=CASE WHEN rate_limits.expires<? THEN excluded.expires ELSE rate_limits.expires END RETURNING n`, key, now + windowMs, now, now);
    if (entry.n > max) fail(429, 'Too many requests. Please try again later.');
    if (Math.random() < .01) {
      await run('DELETE FROM rate_limits WHERE expires<?', now);
      await run('DELETE FROM codes WHERE expires<?', now);
      await run('DELETE FROM sessions WHERE expires<?', now);
    }
  }
  async function body(req) {
    if (req.body !== undefined) {
      if (typeof req.body === 'object' && req.body !== null && !Buffer.isBuffer(req.body)) return req.body;
      try { return JSON.parse(String(req.body)); } catch { fail(400, 'Invalid JSON.'); }
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 24 * 1024 * 1024) fail(413, 'Request is too large.');
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString() || '{}');
    } catch {
      fail(400, 'Invalid JSON.');
    }
  }
  const handler = async (req, res) => {
    const json = (status, value, headers = {}) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...headers
      });
      res.end(JSON.stringify(value));
    };
    try {
      const url = new URL(req.url, 'http://localhost'),
        route = url.pathname,
        method = req.method;
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.setHeader('X-Frame-Options', 'DENY');
      if (route.startsWith('/api/') && !['GET', 'HEAD'].includes(method)) {
        if (req.headers.origin && !allowedOrigins.has(req.headers.origin)) fail(403, 'Origin not allowed.');
        if (req.headers.cookie && !req.headers.authorization && !req.headers.origin) fail(403, 'Origin required.');
      }
      const ip = env.VERCEL ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
        : env.RENDER ? String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').at(-1).trim()
        : req.socket.remoteAddress || 'unknown';
      if (route === '/healthz' && method === 'GET') {
        await get('SELECT 1 AS ok');
        return json(200,{ok:true});
      }
      if (route === '/api/auth/request' && method === 'POST') {
        await rate('auth:' + ip, 15, 3600000);
        const b = await body(req),
          email = clean(b.email, 254).toLowerCase();
        if (!allowedEmail(email)) fail(400, 'Use an approved college email address.');
        if (!sendMail) fail(503, 'Email delivery is not configured. Set SMTP settings on the server.');
        const old = await get('SELECT sent FROM codes WHERE email=?', email);
        if (old && Date.now() - old.sent < 60000) fail(429, 'Wait one minute before requesting another code.');
        const code = String(randomInt(100000, 1000000)),
          now = Date.now();
        const issued=await get(`INSERT INTO codes(email,digest,expires,attempts,sent) VALUES(?,?,?,0,?)
          ON CONFLICT(email) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,attempts=0,sent=excluded.sent
          WHERE codes.sent<=? RETURNING email`,email,digestCode(email,code),now+600000,now,now-60000);
        if (!issued) fail(429,'Wait one minute before requesting another code.');
        try {
          await sendMail(email, code);
        } catch {
          await run('DELETE FROM codes WHERE email=? AND digest=?', email,digestCode(email,code));
          fail(503, 'Could not deliver the verification email.');
        }
        return json(200, {
          ok: true
        });
      }
      if (route === '/api/auth/verify' && method === 'POST') {
        await rate('verify:' + ip, 40, 3600000);
        const b = await body(req),
          email = clean(b.email, 254).toLowerCase(),
          code = clean(b.code, 6);
        const row = await get('UPDATE codes SET attempts=attempts+1 WHERE email=? AND expires>? AND attempts<5 RETURNING *', email,Date.now());
        if (!row) fail(400, 'Code expired or invalid. Request a new one.');
        if (!/^\d{6}$/.test(code) || !timingSafeEqual(Buffer.from(row.digest, 'hex'), Buffer.from(digestCode(email, code), 'hex'))) fail(400, 'Invalid verification code.');
        const token = randomBytes(32).toString('hex'),
          now = Date.now();
        const u = await transaction(async () => {
          const consumed=await get('DELETE FROM codes WHERE email=? AND digest=? AND expires>? RETURNING email', email,row.digest,now);
          if (!consumed) fail(400,'Code already used or expired.');
          await run('INSERT INTO users(id,email,created) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING', id(), email, now);
          const user = await get('SELECT * FROM users WHERE email=?', email);
          await run('INSERT INTO sessions VALUES(?,?,?)', hash(token), user.id, now + 30 * DAY);
          return user;
        });
        return json(200, {
          ...(req.headers.origin ? {} : {
            token
          }),
          user: {
            ...publicUser(u),
            email: u.email,
            username: (await get('SELECT username FROM credentials WHERE user_id=?',u.id))?.username || null,
            complete: !!u.complete
          }
        }, req.headers.origin ? {
          'Set-Cookie': 'campus_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000' + (secure ? '; Secure' : '')
        } : {});
      }
      if (route === '/api/auth/credentials' && method === 'POST') {
        const user = await requireUser(req);
        await rate('credentials:' + user.id, 8, 3600000);
        const {username, password} = await body(req);
        const handle = typeof username === 'string' ? username.trim().toLowerCase() : '';
        if (!/^[a-z0-9_]{3,24}$/.test(handle)) fail(400,'Username must be 3–24 letters, numbers or underscores.');
        if (typeof password !== 'string' || password.length < 12 || password.length > 128) fail(400,'Use a password of 12–128 characters.');
        const salt = randomBytes(16).toString('hex');
        const digest = (await derivePassword(password,salt,64)).toString('hex');
        const inserted = await get('INSERT INTO credentials(user_id,username,salt,digest) VALUES(?,?,?,?) ON CONFLICT DO NOTHING RETURNING username',user.id,handle,salt,digest);
        if (!inserted) fail(409,'Username unavailable or credentials already set.');
        return json(201, inserted);
      }
      if (route === '/api/auth/password' && method === 'POST') {
        await rate('password-ip:' + ip,30,900000);
        const {username,password} = await body(req);
        const handle = typeof username === 'string' ? username.trim().toLowerCase() : '';
        if (!/^[a-z0-9_]{3,24}$/.test(handle) || typeof password !== 'string' || password.length > 128) fail(401,'Invalid username or password.');
        await rate('password-user:' + handle,10,900000);
        const credential = await get('SELECT * FROM credentials WHERE username=?',handle);
        const digest = await derivePassword(password,credential?.salt || 'invalid-account',64);
        if (!credential || !timingSafeEqual(digest,Buffer.from(credential.digest,'hex'))) fail(401,'Invalid username or password.');
        const user = await get('SELECT * FROM users WHERE id=?',credential.user_id);
        if (!user) fail(401,'Invalid username or password.');
        const token = randomBytes(32).toString('hex');
        await run('INSERT INTO sessions VALUES(?,?,?)',hash(token),user.id,Date.now()+30*DAY);
        return json(200,{...(req.headers.origin?{}:{token}),user:{...publicUser(user),email:user.email,username:handle,complete:!!user.complete}},req.headers.origin?{
          'Set-Cookie':'campus_session='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000'+(secure?'; Secure':'')
        }:{});
      }
      if (route === '/api/me' && method === 'GET') {
        const u = await requireUser(req);
        return json(200, {
          user: {
            ...publicUser(u),
            email: u.email,
            username: (await get('SELECT username FROM credentials WHERE user_id=?',u.id))?.username || null,
            complete: !!u.complete
          }
        });
      }
      if (route === '/api/auth/logout' && method === 'POST') {
        const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1] || (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('campus_session='))?.slice(15);
        if (token) await run('DELETE FROM sessions WHERE digest=?', hash(token));
        return json(200, {
          ok: true
        }, {
          'Set-Cookie': 'campus_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
        });
      }
      if (route === '/api/me' && method === 'PUT') {
        const u = await requireUser(req),
          b = await body(req);
        const name = clean(b.name, 60),
          college = clean(b.college, 100),
          age = Number(b.age);
        if (!name || !college || !Number.isInteger(age) || age < 18 || age > 120) fail(400, 'Name, college and age 18+ are required.');
        const photos = [];
        for (const x of Array.isArray(b.photos) ? b.photos : JSON.parse(u.photos)) {
          if (typeof x === 'string' && (await get('SELECT 1 FROM media WHERE id=? AND user_id=?', x, u.id))) photos.push(x);
        }
        if (photos.length < 2 || photos.length > 6 || new Set(photos).size !== photos.length) fail(400, 'Choose 2 to 6 uploaded photos.');
        await run('UPDATE users SET name=?,college=?,age=?,course=?,year=?,bio=?,intent=?,photos=?,exam=?,complete=1 WHERE id=?', name, college, age, clean(b.course, 80), clean(b.year, 40), clean(b.bio, 280), clean(b.intent, 40), JSON.stringify(photos), b.exam ? 1 : 0, u.id);
        const updated = await get('SELECT * FROM users WHERE id=?', u.id);
        return json(200, {
          user: {
            ...publicUser(updated),
            email: updated.email,
            complete: true
          }
        });
      }
      if (route === '/api/me' && method === 'DELETE') {
        const u = await requireUser(req);
        await run('DELETE FROM users WHERE id=?', u.id);
        return json(200, {
          ok: true
        }, {
          'Set-Cookie': 'campus_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
        });
      }
      if (route === '/api/media' && method === 'POST') {
        const u = await requireUser(req);
        await rate('media:' + u.id, 40, 3600000);
        const b = await body(req),
          bytes = Buffer.from(clean(b.base64, 4200000), 'base64');
        const mime = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png' : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null;
        if (!mime || bytes.length < 16 || bytes.length > 3 * 1024 * 1024) fail(400, 'Upload a JPEG, PNG or WebP image up to 3 MB.');
        const mediaId = id();
        await run('INSERT INTO media VALUES(?,?,?,?)', mediaId, u.id, mime, bytes);
        return json(201, {
          id: mediaId
        });
      }
      if ((route.startsWith('/api/photos/') || route.startsWith('/media/')) && method === 'GET') {
        const u = await requireUser(req),
          media = await get('SELECT * FROM media WHERE id=?', route.split('/').at(-1));
        if (!media) fail(404, 'Photo not found.');
        if (media.user_id !== u.id) {
          const owner=await get('SELECT photos FROM users WHERE id=? AND complete=1 AND exam=0',media.user_id);
          if (!owner || (await blocked(u.id,media.user_id)) || !JSON.parse(owner.photos).includes(media.id)) fail(404,'Photo not found.');
        }
        res.writeHead(200, {
          'Content-Type': media.mime,
          'Cache-Control': 'private, no-store'
        });
        res.end(Buffer.from(media.bytes));
        return;
      }
      if (route === '/api/discover' && method === 'GET') {
        const u = await requireUser(req);
        requireComplete(u);
        const rows = await all(`SELECT * FROM users WHERE id<>? AND complete=1 AND exam=0
          AND id NOT IN (SELECT to_id FROM likes WHERE from_id=?)
          AND id NOT IN (SELECT to_id FROM blocks WHERE from_id=?)
          AND id NOT IN (SELECT from_id FROM blocks WHERE to_id=?)
          AND id NOT IN (SELECT to_id FROM passes WHERE from_id=?)
          AND id NOT IN (SELECT CASE WHEN a=? THEN b ELSE a END FROM matches WHERE a=? OR b=?)
          ORDER BY created DESC LIMIT 100`, u.id, u.id, u.id, u.id, u.id, u.id, u.id, u.id);
        const college = clean(url.searchParams.get('college'), 100);
        return json(200, {
          profiles: rows.filter(x => !college || x.college.toLowerCase() === college.toLowerCase()).map(publicUser)
        });
      }
      if (route === '/api/likes' && method === 'GET') {
        const u = await requireUser(req);
        requireComplete(u);
        const rows = await all(`SELECT u.*,l.note FROM likes l JOIN users u ON u.id=l.from_id
          WHERE l.to_id=? AND u.complete=1 AND u.exam=0
          AND NOT EXISTS(SELECT 1 FROM matches m WHERE (m.a=? AND m.b=u.id) OR (m.b=? AND m.a=u.id))
          ORDER BY l.created DESC`, u.id, u.id, u.id);
        const likes = [];
        for (const x of rows) if (!(await blocked(u.id, x.id))) likes.push({
          ...publicUser(x),
          note: x.note
        });
        return json(200, {
          likes
        });
      }
      if (route === '/api/likes' && method === 'POST') {
        const u = await requireUser(req);
        requireComplete(u);
        await rate('likes:' + u.id, 30, 3600000);
        const b = await body(req),
          target = clean(b.id, 32),
          note = clean(b.note, 140);
        const kind = ['super', 'superComment'].includes(b.kind) ? b.kind : 'like';
        if (kind === 'superComment' && !note) fail(400, 'A super comment needs a note.');
        if (target === u.id || !(await get('SELECT 1 FROM users WHERE id=? AND complete=1 AND exam=0', target)) || (await blocked(u.id, target))) fail(404, 'Profile not available.');
        const match = await transaction(async () => {
          // Serialize simultaneous likes between the same two users.
          const pair=[u.id,target].sort().join(':');
          await get('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))',pair);
          const existing = await get('SELECT 1 FROM likes WHERE from_id=? AND to_id=?', u.id, target);
          if (!existing) {
            const now = Date.now();
            if ((await get('SELECT COUNT(*) AS n FROM like_actions WHERE user_id=? AND created>?', u.id, now - DAY)).n >= 10) fail(429, 'Daily likes limit reached.');
            if (kind !== 'like' && (await get('SELECT COUNT(*) AS n FROM like_actions WHERE user_id=? AND kind=? AND created>?', u.id, kind, now - 3 * DAY)).n >= 3) fail(429, 'This super action limit has been reached.');
            await run('INSERT INTO like_actions VALUES(?,?,?,?)', id(), u.id, kind, now);
          }
          await run('INSERT INTO likes VALUES(?,?,?,?) ON CONFLICT(from_id,to_id) DO NOTHING', u.id, target, note, Date.now());
          if (!(await get('SELECT 1 FROM likes WHERE from_id=? AND to_id=?', target, u.id))) return null;
          const [a, b] = [u.id, target].sort();
          const freshId = id();
          const inserted = await run('INSERT INTO matches(id,a,b,created) VALUES(?,?,?,?) ON CONFLICT(a,b) DO NOTHING', freshId, a, b, Date.now());
          if (inserted.changes) {
            for (const l of await all('SELECT from_id,note FROM likes WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)', u.id, target, target, u.id)) {
              if (l.note) await run('INSERT INTO messages(id,match_id,sender,body,created) VALUES(?,?,?,?,?)', id(), freshId, l.from_id, l.note, Date.now());
            }
          }
          return (await get('SELECT id FROM matches WHERE a=? AND b=?', a, b)).id;
        });
        return json(200, {
          matched: !!match,
          matchId: match
        });
      }
      if (route === '/api/pass' && method === 'POST') {
        const u = await requireUser(req),
          b = await body(req),
          target = clean(b.id, 32);
        requireComplete(u);
        if (target === u.id || !(await get('SELECT 1 FROM users WHERE id=? AND complete=1', target))) fail(404, 'Profile not available.');
        await run('INSERT INTO passes VALUES(?,?) ON CONFLICT(from_id,to_id) DO NOTHING', u.id, target);
        return json(200, {
          ok: true
        });
      }
      if (route === '/api/matches' && method === 'GET') {
        const u = await requireUser(req);
        const rows = await all('SELECT * FROM matches WHERE a=? OR b=? ORDER BY created DESC', u.id, u.id);
        const matches = [];
        for (const m of rows) {
          if (await blocked(m.a, m.b)) continue;
          const other = await get('SELECT * FROM users WHERE id=?', m.a === u.id ? m.b : m.a);
          const last = await get('SELECT body,created FROM messages WHERE match_id=? ORDER BY created DESC,seq DESC LIMIT 1', m.id);
          matches.push({
            id: m.id,
            profile: publicUser(other),
            last: last || null
          });
        }
        return json(200, {
          matches
        });
      }
      const messageRoute = route.match(/^\/api\/matches\/([a-f0-9]{32})\/messages$/);
      if (messageRoute && ['GET', 'POST'].includes(method)) {
        const u = await requireUser(req),
          m = await matchFor(u, messageRoute[1]);
        if (method === 'GET') {
          const messages = await all('SELECT id,sender,body,created FROM messages WHERE match_id=? ORDER BY created ASC,seq ASC LIMIT 1000', m.id);
          return json(200, {
            messages
          });
        }
        await rate('messages:' + u.id, 120, 60000);
        const b = await body(req),
          text = clean(b.text, 2000);
        if (!text) fail(400, 'Message cannot be empty.');
        const message = {
          id: id(),
          sender: u.id,
          body: text,
          created: Date.now()
        };
        await run('INSERT INTO messages(id,match_id,sender,body,created) VALUES(?,?,?,?,?)', message.id, m.id, u.id, text, message.created);
        return json(201, {
          message
        });
      }
      const unmatchRoute = route.match(/^\/api\/matches\/([a-f0-9]{32})$/);
      if (unmatchRoute && method === 'DELETE') {
        const u = await requireUser(req),
          m = await matchFor(u, unmatchRoute[1]);
        await transaction(async () => {
          await run('DELETE FROM matches WHERE id=?', m.id);
          await run('DELETE FROM likes WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)', m.a, m.b, m.b, m.a);
        });
        return json(200, {
          ok: true
        });
      }
      if (['/api/block', '/api/report'].includes(route) && method === 'POST') {
        const u = await requireUser(req),
          b = await body(req),
          target = clean(b.id, 32);
        if (target === u.id || !(await get('SELECT 1 FROM users WHERE id=?', target))) fail(404, 'Profile not found.');
        const reason = clean(b.reason, 500);
        if (route === '/api/report' && !reason) fail(400, 'A report reason is required.');
        await transaction(async () => {
          if (route === '/api/report') await run('INSERT INTO reports VALUES(?,?,?,?,?)', id(), u.id, target, reason, Date.now());
          await run('INSERT INTO blocks VALUES(?,?) ON CONFLICT(from_id,to_id) DO NOTHING', u.id, target);
          await run('DELETE FROM matches WHERE (a=? AND b=?) OR (a=? AND b=?)', u.id, target, target, u.id);
          await run('DELETE FROM likes WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)', u.id, target, target, u.id);
        });
        return json(200, {
          ok: true
        });
      }
      if (route === '/api/poll' && method === 'GET') {
        const u = await requireUser(req);
        return json(200, {
          question: 'Best canteen snack?',
          options: ['Samosa', 'Maggi', 'Vada pav', 'Momos'],
          counts: await all('SELECT choice,COUNT(*)::integer AS count FROM votes GROUP BY choice'),
          vote: (await get('SELECT choice FROM votes WHERE user_id=?', u.id))?.choice || ''
        });
      }
      if (route === '/api/poll' && method === 'POST') {
        const u = await requireUser(req),
          b = await body(req);
        if (!['Samosa', 'Maggi', 'Vada pav', 'Momos'].includes(b.choice)) fail(400, 'Invalid vote.');
        await run('INSERT INTO votes VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET choice=excluded.choice', u.id, b.choice);
        return json(200, {
          ok: true
        });
      }
      if (route === '/api/blocks' && method === 'GET') {
        const u = await requireUser(req);
        return json(200, {
          blocked: await all('SELECT u.id,u.name FROM blocks b JOIN users u ON u.id=b.to_id WHERE b.from_id=?', u.id)
        });
      }
      if (route === '/api/unblock' && method === 'POST') {
        const u = await requireUser(req),
          b = await body(req);
        await run('DELETE FROM blocks WHERE from_id=? AND to_id=?', u.id, clean(b.id, 32));
        return json(200, {
          ok: true
        });
      }
      if (method === 'GET' && ['/', '/app.js', '/style.css'].includes(route)) {
        const file = route === '/' ? 'index.html' : route.slice(1);
        const types = {
          'index.html': 'text/html; charset=utf-8',
          'app.js': 'text/javascript; charset=utf-8',
          'style.css': 'text/css; charset=utf-8'
        };
        const full = path.join(root, 'public', file);
        if (!existsSync(full)) fail(404, 'Web frontend not found.');
        res.writeHead(200, {
          'Content-Type': types[file],
          'Cache-Control': 'no-cache',
          'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'"
        });
        res.end(readFileSync(full));
        return;
      }
      fail(404, 'Not found.');
    } catch (e) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (!e.status) console.error(e);
      json(e.status || 500, {
        error: e.status ? e.message : 'Internal server error.'
      });
    }
  };
  const server = http.createServer(handler);
  return {
    server,
    handler,
    db,
    close: () => {
      server.close();
      return db.close();
    }
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {
    server
  } = await createApp();
  const port = Number(process.env.PORT || 3000),
    host = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
  server.listen(port, host, () => console.log('Campus Love listening on http://' + host + ':' + port));
}
