// dsh-msg-edit 宿主半：给客户端提供「撤回 / 编辑」两个接口，实际改写 session.v4.jsonl.zstd。
// 安全约定：写前先备份 .msg-edit-bak，干跑接口只报告不写；改写后需要重启 DSH 才生效。
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';

const PREFIX = '/dsh-msg-edit';
export const name = 'dsh-msg-edit';
export const inject = ['webServer', 'connection', 'sessions'];

const HOME = process.env.DSH_HOME || join(process.env.HOME || '/root', '.dsh');

function sessionsRoot() { return join(HOME, 'sessions'); }

function findFile(id) {
  const root = sessionsRoot();
  if (!existsSync(root)) return null;
  for (const ws of readdirSync(root)) {
    const f = join(root, ws, id, 'session.v4.jsonl.zstd');
    if (existsSync(f)) return { file: f, ws };
  }
  return null;
}

function readEvents(file) {
  const text = zstdDecompressSync(readFileSync(file)).toString('utf8');
  const lines = text.split('\n').filter(Boolean);
  return lines.map((l) => JSON.parse(l));
}

function writeEvents(file, events) {
  const body = events.map((e) => JSON.stringify(e)).join('\n') + '\n';
  if (!existsSync(file + '.msg-edit-bak')) copyFileSync(file, file + '.msg-edit-bak');
  const tmp = file + '.msg-edit-tmp';
  writeFileSync(tmp, zstdCompressSync(Buffer.from(body, 'utf8')));
  renameSync(tmp, file);
}

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const textOf = (m) => (m && Array.isArray(m.content) ? m.content.filter((b) => b.type === 'text').map((b) => b.text).join('') : '');

function listSessions() {
  const root = sessionsRoot();
  if (!existsSync(root)) return [];
  const out = [];
  for (const ws of readdirSync(root)) {
    for (const id of readdirSync(join(root, ws))) {
      const f = join(root, ws, id, 'session.v4.jsonl.zstd');
      if (!existsSync(f)) continue;
      out.push({ id, ws, file: f, size: statSync(f).size, mtime: statSync(f).mtimeMs });
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

// 在会话里按文本找一条消息：kind=user 找用户消息；kind=assistant 找助手消息（可限定第 n 条）
function locate(sessionId, kind, text, nth) {
  const hit = sessionId ? { file: findFile(sessionId)?.file, ws: findFile(sessionId)?.ws } : null;
  const candidates = hit && hit.file ? [hit] : listSessions();
  const want = norm(text);
  for (const c of candidates) {
    if (!c || !c.file) continue;
    const events = readEvents(c.file);
    const matches = events.filter((e) => {
      if (kind === 'user' && e.type !== 'user/message') return false;
      if (kind === 'assistant' && e.type !== 'assistant/message') return false;
      const body = kind === 'user' ? textOf(e.data) : textOf(e.data.message);
      return norm(body).includes(want);
    });
    if (matches.length) {
      const pick = matches[Math.min(nth || 0, matches.length - 1)];
      return { session: c.id ?? sessionId, ws: c.ws, file: c.file, events, seq: pick.seq, event: pick, matches: matches.map((m) => m.seq) };
    }
  }
  return null;
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler: async (req, res) => {
      const conn = Reflect.get(ctx, 'connection');
      const rejection = conn && typeof conn.requestRejection === 'function' ? conn.requestRejection(req) : undefined;
      if (rejection !== undefined) { res.statusCode = rejection; res.end(); return; }
      const url = new URL(String(req.url ?? '/'), 'http://localhost');
      try {
        if (url.pathname === PREFIX + '/sessions' && req.method === 'GET') {
          const list = listSessions().map((s) => {
            let head = '';
            try { const evs = readEvents(s.file); const u = evs.filter((e) => e.type === 'user/message').slice(-1)[0]; head = u ? norm(textOf(u.data)).slice(0, 40) : ''; } catch {}
            return { id: s.id, ws: s.ws, size: s.size, lastUser: head };
          });
          return send(res, 200, { ok: true, sessions: list.slice(0, 40) });
        }
        if (url.pathname === PREFIX + '/rewind' && req.method === 'POST') {
          const body = await readBody(req);
          const hit = locate(body.session, 'user', body.text, body.nth || 0);
          if (!hit) return send(res, 404, { ok: false, error: '没有找到这条用户消息' });
          const keep = hit.events.filter((e) => e.type === 'session' || e.seq === undefined || e.seq < hit.seq);
          const seqs = keep.filter((e) => e.seq !== undefined).map((e) => e.seq);
          if (seqs.some((s, i) => s !== i)) return send(res, 409, { ok: false, error: '截断后 seq 不连续，已放弃' });
          const report = { session: hit.session, cutAtSeq: hit.seq, before: hit.events.length, after: keep.length };
          if (body.dry) return send(res, 200, { ok: true, dry: true, ...report });
          writeEvents(hit.file, keep);
          return send(res, 200, { ok: true, ...report, needRestart: true });
        }
        if (url.pathname === PREFIX + '/edit' && req.method === 'POST') {
          const body = await readBody(req);
          const hit = locate(body.session, 'assistant', body.text, body.nth || 0);
          if (!hit) return send(res, 404, { ok: false, error: '没有找到这条助手消息' });
          const blocks = hit.event.data.message.content;
          const idx = blocks.findIndex((b) => (body.field === 'reasoning' ? b.type === 'reasoning' : b.type === 'text'));
          if (idx < 0) return send(res, 409, { ok: false, error: '这条消息里没有 ' + (body.field || 'content') + ' 块' });
          const before = String(blocks[idx].text);
          if (body.dry) return send(res, 200, { ok: true, dry: true, session: hit.session, seq: hit.seq, before: before.slice(0, 60) });
          blocks[idx].text = String(body.newText ?? '');
          writeEvents(hit.file, hit.events);
          return send(res, 200, { ok: true, session: hit.session, seq: hit.seq, needRestart: true });
        }
        return send(res, 404, { ok: false, error: '没有这条路由：' + url.pathname });
      } catch (e) {
        return send(res, 500, { ok: false, error: String(e && e.message ? e.message : e) });
      }
    },
  }), 'dsh-msg-edit: routes');
}
