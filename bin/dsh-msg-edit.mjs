#!/usr/bin/env node
// dsh-msg-edit：DSH 会话日志改写器（编辑=改某条助手消息的正文/思考；撤回已移除）
// 只操作 session.v4.jsonl.zstd，先写临时文件再原子替换；--dry 只报告不改。
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';

// 数据目录只在这一处解析，其余读取路径全部相对它拼接。
let homeCache;
function dshHome() {
  if (homeCache !== undefined) return homeCache;
  if (process.env.DSH_HOME) homeCache = process.env.DSH_HOME;
  else homeCache = join(process.env.HOME || homedir(), '.dsh');
  return homeCache;
}

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : dflt;
}
const flag = (name) => process.argv.includes('--' + name);

function findSession(id) {
  const root = join(dshHome(), 'sessions');
  if (!existsSync(root)) throw new Error('没有 sessions 目录：' + root);
  for (const ws of readdirSync(root)) {
    const dir = join(root, ws, id);
    const f = join(dir, 'session.v4.jsonl.zstd');
    if (existsSync(f)) return { dir, file: f };
  }
  throw new Error('找不到会话：' + id);
}

// DSH 的会话日志是「多帧」zstd：第 1 帧只装题头，之后每批事件各起一帧。
// Node 的 zstdDecompressSync 只解第一帧，直接解整份文件会只剩题头，必须逐帧解。
const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
function decompressFrames(buf) {
  const starts = [];
  for (let i = buf.indexOf(ZSTD_MAGIC); i >= 0; i = buf.indexOf(ZSTD_MAGIC, i + ZSTD_MAGIC.length)) starts.push(i);
  if (starts.length === 0) return zstdDecompressSync(buf);
  if (starts.length === 1 && starts[0] === 0) return zstdDecompressSync(buf);
  const parts = [];
  let k = 0;
  while (k < starts.length) {
    let endIdx = k + 1;
    let decoded = null;
    while (endIdx <= starts.length) {
      const end = endIdx < starts.length ? starts[endIdx] : buf.length;
      try { decoded = zstdDecompressSync(buf.subarray(starts[k], end)); break; } catch { endIdx += 1; }
    }
    if (decoded) { parts.push(decoded); k = endIdx; } else { k += 1; }
  }
  return Buffer.concat(parts);
}
function readEvents(file) {
  const text = decompressFrames(readFileSync(file)).toString('utf8');
  const lines = text.split('\n');
  const tail = lines.pop();
  const events = lines.filter(Boolean).map(l => JSON.parse(l));
  return { events, trailingNewline: tail === '' };
}

// 与 DSH 的物理编码一致：第 1 帧只装题头一行，事件另起帧。
function writeEvents(file, events) {
  if (!events.length || events[0].type !== 'session') throw new Error('日志第一条必须是 session 题头，已放弃写入');
  const headerFrame = zstdCompressSync(Buffer.from(JSON.stringify(events[0]) + '\n', 'utf8'));
  const body = events.slice(1).map(e => JSON.stringify(e) + '\n').join('');
  const tmp = file + '.msg-edit-tmp';
  writeFileSync(tmp, body === '' ? headerFrame : Buffer.concat([headerFrame, zstdCompressSync(Buffer.from(body, 'utf8'))]));
  renameSync(tmp, file);
}

const textOf = (m) => (m && Array.isArray(m.content) ? m.content.filter(b => b.type === 'text').map(b => b.text).join('') : '');
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

function listSessions() {
  const root = join(dshHome(), 'sessions');
  for (const ws of readdirSync(root)) {
    for (const id of readdirSync(join(root, ws))) {
      const f = join(root, ws, id, 'session.v4.jsonl.zstd');
      if (!existsSync(f)) continue;
      try {
        const { events } = readEvents(f);
        const users = events.filter(e => e.type === 'user/message');
        const asst = events.filter(e => e.type === 'assistant/message');
        console.log([id, ws, 'events=' + events.length, 'user=' + users.length, 'asst=' + asst.length, 'bytes=' + statSync(f).size].join('\t'));
      } catch (e) { console.log(id + '\t' + ws + '\t解析失败：' + e.message); }
    }
  }
}

function cmdEdit() {
  const id = arg('session'); const seq = Number(arg('seq'));
  const field = arg('field', 'content'); const text = arg('text');
  if (!id || Number.isNaN(seq) || text === undefined) throw new Error('要 --session <id> --seq <n> --field content|reasoning --text "..."');
  const { file } = findSession(id);
  const { events } = readEvents(file);
  const ev = events.find(e => e.seq === seq && e.type === 'assistant/message');
  if (!ev) throw new Error('第 ' + seq + ' 条不是 assistant/message');
  const blocks = ev.data.message.content;
  const idx = blocks.findIndex(b => (field === 'reasoning' ? b.type === 'reasoning' : b.type === 'text'));
  if (idx < 0) throw new Error('这条消息里没有 ' + field + ' 块');
  const before = blocks[idx].text;
  blocks[idx].text = text;
  console.log(JSON.stringify({ session: id, seq, field, before: String(before).slice(0, 60), after: String(text).slice(0, 60) }, null, 1));
  if (flag('dry')) { console.log('[dry] 未写入'); return; }
  writeEvents(file, events);
  console.log('已写入：' + file);
}

// 列出某会话里可操作的消息（给界面/CLI 对照用）
function cmdMsgs() {
  const id = arg('session'); if (!id) throw new Error('要 --session <id>');
  const { events } = readEvents(findSession(id).file);
  for (const e of events) {
    if (e.type === 'user/message') console.log('u\t' + e.seq + '\t' + norm(textOf(e.data)).slice(0, 40));
    else if (e.type === 'assistant/message') {
      const blocks = e.data.message.content || [];
      const r = blocks.find(b => b.type === 'reasoning');
      console.log('a\t' + e.seq + '\t' + norm(textOf(e.data.message)).slice(0, 30) + '\tthink=' + (r ? String(r.text).length : 0));
    }
  }
}

const cmd = process.argv[2];
try {
  if (cmd === 'list') listSessions();
  else if (cmd === 'msgs') cmdMsgs();
  else if (cmd === 'edit') cmdEdit();
  else { console.error('用法：dsh-msg-edit list | msgs --session <id> | edit --session <id> --seq N --field content|reasoning --text "..." [--dry]'); process.exit(2); }
} catch (e) { console.error('失败：' + (e && e.message ? e.message : e)); process.exit(1); }
