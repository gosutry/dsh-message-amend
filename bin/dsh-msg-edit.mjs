#!/usr/bin/env node
// dsh-msg-edit：DSH 会话日志改写器（撤回=截断到某条用户消息之前；编辑=改某条助手消息的正文/思考）
// 只操作 session.v4.jsonl.zstd，先写临时文件再原子替换；--dry 只报告不改。
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';

const HOME = process.env.DSH_HOME || join(homedir(), '.dsh');

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : dflt;
}
const flag = (name) => process.argv.includes('--' + name);

function findSession(id) {
  const root = join(HOME, 'sessions');
  if (!existsSync(root)) throw new Error('没有 sessions 目录：' + root);
  for (const ws of readdirSync(root)) {
    const dir = join(root, ws, id);
    const f = join(dir, 'session.v4.jsonl.zstd');
    if (existsSync(f)) return { dir, file: f };
  }
  throw new Error('找不到会话：' + id);
}

function readEvents(file) {
  const text = zstdDecompressSync(readFileSync(file)).toString('utf8');
  const lines = text.split('\n');
  const tail = lines.pop();
  const events = lines.filter(Boolean).map(l => JSON.parse(l));
  return { events, trailingNewline: tail === '' };
}

function writeEvents(file, events) {
  const body = events.map(e => JSON.stringify(e)).join('\n') + '\n';
  const tmp = file + '.msg-edit-tmp';
  writeFileSync(tmp, zstdCompressSync(Buffer.from(body, 'utf8')));
  renameSync(tmp, file);
}

const textOf = (m) => (m && Array.isArray(m.content) ? m.content.filter(b => b.type === 'text').map(b => b.text).join('') : '');
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

function listSessions() {
  const root = join(HOME, 'sessions');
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

function cmdRewind() {
  const id = arg('session');
  if (!id) throw new Error('要 --session <id>');
  const { dir, file } = findSession(id);
  const { events } = readEvents(file);
  const atSeq = arg('at-seq') ? Number(arg('at-seq')) : null;
  const atText = arg('before-text');
  let cut = -1;
  if (atSeq !== null) cut = atSeq;
  else if (atText) {
    const u = events.find(e => e.type === 'user/message' && norm(textOf(e.data)).includes(norm(atText)));
    if (!u) throw new Error('没有匹配到这条用户消息：' + atText);
    cut = u.seq;
  } else throw new Error('要 --at-seq 或 --before-text');
  const keep = events.filter(e => e.type === 'session' || e.seq === undefined || e.seq < cut);
  const report = {
    session: id, dir, cutAtSeq: cut,
    before: { events: events.length, users: events.filter(e => e.type === 'user/message').length },
    after: { events: keep.length, users: keep.filter(e => e.type === 'user/message').length },
    droppedTypes: [...new Set(events.filter(e => e.seq >= cut).map(e => e.type))],
  };
  console.log(JSON.stringify(report, null, 1));
  if (flag('dry')) { console.log('[dry] 未写入'); return; }
  // 拆行前先确认 seq 连续，避免写出坏日志
  const seqs = keep.filter(e => e.seq !== undefined).map(e => e.seq);
  if (seqs.some((s, i) => s !== i)) throw new Error('截断后 seq 不连续，放弃写入');
  writeEvents(file, keep);
  console.log('已写入：' + file);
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
  else if (cmd === 'rewind') cmdRewind();
  else if (cmd === 'edit') cmdEdit();
  else { console.error('用法：dsh-msg-edit list | msgs --session <id> | rewind --session <id> (--at-seq N | --before-text "...") [--dry] | edit --session <id> --seq N --field content|reasoning --text "..." [--dry]'); process.exit(2); }
} catch (e) { console.error('失败：' + (e && e.message ? e.message : e)); process.exit(1); }
