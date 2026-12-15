// dsh-message-amend 宿主半：可视化编辑会话里「界面可见 / 会发给模型」的内容。
// 安全约定：不写备份；干跑只报告；写入必须拿 DSH 的写租约、写完用只读句柄回验、失败原样回滚。
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync, unlinkSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';

const PREFIX = '/dsh-message-amend';
export const name = 'dsh-message-amend';
export const inject = ['webServer', 'connection', 'sessions', 'sessionPersistence', 'attachments', 'agents'];

// DSH 的 8 种语言：de / en / es / fr / ja / pt / ru / zh；宿主按客户端带来的 lang 回话
const SERVER_I18N = {
  zh: {
    imageNoText: '图片不支持取原文', notFound: '没有找到这条内容',
    ambiguous: '多个会话都匹配，请指定 session', unsupported: '不支持这个类型',
    noBlock: '这条内容里没有可编辑的块', unsupportedEdit: (k) => '不支持编辑这个类型：' + k,
    missingSeq: '缺少 seq，请先调用 /read 取原文', running: '这条会话正在运行，等它空闲再改',
    noInsert: '这条消息里没有可编辑的插入项', noImageIndex: (i) => '这条消息里没有第 ' + i + ' 张图片',
    onlyReplace: '这里只能换图，不支持改名', noBytes: '没有收到新图片的字节',
    noAttachments: '没有附件服务，换不了图', saveFailed: (m) => '新图片存不进去：' + m,
    noWant: (w) => '这条内容里没有可编辑的 ' + w + ' 块', noRoute: (p) => '没有这条路由：' + p,
    noRef: '没有引用 id', kept: '仍被其他消息引用，保留',
  },
  en: {
    imageNoText: 'Image has no text to read', notFound: 'Content not found',
    ambiguous: 'Multiple sessions matched; specify session', unsupported: 'Unsupported type',
    noBlock: 'No editable block in this content', unsupportedEdit: (k) => 'Unsupported edit type: ' + k,
    missingSeq: 'Missing seq; call /read first', running: 'This session is running; wait until idle before editing',
    noInsert: 'No editable inserted item in this message', noImageIndex: (i) => 'No image ' + i + ' in this message',
    onlyReplace: 'Only image replacement is supported here; renaming is not', noBytes: 'No bytes received for the new image',
    noAttachments: 'Attachment service unavailable; cannot replace image', saveFailed: (m) => 'Failed to save the new image: ' + m,
    noWant: (w) => 'No editable ' + w + ' block in this content', noRoute: (p) => 'No such route: ' + p,
    noRef: 'No reference id', kept: 'Still referenced by other messages; kept',
  },
  es: {
    imageNoText: 'La imagen no tiene texto que leer', notFound: 'Contenido no encontrado',
    ambiguous: 'Varias sesiones coinciden; especifica session', unsupported: 'Tipo no compatible',
    noBlock: 'No hay bloque editable en este contenido', unsupportedEdit: (k) => 'Tipo de edición no compatible: ' + k,
    missingSeq: 'Falta seq; llama primero a /read', running: 'Esta sesión está en ejecución; espera a que esté libre para editar',
    noInsert: 'No hay elemento insertado editable en este mensaje', noImageIndex: (i) => 'No hay imagen ' + i + ' en este mensaje',
    onlyReplace: 'Aquí solo se puede reemplazar la imagen; no se admite renombrar', noBytes: 'No se recibieron bytes de la nueva imagen',
    noAttachments: 'Servicio de adjuntos no disponible; no se puede reemplazar la imagen', saveFailed: (m) => 'No se pudo guardar la nueva imagen: ' + m,
    noWant: (w) => 'No hay bloque editable ' + w + ' en este contenido', noRoute: (p) => 'No existe esta ruta: ' + p,
    noRef: 'Sin id de referencia', kept: 'Aún referenciada por otros mensajes; se conserva',
  },
  fr: {
    imageNoText: 'L’image n’a pas de texte à lire', notFound: 'Contenu introuvable',
    ambiguous: 'Plusieurs sessions correspondent ; précisez session', unsupported: 'Type non pris en charge',
    noBlock: 'Aucun bloc modifiable dans ce contenu', unsupportedEdit: (k) => 'Type de modification non pris en charge : ' + k,
    missingSeq: 'seq manquant ; appelez d’abord /read', running: 'Cette session est en cours d’exécution ; attendez qu’elle soit libre pour modifier',
    noInsert: 'Aucun élément inséré modifiable dans ce message', noImageIndex: (i) => 'Aucune image ' + i + ' dans ce message',
    onlyReplace: 'Ici, seule l’image peut être remplacée ; le renommage n’est pas pris en charge', noBytes: 'Aucun octet reçu pour la nouvelle image',
    noAttachments: 'Service de pièces jointes indisponible ; impossible de remplacer l’image', saveFailed: (m) => 'Impossible d’enregistrer la nouvelle image : ' + m,
    noWant: (w) => 'Aucun bloc ' + w + ' modifiable dans ce contenu', noRoute: (p) => 'Aucune route : ' + p,
    noRef: 'Aucun id de référence', kept: 'Encore référencée par d’autres messages ; conservée',
  },
  ja: {
    imageNoText: '画像には読むべき本文がありません', notFound: 'この内容が見つかりません',
    ambiguous: '複数のセッションが一致しました。session を指定してください', unsupported: 'この種類には対応していません',
    noBlock: 'この内容に編集できるブロックがありません', unsupportedEdit: (k) => 'この編集種類には対応していません：' + k,
    missingSeq: 'seq がありません。先に /read を呼んでください', running: 'このセッションは実行中です。空いてから編集してください',
    noInsert: 'このメッセージに編集できる挿入項目がありません', noImageIndex: (i) => 'このメッセージに ' + i + ' 枚目の画像がありません',
    onlyReplace: 'ここでは画像の差し替えだけできます。名前変更には対応していません', noBytes: '新しい画像のバイトを受信していません',
    noAttachments: '添付サービスがないため、画像を差し替えられません', saveFailed: (m) => '新しい画像を保存できません：' + m,
    noWant: (w) => 'この内容に編集できる ' + w + ' ブロックがありません', noRoute: (p) => 'このルートはありません：' + p,
    noRef: '参照 id がありません', kept: '他のメッセージからまだ参照されているため保持します',
  },
  pt: {
    imageNoText: 'A imagem não tem texto para ler', notFound: 'Conteúdo não encontrado',
    ambiguous: 'Várias sessões coincidiram; especifique session', unsupported: 'Tipo não suportado',
    noBlock: 'Nenhum bloco editável neste conteúdo', unsupportedEdit: (k) => 'Tipo de edição não suportado: ' + k,
    missingSeq: 'Falta seq; chame /read primeiro', running: 'Esta sessão está em execução; aguarde ficar livre para editar',
    noInsert: 'Nenhum item inserido editável nesta mensagem', noImageIndex: (i) => 'Não há imagem ' + i + ' nesta mensagem',
    onlyReplace: 'Aqui só é possível substituir a imagem; renomear não é suportado', noBytes: 'Nenhum byte recebido para a nova imagem',
    noAttachments: 'Serviço de anexos indisponível; não é possível substituir a imagem', saveFailed: (m) => 'Não foi possível salvar a nova imagem: ' + m,
    noWant: (w) => 'Nenhum bloco ' + w + ' editável neste conteúdo', noRoute: (p) => 'Não existe esta rota: ' + p,
    noRef: 'Sem id de referência', kept: 'Ainda referenciada por outras mensagens; mantida',
  },
  ru: {
    imageNoText: 'У изображения нет текста для чтения', notFound: 'Содержимое не найдено',
    ambiguous: 'Несколько сессий совпали; укажите session', unsupported: 'Этот тип не поддерживается',
    noBlock: 'В этом содержимом нет редактируемого блока', unsupportedEdit: (k) => 'Этот тип редактирования не поддерживается: ' + k,
    missingSeq: 'Нет seq; сначала вызовите /read', running: 'Сессия выполняется; дождитесь простоя для редактирования',
    noInsert: 'В этом сообщении нет редактируемого вставленного элемента', noImageIndex: (i) => 'В этом сообщении нет изображения ' + i,
    onlyReplace: 'Здесь можно только заменить изображение; переименование не поддерживается', noBytes: 'Байты нового изображения не получены',
    noAttachments: 'Служба вложений недоступна; заменить изображение нельзя', saveFailed: (m) => 'Не удалось сохранить новое изображение: ' + m,
    noWant: (w) => 'В этом содержимом нет редактируемого блока ' + w, noRoute: (p) => 'Нет такого маршрута: ' + p,
    noRef: 'Нет ссылочного id', kept: 'Всё ещё ссылается из других сообщений; сохранено',
  },
  de: {
    imageNoText: 'Bild hat keinen Text zum Lesen', notFound: 'Inhalt nicht gefunden',
    ambiguous: 'Mehrere Sitzungen stimmen überein; session angeben', unsupported: 'Dieser Typ wird nicht unterstützt',
    noBlock: 'Kein bearbeitbarer Block in diesem Inhalt', unsupportedEdit: (k) => 'Dieser Bearbeitungstyp wird nicht unterstützt: ' + k,
    missingSeq: 'seq fehlt; rufe zuerst /read auf', running: 'Diese Sitzung läuft; warte auf Leerlauf, bevor du bearbeitest',
    noInsert: 'Kein bearbeitbarer eingefügter Eintrag in dieser Nachricht', noImageIndex: (i) => 'Kein Bild ' + i + ' in dieser Nachricht',
    onlyReplace: 'Hier kann nur das Bild ersetzt werden; Umbenennen wird nicht unterstützt', noBytes: 'Keine Bytes für das neue Bild empfangen',
    noAttachments: 'Anhangsdienst nicht verfügbar; Bild kann nicht ersetzt werden', saveFailed: (m) => 'Neues Bild konnte nicht gespeichert werden: ' + m,
    noWant: (w) => 'Kein bearbeitbarer ' + w + '-Block in diesem Inhalt', noRoute: (p) => 'Keine solche Route: ' + p,
    noRef: 'Keine Referenz-id', kept: 'Wird noch von anderen Nachrichten referenziert; behalten',
  },
};

function slang(body) {
  const raw = String((body && body.lang) || '').toLowerCase();
  if (raw.indexOf('zh') === 0) return 'zh';
  const s = raw.split('-')[0];
  return SERVER_I18N[s] ? s : 'en';
}
function smsg(body, key, a, b) {
  const d = SERVER_I18N[slang(body)] || SERVER_I18N.en;
  let v = d[key];
  if (v === undefined) v = SERVER_I18N.en[key];
  return typeof v === 'function' ? v(a, b) : v;
}

// —— 0.1.4 契约追踪：跟着 DSH 的源码判断，而不是写死字符串 ——
// 会话日志格式版本：DSH 的 SESSION_FORMAT_VERSION（0.2.2-rc.1 为 4）。
// 版本不符不改数据，只把提示随响应带回界面（不占任何界面元素）。
const EXPECTED_LOG_VERSION = 4;

// DSH 压缩检查点的文字格式快照：只在读不到 DSH 源码时兜底；
// 读得到就一律以 DSH 常量当次的值判断（见 checkpointFormat()）。
const FORMAT_BASELINE = Object.freeze({
  openTag: '<compacted-summary>',
  closeTag: '</compacted-summary>',
  preamble: 'This is an automatically generated checkpoint condensing an earlier span of the conversation to free up context. Treat the captured context as established background and build on it without restating it. Continue the task directly from the messages that follow, without acknowledging this checkpoint.',
});

SERVER_I18N.zh.noticeVersion = (v, want) => '会话日志版本是 ' + v + '，本插件按 ' + want + ' 校验，请先更新 dsh-message-amend';
SERVER_I18N.zh.noticeFormatChanged = 'DSH 的压缩格式文案变了，插件已跟着 DSH 的新值工作';
SERVER_I18N.zh.noticeFormatUnreadable = '读不到 DSH 的压缩格式定义，已回退到内置快照';
SERVER_I18N.zh.checkpointNoText = '这条检查点没有可编辑的文字';
SERVER_I18N.en.noticeVersion = (v, want) => 'Session log version is ' + v + ' but this plugin validates ' + want + '; update dsh-message-amend';
SERVER_I18N.en.noticeFormatChanged = 'DSH changed the compaction text format; the plugin now follows the new values';
SERVER_I18N.en.noticeFormatUnreadable = 'Cannot read the DSH compaction format definition; using the bundled snapshot';
SERVER_I18N.en.checkpointNoText = 'This checkpoint has no editable text';
SERVER_I18N.es.noticeVersion = (v, want) => 'La versión del registro de sesión es ' + v + ' pero este plugin valida ' + want + '; actualiza dsh-message-amend';
SERVER_I18N.es.noticeFormatChanged = 'DSH cambió el formato de texto de la compactación; el plugin sigue los nuevos valores';
SERVER_I18N.es.noticeFormatUnreadable = 'No se puede leer el formato de compactación de DSH; se usa la copia integrada';
SERVER_I18N.fr.noticeVersion = (v, want) => 'La version du journal de session est ' + v + ' mais ce plugin valide ' + want + ' ; mettez à jour dsh-message-amend';
SERVER_I18N.fr.noticeFormatChanged = 'DSH a changé le format texte du compactage ; le plugin suit les nouvelles valeurs';
SERVER_I18N.fr.noticeFormatUnreadable = 'Impossible de lire le format de compactage de DSH ; copie intégrée utilisée';
SERVER_I18N.ja.noticeVersion = (v, want) => 'セッションログのバージョンは ' + v + ' ですが、このプラグインは ' + want + ' で検証しています。dsh-message-amend を更新してください';
SERVER_I18N.ja.noticeFormatChanged = 'DSH の圧縮テキスト形式が変わりました。プラグインは新しい値に従っています';
SERVER_I18N.ja.noticeFormatUnreadable = 'DSH の圧縮形式の定義を読めません。内蔵スナップショットに戻しました';
SERVER_I18N.pt.noticeVersion = (v, want) => 'A versão do log da sessão é ' + v + ' mas este plugin valida ' + want + '; atualize o dsh-message-amend';
SERVER_I18N.pt.noticeFormatChanged = 'O DSH mudou o formato de texto da compactação; o plugin segue os novos valores';
SERVER_I18N.pt.noticeFormatUnreadable = 'Não foi possível ler o formato de compactação do DSH; usando a cópia embutida';
SERVER_I18N.ru.noticeVersion = (v, want) => 'Версия журнала сессии ' + v + ', а плагин проверяет ' + want + '; обновите dsh-message-amend';
SERVER_I18N.ru.noticeFormatChanged = 'DSH изменил текстовый формат сжатия; плагин использует новые значения';
SERVER_I18N.ru.noticeFormatUnreadable = 'Не удалось прочитать формат сжатия DSH; используется встроенная копия';
SERVER_I18N.de.noticeVersion = (v, want) => 'Die Sitzungslog-Version ist ' + v + ', das Plugin prüft aber ' + want + '; dsh-message-amend aktualisieren';
SERVER_I18N.de.noticeFormatChanged = 'DSH hat das Textformat der Komprimierung geändert; das Plugin folgt den neuen Werten';
SERVER_I18N.de.noticeFormatUnreadable = 'Das Komprimierungsformat von DSH ist nicht lesbar; eingebaute Kopie wird verwendet';

/** DSH 压缩格式定义可能所在的文件（环境变量 > 宿主进程路径 > 常见安装位置）。 */
function compactionFileCandidates() {
  const out = [];
  if (process.env.DSH_COMPACTION_FILE) out.push(process.env.DSH_COMPACTION_FILE);
  const bin = process.argv[1];
  if (typeof bin === 'string' && bin.length > 0) {
    try {
      let d = dirname(bin); // …/dsh/lib
      d = dirname(d);       // …/dsh
      d = dirname(d);       // …/@deepseek-ai
      const nm = dirname(d); // …/node_modules
      out.push(join(nm, '@deepseek-ai', 'dsh-compaction-basic', 'lib', 'index.js'));
    } catch (_) {}
  }
  out.push('/opt/dsh/node_modules/@deepseek-ai/dsh-compaction-basic/lib/index.js');
  return [...new Set(out)];
}

const formatCache = { file: null, mtimeMs: -1, value: null };

/**
 * 从 DSH 的压缩后端源码里读出三个格式常量；读不到就用内置快照。
 * @returns {{openTag:string,closeTag:string,preamble:string,source:string|null,changed:boolean,error:string|null}}
 */
function checkpointFormat() {
  const file = compactionFileCandidates().find((p) => { try { return existsSync(p); } catch (_) { return false; } });
  if (!file) return { ...FORMAT_BASELINE, source: null, changed: false, error: 'not-found' };
  let st = null;
  try { st = statSync(file); } catch (_) { st = null; }
  if (formatCache.value && formatCache.file === file && st && formatCache.mtimeMs === st.mtimeMs) return formatCache.value;
  let src = '';
  try { src = readFileSync(file, 'utf8'); } catch (_) { return { ...FORMAT_BASELINE, source: file, changed: false, error: 'unreadable' }; }
  const grab = (name) => {
    const m = src.match(new RegExp('const ' + name + ' = "((?:[^"\\\\]|\\\\.)*)";'));
    if (!m) return undefined;
    try { return JSON.parse('"' + m[1] + '"'); } catch (_) { return undefined; }
  };
  const openTag = grab('SUMMARY_OPEN_TAG');
  const closeTag = grab('SUMMARY_CLOSE_TAG');
  const preamble = grab('CHECKPOINT_PREAMBLE');
  const ok = typeof openTag === 'string' && openTag.length > 0
    && typeof closeTag === 'string' && closeTag.length > 0
    && typeof preamble === 'string' && preamble.length > 0;
  const value = ok
    ? {
        openTag, closeTag, preamble, source: file, error: null,
        changed: openTag !== FORMAT_BASELINE.openTag || closeTag !== FORMAT_BASELINE.closeTag || preamble !== FORMAT_BASELINE.preamble,
      }
    : { ...FORMAT_BASELINE, source: file, changed: false, error: 'unreadable' };
  formatCache.file = file;
  formatCache.mtimeMs = st ? st.mtimeMs : -1;
  formatCache.value = value;
  return value;
}

/** 把一串内容块拼成纯文本。 */
function textOfBlocks(blocks) {
  return (Array.isArray(blocks) ? blocks : []).filter((b) => b && b.type === 'text').map((b) => String(b.text ?? '')).join('\n');
}

/** 会话日志版本不符时的提示；等于期望版本时为空数组。 */
function logVersionNotices(events, lang) {
  const v = events && events[0] ? events[0].version : undefined;
  if (!Number.isInteger(v) || v === EXPECTED_LOG_VERSION) return [];
  return [{ code: 'session-version', text: smsg({ lang }, 'noticeVersion', v, EXPECTED_LOG_VERSION) }];
}

/** 契约提示：格式读不到 / 格式变了 / 版本不符。 */
function noticesFor(events, lang) {
  const out = [...logVersionNotices(events, lang)];
  const f = checkpointFormat();
  if (f.error) out.push({ code: 'checkpoint-format', text: smsg({ lang }, 'noticeFormatUnreadable') });
  else if (f.changed) out.push({ code: 'checkpoint-format', text: smsg({ lang }, 'noticeFormatChanged') });
  return out;
}

/** 压缩检查点：替换型 user/message，来源标记 compact-checkpoint。 */
function isCheckpointEvent(e) {
  if (!e || e.type !== 'user/message') return false;
  const op = e.surfaceOp;
  if (!op || typeof op !== 'object' || op.op !== 'replace') return false;
  const src = (e.data && e.data.source) || {};
  return src.kind === 'compact-checkpoint';
}

/** 一串内容块的原样拼接（不加分隔符，等于模型看到的连续文本）。 */
function rawOfBlocks(blocks) {
  return (Array.isArray(blocks) ? blocks : []).filter((b) => b && b.type === 'text').map((b) => String(b.text ?? '')).join('');
}

/** 按 DSH 追踪到的标签，把整段文本拆成「开标签前 / 中间 / 闭标签起」。 */
function splitFramed(text, fmt) {
  const s = String(text ?? '');
  const oi = s.indexOf(fmt.openTag);
  const ci = s.lastIndexOf(fmt.closeTag);
  if (oi < 0 || ci < 0 || ci < oi) return { framed: false, raw: s, body: s };
  return {
    framed: true,
    raw: s,
    head: s.slice(0, oi + fmt.openTag.length),
    body: s.slice(oi + fmt.openTag.length, ci),
    tail: s.slice(ci),
  };
}

/** 拆检查点：是否仍符合 DSH 的标准格式，以及可编辑的正文。 */
function checkpointBody(e, fmt) {
  const content = Array.isArray(e && e.data && e.data.content) ? e.data.content : [];
  const first = content[0] && content[0].type === 'text' ? String(content[0].text ?? '') : '';
  const last = content.length > 1 && content[content.length - 1] && content[content.length - 1].type === 'text'
    ? String(content[content.length - 1].text ?? '') : '';
  const standard = content.length >= 2
    && first.trimEnd().endsWith(fmt.openTag)
    && last.trim() === fmt.closeTag
    && content.every((b) => b && b.type === 'text');
  return { content, standard, body: standard ? textOfBlocks(content.slice(1, -1)) : textOfBlocks(content) };
}

/** 找检查点：seq 优先，其次按界面上看到的正文匹配；只有一个时直接用它。 */
function findCheckpoint(events, body, fmt) {
  const cps = events.filter((e) => isCheckpointEvent(e));
  if (!cps.length) return null;
  if (Number.isInteger(body.seq)) return cps.find((e) => e.seq === body.seq) || null;
  // 界面第几张压缩卡片（清空正文后没有文字可匹配，只能靠顺序）
  if (Number.isInteger(body.checkpointIndex) && body.checkpointIndex >= 0 && body.checkpointIndex < cps.length) return cps[body.checkpointIndex];
  const want = norm(body.text || '');
  if (want) {
    const scored = cps.filter((e) => {
      const got = norm(checkpointBody(e, fmt).body);
      if (!got) return false;
      return got.includes(want.slice(0, 40)) || want.includes(got.slice(0, 40));
    });
    if (scored.length === 1) return scored[0];
    if (scored.length > 1) return { ambiguous: true };
    return null;
  }
  return cps.length === 1 ? cps[0] : null;
}

/** 按 compactionId 找到同一笔压缩的 summary 事件。 */
function summaryEventOf(events, ev) {
  const cid = ev && ev.data && ev.data.source ? ev.data.source.compactionId : undefined;
  if (cid === undefined) return null;
  return events.find((e) => e.type === 'compaction/summary' && e.data && e.data.compactionId === cid) || null;
}

/** 改检查点正文：保留 DSH 的前言/开闭标签，只换中间；非标准格式则整体替换。 */
function applyCheckpointEdit(ev, next, fmt) {
  const parts = checkpointBody(ev, fmt);
  if (parts.standard) {
    const c = parts.content;
    ev.data.content = [c[0], { type: 'text', text: next }, c[c.length - 1]];
  } else {
    ev.data.content = [{ type: 'text', text: next }];
  }
  return parts.standard;
}

/** 两处一起改，界面与模型不打架；返回是否找到了对侧。 */
function syncCounterpart(events, ev, next) {
  const other = summaryEventOf(events, ev);
  if (!other) return false;
  other.data.summary = [{ type: 'text', text: next }];
  return true;
}

/** 处理 /read 的 checkpoint / summary。 */
function readCompactionTarget(body) {
  const hit = loadSession(body.session);
  if (!hit) return null;
  const fmt = checkpointFormat();
  if (body.kind === 'checkpoint') {
    const ev = findCheckpoint(hit.events, body, fmt);
    if (!ev) return null;
    if (ev.ambiguous) return { ambiguous: true, sessions: [body.session] };
    const parts = checkpointBody(ev, fmt);
    return {
      session: body.session, file: hit.file, events: hit.events, seq: ev.seq,
      standard: parts.standard,
      text: rawOfBlocks(parts.content) === '\u200b' ? '' : rawOfBlocks(parts.content),
      body: parts.body,
    };
  }
  const ev = Number.isInteger(body.seq)
    ? hit.events.find((e) => e.seq === body.seq && e.type === 'compaction/summary') || null
    : hit.events.filter((e) => e.type === 'compaction/summary').pop() || null;
  if (!ev) return null;
  return { session: body.session, file: hit.file, events: hit.events, seq: ev.seq, standard: true, text: textOfBlocks(ev.data && ev.data.summary) };
}

/** 处理 /edit 的 checkpoint / summary；返回 {code, obj}。 */
async function editCompaction(ctx, body) {
  const found = loadSession(body.session);
  if (!found) return { code: 404, obj: { ok: false, error: smsg(body, 'notFound') } };
  if (isRunning(ctx, body.session)) return { code: 409, obj: { ok: false, error: smsg(body, 'running') } };
  const fmt = checkpointFormat();
  let ev = null;
  if (body.kind === 'checkpoint') {
    ev = Number.isInteger(body.seq) ? found.events.find((e) => e.seq === body.seq && isCheckpointEvent(e)) || null : null;
    if (!ev) {
      const picked = findCheckpoint(found.events, body, fmt);
      if (picked && picked.ambiguous) return { code: 409, obj: { ok: false, error: smsg(body, 'ambiguous') } };
      ev = picked || null;
    }
  } else {
    ev = Number.isInteger(body.seq)
      ? found.events.find((e) => e.seq === body.seq && e.type === 'compaction/summary') || null
      : found.events.filter((e) => e.type === 'compaction/summary').pop() || null;
  }
  if (!ev) return { code: 404, obj: { ok: false, error: smsg(body, 'notFound') } };
  const before = body.kind === 'checkpoint'
    ? rawOfBlocks(ev.data && ev.data.content)
    : textOfBlocks(ev.data && ev.data.summary);
  const notices = noticesFor(found.events, body.lang);
  if (body.dry) return { code: 200, obj: { ok: true, dry: true, seq: ev.seq, kind: body.kind, before: before.slice(0, 60), beforeFull: before.slice(0, 4000), notices } };
  const next = String(body.newText ?? '');
  // 允许清空；空正文写一个零宽占位，避免给模型发一条真正空的消息
  const storeText = next === '' ? '\u200b' : next;
  let standard = true;
  let syncText = next;
  let synced = false;
  if (body.kind === 'checkpoint') {
    // 编辑框里给的是原文；按追踪到的标签判断它还是不是标准格式
    const split = splitFramed(storeText, fmt);
    standard = split.framed;
    if (split.framed) {
      ev.data.content = [
        { type: 'text', text: split.head },
        { type: 'text', text: split.body },
        { type: 'text', text: split.tail },
      ];
    } else {
      ev.data.content = [{ type: 'text', text: storeText }];
    }
    syncText = split.framed ? split.body : storeText;
    synced = syncCounterpart(found.events, ev, syncText);
  } else {
    ev.data.summary = [{ type: 'text', text: next }];
    synced = syncCounterpart(found.events, ev, next);
  }
  let done;
  try {
    done = await commitLog(ctx, body.session, found.file, found.events);
  } catch (e) {
    return { code: 500, obj: { ok: false, error: String((e && e.message) || e), notices } };
  }
  // 与其它编辑一致：记「保存前内容」给「还原」撤销上一次保存；会话继续往前走后由 undoFor 作废
  const ukey = undoKey(body.session, ev.seq, 0);
  if (body.restore) UNDO.delete(ukey);
  else if (!UNDO.has(ukey)) UNDO.set(ukey, { text: before, kind: 'checkpoint', field: 'raw', blockIndex: 0, anchorSeq: found.events.length ? found.events[found.events.length - 1].seq : undefined });
  return {
    code: 200,
    obj: {
      ok: true, seq: ev.seq, kind: body.kind, standard, synced, events: done.count,
      body: body.kind === 'checkpoint' ? (splitFramed(next, fmt).framed ? splitFramed(next, fmt).body : next) : next,
      notices,
    },
  };
}

// 数据目录只在这一处解析，其余读取路径全部相对它拼接，不写死任何绝对路径。
// Windows 的 Electron 主进程没有 HOME，所以逐级兜底到 os.homedir()。
let homeCache;
function dshHome() {
  if (homeCache !== undefined) return homeCache;
  if (process.env.DSH_HOME) homeCache = process.env.DSH_HOME;
  else homeCache = join(process.env.HOME || homedir(), '.dsh');
  return homeCache;
}

function sessionsRoot() { return join(dshHome(), 'sessions'); }

function findFile(id) {
  const root = sessionsRoot();
  if (!existsSync(root)) return null;
  for (const ws of readdirSync(root)) {
    const f = join(root, ws, id, 'session.v4.jsonl.zstd');
    if (existsSync(f)) return { file: f, ws };
  }
  return null;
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
  return text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

// 物理编码必须与 DSH 一致：第 1 帧只装题头一行，之后的事件另起帧。
export function encodeLog(events) {
  if (!Array.isArray(events) || events.length === 0) throw new Error('日志为空');
  if (!events[0] || events[0].type !== 'session') throw new Error('日志第一条必须是 session 题头，已放弃写入');
  const headerFrame = zstdCompressSync(Buffer.from(JSON.stringify(events[0]) + '\n', 'utf8'));
  const body = events.slice(1).map((e) => JSON.stringify(e) + '\n').join('');
  if (body === '') return headerFrame;
  return Buffer.concat([headerFrame, zstdCompressSync(Buffer.from(body, 'utf8'))]);
}

function writeBytes(file, bytes) {
  const tmp = file + '.msg-edit-tmp';
  try {
    writeFileSync(tmp, bytes);
    renameSync(tmp, file);
  } catch (e) {
    try { unlinkSync(tmp); } catch {}
    throw e;
  }
}

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const textOf = (m) => (m && Array.isArray(m.content) ? m.content.filter((b) => b.type === 'text').map((b) => b.text).join('') : '');

const KINDS = {
  user:      { type: 'user/message',      blocks: (e) => e.data.content,          text: (e) => textOf(e.data) },
  assistant: { type: 'assistant/message', blocks: (e) => e.data.message.content,  text: (e) => textOf(e.data.message) },
  image:     { type: 'user/message',      blocks: (e) => e.data.content,          text: (e) => textOf(e.data) },
};

function storeOf(ctx) { const sp = Reflect.get(ctx, 'sessionPersistence'); return sp && typeof sp.open === 'function' ? sp : null; }
function liveSessions(ctx) { const s = Reflect.get(ctx, 'sessions'); return s && typeof s.list === 'function' ? s.list().map((x) => ({ id: x.id })) : []; }
function isRunning(ctx, id) { const a = Reflect.get(ctx, 'agents'); const g = a && typeof a.get === 'function' ? a.get(id) : undefined; return !!(g && g.status === 'running'); }
function reasoningText(e) { return ((e.data && e.data.message && e.data.message.content) || []).filter((b) => b.type === 'reasoning').map((b) => b.text).join(''); }

function deepFreezeAll(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreezeAll(value[key]);
  }
  return value;
}

// 写完盘之后，把同一个会话在内存里的历史也换成新内容，并清掉快照缓存。
// 少了这一步，切走再回来时客户端拿到的是内存里的旧文本（磁盘却是新的）。
function syncLiveSession(ctx, id, freshEvents) {
  // 同一个会话 id 可能同时存在两个活着的 Session 实例：会话仓库里的那份，
  // 和正在跑的 agent 自己持有的那份。只改仓库那份，agent 下一次请求仍然用它的旧历史。
  const sessions = Reflect.get(ctx, 'sessions');
  const live = sessions && typeof sessions.get === 'function' ? sessions.get(id) : undefined;
  const agents = Reflect.get(ctx, 'agents');
  const agent = agents && typeof agents.get === 'function' ? agents.get(id) : undefined;
  const owned = agent && agent.session;
  const targets = [];
  if (live && Array.isArray(live.log)) targets.push(live);
  if (owned && Array.isArray(owned.log) && owned !== live) targets.push(owned);
  if (!targets.length) return 0;

  const bySeq = new Map();
  for (const e of freshEvents) if (e && Number.isInteger(e.seq)) bySeq.set(e.seq, e);
  let total = 0;
  const diag = { targets: targets.length, same: owned === live, store: null, agent: null };
  for (let ti = 0; ti < targets.length; ti++) {
    const target = targets[ti];
    let changed = 0;
    const changedSeqs = [];
    for (let i = 0; i < target.log.length; i++) {
      const old = target.log[i];
      if (!old || !Number.isInteger(old.seq)) continue;
      const ne = bySeq.get(old.seq);
      if (!ne) continue;
      if (JSON.stringify(old) === JSON.stringify(ne)) continue;
      const nextEvent = deepFreezeAll(JSON.parse(JSON.stringify(ne)));
      target.log[i] = nextEvent;
      // DSH 的界面和会话 API 读 Session.data 的 events 快照，模型读 Session.log。
      // 只换 log 会让界面继续拿旧快照；同步 data.events 并清掉快照缓存，两边才一致。
      const data = Reflect.get(target, 'data');
      const dataEvents = data && Reflect.get(data, 'events');
      if (Array.isArray(dataEvents)) {
        const at = dataEvents.findIndex((e) => e && e.seq === old.seq);
        if (at >= 0) dataEvents[at] = nextEvent;
        try { Reflect.set(data, 'eventsSnapshot', undefined); } catch {}
      }
      changedSeqs.push(old.seq);
      changed++;
    }
    if (!changed) continue;
    target.eventsSnapshot = void 0;
    const bump = invalidateDerivedHistory(target);
    const probe = probeDerived(target, freshEvents, changedSeqs);
    const slot = ti === 0 && owned !== live ? 'store' : (target === owned ? 'agent' : 'store');
    diag[slot] = { changed, bump, derived: probe };
    total += changed;
  }
  DIAG.last = { ...diag };
  return total;
}


function invalidateDerivedHistory(live) {
  const surface = Reflect.get(live, 'surfaceManager');
  const state = surface && Reflect.get(surface, '_state');
  if (state && Number.isInteger(state.contentGeneration)) { state.contentGeneration += 1; return { ok: true, generation: state.contentGeneration }; }
  return { ok: false, reason: surface ? 'no _state.contentGeneration' : 'no surfaceManager' };
}

function probeDerived(live, freshEvents, seqs) {
  try {
    if (typeof live.deriveMessages !== 'function') return { error: 'no deriveMessages' };
    const messages = live.deriveMessages();
    const texts = [];
    for (const m of messages) for (const b of (m.content || [])) {
      if (b && b.type === 'reasoning' && typeof b.text === 'string') texts.push(b.text);
    }
    const wanted = [];
    for (const e of freshEvents) {
      if (!e || seqs.indexOf(e.seq) < 0 || e.type !== 'assistant/message') continue;
      for (const b of ((e.data && e.data.message && e.data.message.content) || [])) {
        if (b && b.type === 'reasoning' && typeof b.text === 'string') wanted.push(b.text);
      }
    }
    return { wanted: wanted.length, hits: wanted.map((w) => texts.some((t) => t === w)) };
  } catch (err) { return { error: String((err && err.message) || err) }; }
}

export const DIAG = { last: null };

// 最近一次保存的「保存前内容」，给「还原」键用来撤销已保存的修改。
// 只放内存，不落盘（插件约定不写备份），重启或热载后自然清空。
export const UNDO = new Map();
function undoKey(session, seq, blockIndex) {
  return [session, seq, Number.isInteger(blockIndex) ? blockIndex : 0].join('|');
}
// 还原点绑定在“记下它时的会话末尾”。之后会话一旦又往前走（用户发了消息），
// 这份旧还原点就作废——还原不该跨过用户后来发出的消息。
export function undoFor(session, seq, blockIndex, lastSeq) {
  const k = undoKey(session, seq, blockIndex);
  const u = UNDO.get(k);
  if (!u) return {};
  if (Number.isInteger(u.anchorSeq) && Number.isInteger(lastSeq) && u.anchorSeq !== lastSeq) {
    UNDO.delete(k);
    return {};
  }
  return { undo: u.text, undoVia: u.via, undoMessageSeq: u.messageSeq, undoField: u.field };
}

// 写一笔事务：能拿到写租约就拿，拿不到就直接原子改写；写完自己解压回读验条数，
// 再让 DSH 自己读一遍（打不开这条会话时跳过），任何一步不对就原样写回。
export async function commitLog(ctx, id, file, events) {
  const sp = storeOf(ctx);
  const before = readFileSync(file);
  let lease = null;
  if (sp) { try { lease = await sp.open(id, 'write'); } catch { lease = null; } }
  try {
    writeBytes(file, encodeLog(events));
    const back = readEvents(file);
    if (back.length !== events.length || !back[0] || back[0].type !== 'session') {
      throw new Error('回验失败：写后读回 ' + back.length + ' 条，期望 ' + events.length + ' 条');
    }
    if (sp) {
      try {
        const reader = await sp.open(id, 'read');
        let got = -1;
        try { got = (await reader.read()).events.length; } finally { try { await reader.close(); } catch {} }
        if (got !== events.length - 1) throw new Error('回验失败：DSH 读回 ' + got + ' 条，期望 ' + (events.length - 1) + ' 条');
      } catch (e) {
        if (/回验失败/.test(String(e && e.message ? e.message : e))) throw e;
        // 会话不在活动列表里时 DSH 打不开，跳过这一步
      }
    }
    // 磁盘已经对了，再把运行时内存里的同一条历史换成新内容，切会话回来才不会看到旧文本。
    syncLiveSession(ctx, id, back);
    return { count: events.length - 1, direct: !lease };
  } catch (e) {
    try { writeBytes(file, before); } catch (e2) { throw new Error('写入失败且回滚也失败：' + (e2 && e2.message ? e2.message : e2)); }
    throw e;
  } finally { if (lease) { try { await lease.close(); } catch {} } }
}

// —— 按位置定位（首选）。界面上的消息顺序与日志里的事件顺序一致，
//    所以「第几轮 + 本轮第几条」比拿渲染后的文字去比可靠：代码块会被插入
//    「代码块 / bash」标签，用户消息的正文还可能只存在 inbox 事件里。
function turnRange(events, turn) {
  const start = events.findIndex((e) => e.type === 'turn/start' && e.data && e.data.turn === turn);
  if (start < 0) return null;
  let end = events.length;
  for (let i = start + 1; i < events.length; i++) {
    const e = events[i];
    if (e.type === 'turn/end' && e.data && e.data.turn === turn) { end = i; break; }
    if (e.type === 'turn/start' && e.data && e.data.turn !== turn) { end = i; break; }
  }
  return { start, end };
}

// 用户气泡只对应 source.kind === 'user' 的 user/message；时间提示等不是气泡。
function userRowsInTurn(events, turn) {
  const r = turnRange(events, turn);
  if (!r) return [];
  return events.slice(r.start, r.end).filter((e) =>
    e.type === 'user/message' && e.data && e.data.source && e.data.source.kind === 'user');
}

function assistantRowsInTurn(events, turn) {
  return events.filter((e) => e.type === 'assistant/message' && e.data && e.data.turn === turn);
}

// 正文为空时，真实文字常常只落在 agent/inbox/spliced 的 inserted 里（按消息 id 关联）。
export function inboxTextFor(events, message) {
  if (!message || !message.data) return null;
  const id = message.data.id;
  const rpc = message.data.source && message.data.source.rpcId;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type !== 'agent/inbox/spliced' || !e.data || !Array.isArray(e.data.inserted)) continue;
    for (let k = 0; k < e.data.inserted.length; k++) {
      const it = e.data.inserted[k];
      if (!it) continue;
      if ((id && it.id === id) || (!id && rpc && it.source && it.source.rpcId === rpc)) {
        const text = textOf(it);
        if (text) return { text, seq: e.seq, index: k, event: e, item: it };
      }
    }
  }
  return null;
}

// 用户图片在日志里有两份：agent/inbox/spliced.inserted（原始输入）和 user/message（会话副本）。
// 只改 user/message 会让磁盘、模型上下文和界面读到不同的图片；替换时按消息 id/rpcId 两份一起换。
function mirrorInboxImage(events, message, oldId, nextAttachment, imageIndex) {
  if (!message || !oldId || !Array.isArray(events)) return 0;
  const wantId = String(oldId);
  const msgId = message.id;
  const rpcId = message.source && message.source.rpcId;
  let changed = 0;
  for (const ev of events) {
    if (!ev || ev.type !== 'agent/inbox/spliced' || !ev.data || !Array.isArray(ev.data.inserted)) continue;
    for (const item of ev.data.inserted) {
      if (!item) continue;
      const sameMessage = (msgId && item.id === msgId) || (rpcId && item.source && item.source.rpcId === rpcId);
      if (!sameMessage) continue;
      const content = Array.isArray(item.content) ? item.content : [];
      const imgs = content.filter((b) => b && b.type === 'image');
      const attId = (b) => String(((b && b.attachment) || {}).attachmentId || '');
      let at = imgs[imageIndex] && attId(imgs[imageIndex]) === wantId ? imageIndex : imgs.findIndex((b) => attId(b) === wantId);
      // 旧会话可能已经出现 inbox 与 user/message 版本不一致；按同一图片位置兜底修正。
      if (at < 0 && imgs[imageIndex]) at = imageIndex;
      if (at < 0) continue;
      imgs[at].attachment = { ...nextAttachment };
      changed++;
    }
  }
  return changed;
}

function loadSession(sessionId) {
  const found = findFile(sessionId);
  if (!found) return null;
  return { file: found.file, events: readEvents(found.file) };
}

// 界面节点的 node-key 里带着消息 id：input-message{uuid}，与日志 data.id 一致。
export function resolveById(sessionId, id) {
  const s = loadSession(sessionId);
  if (!s || !id) return null;
  const msg = s.events.find((e) => e.type === 'user/message' && e.data && e.data.id === id);
  if (msg) return { session: sessionId, file: s.file, events: s.events, seq: msg.seq, event: msg };
  for (const e of s.events) {
    if (e.type !== 'agent/inbox/spliced' || !e.data || !Array.isArray(e.data.inserted)) continue;
    const k = e.data.inserted.findIndex((it) => it && it.id === id);
    if (k >= 0) return { session: sessionId, file: s.file, events: s.events, seq: e.seq, event: e, inboxIndex: k };
  }
  return null;
}

// 助手节点的 node-key 是 assistant-step{turn}:{step}，与日志的 turn/step 一一对应。
export function resolveByStep(sessionId, turn, step) {
  const s = loadSession(sessionId);
  if (!s || !Number.isInteger(turn) || !Number.isInteger(step)) return null;
  const pick = s.events.find((e) => e.type === 'assistant/message'
    && e.data && e.data.turn === turn && e.data.step === step);
  if (!pick) return null;
  return { session: sessionId, file: s.file, events: s.events, seq: pick.seq, event: pick };
}

// 点名的会话 + 轮次 + 轮内序号 → 具体事件。找不到返回 null。
export function resolveByIndex(sessionId, kind, turn, index) {
  if (!sessionId || !Number.isInteger(turn) || !Number.isInteger(index) || index < 0) return null;
  const found = findFile(sessionId);
  if (!found) return null;
  const events = readEvents(found.file);
  const rows = kind === 'user' ? userRowsInTurn(events, turn)
    : kind === 'assistant' ? assistantRowsInTurn(events, turn)
      : [];
  if (index >= rows.length) return null;
  const pick = rows[index];
  return { session: sessionId, file: found.file, events, seq: pick.seq, event: pick, index };
}

// 一条会话里找出匹配事件；找不到返回 null
function matchInSession(sessionId, kind, w, hasTurn, turn, field) {
  const found = findFile(sessionId);
  if (!found) return null;
  const events = readEvents(found.file);
  const spec = KINDS[kind];
  if (!spec) return null;
  const typed = events.filter((e) => e.type === spec.type);
  const turnAware = typed.some((e) => Number.isInteger(e.data && e.data.turn));
  const inTurn = hasTurn && turnAware ? typed.filter((e) => e.data.turn === turn) : [];
  const scope = hasTurn && turnAware ? inTurn : typed;
  // 界面里的文字前面可能粘着“思考”标签、分隔符是空的、首行把 ** 去掉了、末尾还可能被截断。
  // 所以：去掉 markdown 标记，再允许跳过开头最多 6 个字符比。
  const plain = (s) => norm(s).replace(/[*\u0060#]/g, '');
  const textMatch = (e) => {
    if (!w) return true;
    const stored = plain(kind === 'assistant' && field === 'reasoning' ? reasoningText(e) : spec.text(e));
    if (!stored) return false;
    for (const base of new Set([norm(w), plain(w)])) {
      if (stored.includes(base)) return true;
      for (let k = 1; k <= 6; k++) {
        const s = base.slice(k).trim();
        if (s.length >= 12 && stored.includes(s)) return true;
      }
    }
    return stored.length > 20 && plain(w).includes(stored);
  };
  // 这一轮里同类只有一条：编号就够，不用比文字
  let rows = hasTurn && inTurn.length === 1 ? [inTurn[0]] : scope.filter(textMatch);
  if (!rows.length && w && hasTurn) {
    const global = typed.filter(textMatch);
    if (global.length === 1) rows = global;
  }
  return rows.length ? { session: sessionId, file: found.file, events, matches: rows } : null;
}

function diskSessionIds() {
  const root = sessionsRoot();
  if (!existsSync(root)) return [];
  const out = [];
  for (const ws of readdirSync(root)) {
    if (ws.startsWith('.')) continue;
    let ids = [];
    try { ids = readdirSync(join(root, ws)); } catch { continue; }
    for (const sid of ids) if (existsSync(join(root, ws, sid, 'session.v4.jsonl.zstd'))) out.push(sid);
  }
  return out;
}

// 定位顺序：点名的会话 → 活动会话 → 磁盘上所有会话（界面可能正在显示旧会话/分叉）
export function locate(ctx, sessionId, kind, want, field, turn) {
  const w = norm(want);
  const hasTurn = Number.isInteger(turn);
  if (!w && !hasTurn) return null;

  if (sessionId) {
    const one = matchInSession(sessionId, kind, w, hasTurn, turn, field);
    if (one) return pickFrom(one);
    // 点名的会话确实存在却没匹配上：就此打住，绝不跑到别的对话里去猜
    if (findFile(sessionId)) return null;
  }
  const hits = [];
  for (const s of liveSessions(ctx)) {
    if (s.id === sessionId) continue;
    const m = matchInSession(s.id, kind, w, hasTurn, turn, field);
    if (m) hits.push(m);
  }
  if (!hits.length) {
    for (const sid of diskSessionIds()) {
      if (sid === sessionId || hits.some((h) => h.session === sid)) continue;
      const m = matchInSession(sid, kind, w, hasTurn, turn, field);
      if (m) hits.push(m);
    }
  }
  if (!hits.length) return null;
  if (hits.length > 1) {
    // 多份内容一样（分叉/副本）：优先当前活动的那条；都不是就取最近修改过的那条
    const liveIds = new Set(liveSessions(ctx).map((s) => s.id));
    const liveHits = hits.filter((h) => liveIds.has(h.session));
    if (liveHits.length === 1) return { ...pickFrom(liveHits[0]), picked: 'live' };
    let best = hits[0];
    let bestTime = -1;
    for (const h of hits) {
      let t = 0;
      try { t = statSync(h.file).mtimeMs; } catch {}
      if (t > bestTime) { bestTime = t; best = h; }
    }
    return { ...pickFrom(best), picked: 'newest' };
  }
  return pickFrom(hits[0]);
}

function pickFrom(hit) {
  const pick = hit.matches[hit.matches.length - 1];
  return { session: hit.session, file: hit.file, events: hit.events, seq: pick.seq, event: pick };
}


// —— 换图后的旧图清理：只有“整个会话库里再没有任何引用”时才删对象文件。
//    附件对象是内容寻址、不可变的；同一张图被多处引用时删了会把别处弄坏，所以先扫引用。
function attachmentObjectPath(ctx, ref) {
  const atts = Reflect.get(ctx, 'attachments');
  if (atts && typeof atts.imageHostPath === 'function') {
    try { const p = atts.imageHostPath(ref); if (p) return p; } catch {}
  }
  return null;
}

export function referencedAnywhere(id) {
  const needle = String(id || '');
  if (!needle) return true;
  const root = sessionsRoot();
  if (!existsSync(root)) return false;
  for (const ws of readdirSync(root)) {
    if (ws.startsWith('.')) continue;
    let ids = [];
    try { ids = readdirSync(join(root, ws)); } catch { continue; }
    for (const sid of ids) {
      const f = join(root, ws, sid, 'session.v4.jsonl.zstd');
      if (!existsSync(f)) continue;
      try { if (zstdDecompressSync(readFileSync(f)).toString('utf8').includes(needle)) return true; } catch {}
    }
  }
  return false;
}

export function dropIfUnused(ctx, ref, label, lang) {
  const id = ref && ref.attachmentId;
  if (!id) return { deleted: false, reason: smsg({ lang }, 'noRef') };
  if (referencedAnywhere(id)) return { deleted: false, reason: smsg({ lang }, 'kept') };
  void label;
  const path = attachmentObjectPath(ctx, ref) || join(dshHome(), 'attachments', 'v1', 'objects', String(id).slice(0, 2), String(id));
  try { unlinkSync(path); return { deleted: true, path }; }
  catch (e) { return { deleted: false, reason: (e && e.message ? e.message : String(e)) }; }
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export { checkpointFormat, checkpointBody, noticesFor, readCompactionTarget, editCompaction, findCheckpoint, EXPECTED_LOG_VERSION };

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
          return send(res, 200, { ok: true, sessions: liveSessions(ctx).map((s) => ({ id: s.id, running: isRunning(ctx, s.id) })) });
        }
        if (url.pathname === PREFIX + '/notice' && req.method === 'POST') {
          // 契约自检：会话日志版本 / DSH 压缩格式。界面上没有任何常驻元素，只在不对时冒一条提示。
          const body = await readBody(req);
          const found = typeof body.session === 'string' && body.session ? findFile(body.session) : null;
          const events = found ? readEvents(found.file) : [];
          return send(res, 200, { ok: true, notices: noticesFor(events, body.lang) });
        }
        if (url.pathname === PREFIX + '/read' && req.method === 'POST') {
          // 点“编辑”时先来取原文：定位到具体事件，把日志里的原文交还给界面
          const body = await readBody(req);
          // 压缩检查点 / 压缩摘要：走契约追踪的读取分支，读原文时顺带带回契约提示
          if (body.kind === 'checkpoint' || body.kind === 'summary') {
            const t = readCompactionTarget(body);
            if (!t) return send(res, 404, { ok: false, error: smsg(body, 'notFound') });
            if (t.ambiguous) return send(res, 409, { ok: false, error: smsg(body, 'ambiguous'), sessions: t.sessions });
            const lastSeq = t.events && t.events.length ? t.events[t.events.length - 1].seq : undefined;
            return send(res, 200, {
              ok: true, session: t.session, seq: t.seq, kind: body.kind, standard: t.standard,
              text: t.text, notices: noticesFor(t.events, body.lang),
              ...undoFor(t.session, t.seq, 0, lastSeq),
            });
          }
          if (body.kind === 'image') return send(res, 400, { ok: false, error: smsg(body, 'imageNoText') });
          let hit = null;
          let byIndex = false;
          // 第一优先：界面节点自带的锚点（用户消息 id / 助手 轮次+步号），完全精确。
          if (body.kind === 'user' && body.msgId) {
            hit = resolveById(body.session, body.msgId);
          } else if (body.kind === 'assistant' && Number.isInteger(body.turn) && Number.isInteger(body.step)) {
            hit = resolveByStep(body.session, body.turn, body.step);
          }
          // 没有锚点才退回轮内序号。
          if (!hit && Number.isInteger(body.turn) && Number.isInteger(body.index)
            && (body.kind === 'user' || body.kind === 'assistant')) {
            hit = resolveByIndex(body.session, body.kind, body.turn, body.index);
            byIndex = !!hit;
          }
          // 界面可能是虚拟列表、只渲染了一部分，序号会偏。用界面文字的前 6 字复核，
          // 对不上就退回文字匹配（宁可 404，也不能改到别的消息）。
          if (hit && byIndex && body.text) {
            const a = norm(body.text).slice(0, 6);
            let hay = norm(textOf(hit.event.data && hit.event.data.message) || textOf(hit.event.data));
            if (!hay && body.kind === 'user') {
              const inb = inboxTextFor(hit.events, hit.event);
              if (inb) hay = norm(inb.text);
            }
            if (hay && a && !hay.includes(a)) { hit = null; byIndex = false; }
          }
          if (!hit) {
            hit = (body.anchor && body.field === 'reasoning')
              ? locate(ctx, body.session, 'assistant', body.anchor, 'content', body.turn)
              : locate(ctx, body.session, body.kind, body.text, body.field, body.turn);
          }
          if (!hit) return send(res, 404, { ok: false, error: smsg(body, 'notFound') });
          if (hit.ambiguous) return send(res, 409, { ok: false, error: smsg(body, 'ambiguous') });
          const ev = hit.event;
          // 按 id 直接命中 inbox 事件时，正文就在 inserted 里。
          if (body.kind === 'user' && ev.type === 'agent/inbox/spliced') {
            const k = Number.isInteger(hit.inboxIndex) ? hit.inboxIndex : 0;
            const item = (ev.data.inserted || [])[k];
            if (item) {
              const mate = hit.events.find((e) => e.type === 'user/message' && e.data && e.data.id === item.id);
              return send(res, 200, {
                ok: true, session: hit.session, seq: ev.seq, blockIndex: k,
                text: textOf(item), via: 'inbox', messageSeq: mate ? mate.seq : undefined,
                ...undoFor(hit.session, ev.seq, k, hit.events.at(-1) && hit.events.at(-1).seq),
              });
            }
          }
          // 用户气泡的正文可能只落在 inbox 事件里；把那份原文交还界面，并记下要改哪里。
          // 用户消息始终以 inbox 那份为准（它才是模型真正读到的正文），seq 也稳定在这里，
          // 这样“还原”记录的键不会因为 user/message 后来被补上正文而漂移。
          if (body.kind === 'user') {
            const inb = inboxTextFor(hit.events, ev);
            if (inb) return send(res, 200, {
              ok: true, session: hit.session, seq: inb.seq, blockIndex: inb.index,
              text: inb.text, via: 'inbox', messageSeq: ev.seq,
              ...undoFor(hit.session, inb.seq, inb.index, hit.events.at(-1) && hit.events.at(-1).seq),
            });
          }
          let text = '';
          let blockIndex = -1;
          {
            const spec = KINDS[body.kind];
            if (!spec) return send(res, 400, { ok: false, error: smsg(body, 'unsupported') });
            const want = body.kind === 'assistant' && body.field === 'reasoning' ? 'reasoning' : 'text';
            const blocks = spec.blocks(ev);
            let idx = Number.isInteger(body.blockIndex) ? body.blockIndex : blocks.findIndex((b) => b.type === want);
            if (want === 'reasoning' && Number.isInteger(body.reasonIndex) && body.reasonIndex >= 0) {
              const rs = [];
              blocks.forEach((b, i) => { if (b.type === 'reasoning') rs.push(i); });
              if (rs[body.reasonIndex] !== undefined) idx = rs[body.reasonIndex];
            }
            if (idx < 0 || !blocks[idx]) return send(res, 409, { ok: false, error: smsg(body, 'noBlock') });
            text = String(blocks[idx].text ?? '');
            blockIndex = idx;
          }
          return send(res, 200, { ok: true, session: hit.session, seq: ev.seq, blockIndex, text, ...undoFor(hit.session, ev.seq, blockIndex, hit.events.at(-1) && hit.events.at(-1).seq) });
        }
        if (url.pathname === PREFIX + '/edit' && req.method === 'POST') {
          const body = await readBody(req);
          // 压缩检查点 / 压缩摘要：两处一起改，界面与模型不打架
          if (body.kind === 'checkpoint' || body.kind === 'summary') {
            const handled = await editCompaction(ctx, body);
            return send(res, handled.code, handled.obj);
          }
          let kind = 'assistant';
          if (typeof body.kind === 'string' && body.kind) {
            if (KINDS[body.kind]) kind = body.kind;
            else return send(res, 400, { ok: false, error: smsg(body, 'unsupportedEdit', body.kind) });
          }
          // 文字类只认序号（界面点编辑前一定先调 /read）；图片没有原文可读，仍按文字找
          if (kind !== 'image' && (!Number.isInteger(body.seq) || !body.session)) {
            return send(res, 400, { ok: false, error: smsg(body, 'missingSeq') });
          }
          let hit = null;
          {
            const found = findFile(body.session);
            if (found) {
              const events = readEvents(found.file);
              // 图片请求没有 seq：不能拿 undefined 去匹配，否则会命中没有 seq 的 session 题头
              const ev = Number.isInteger(body.seq) ? events.find((e) => e.seq === body.seq) : null;
              if (ev) hit = { session: body.session, file: found.file, events, seq: body.seq, event: ev };
            }
          }
          if (!hit && kind === 'image') hit = locate(ctx, body.session, 'image', body.text, 'text', body.turn);
          if (!hit) {
            const head = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
            const liveIds = liveSessions(ctx).map((s) => s.id).join(',');
            return send(res, 404, {
              ok: false,
              error: smsg(body, 'notFound') + ' | session=' + String(body.session || '(none)')
                + ' turn=' + String(body.turn) + ' field=' + String(body.field || '')
                + ' text=' + JSON.stringify(head) + ' | live=' + (liveIds || '(empty)'),
            });
          }
          if (hit.ambiguous) return send(res, 409, { ok: false, error: smsg(body, 'ambiguous'), sessions: hit.sessions });
          if (isRunning(ctx, hit.session)) return send(res, 409, { ok: false, error: smsg(body, 'running') });

          // 用户消息的正文存在 inbox 的 inserted 里：改那一份，并把同 id 的空 user/message 一起补上。
          if (hit.event.type === 'agent/inbox/spliced' && kind === 'user') {
            const ii = Number.isInteger(body.blockIndex) ? body.blockIndex : 0;
            const item = (hit.event.data.inserted || [])[ii];
            if (!item) return send(res, 409, { ok: false, error: smsg(body, 'noInsert') });
            const before = textOf(item);
            const newText = String(body.newText ?? '');
            const reportInbox = { session: hit.session, seq: hit.seq, kind: 'user', via: 'inbox', blockIndex: ii, before: before.slice(0, 60) };
            if (body.dry) return send(res, 200, { ok: true, dry: true, ...reportInbox, beforeFull: before.slice(0, 4000) });
            const blocks = Array.isArray(item.content) ? item.content : [];
            const bi = blocks.findIndex((b) => b.type === 'text');
            if (bi >= 0) blocks[bi].text = newText;
            else { item.content = [{ type: 'text', text: newText }]; }
            let syncSeq = Number.isInteger(body.messageSeq) ? body.messageSeq : -1;
            if (syncSeq < 0) {
              const same = hit.events.find((e) => e.type === 'user/message' && e.data && e.data.id === item.id);
              if (same) syncSeq = same.seq;
            }
            const msg = syncSeq >= 0 ? hit.events.find((e) => e.seq === syncSeq && e.type === 'user/message') : null;
            if (msg && msg.data) {
              if (!Array.isArray(msg.data.content)) msg.data.content = [];
              const mi = msg.data.content.findIndex((b) => b.type === 'text');
              if (mi >= 0) msg.data.content[mi].text = newText;
              else msg.data.content.push({ type: 'text', text: newText });
            }
            const done = await commitLog(ctx, hit.session, hit.file, hit.events);
            if (body.restore) UNDO.delete(undoKey(hit.session, hit.seq, ii));
            else if (!UNDO.has(undoKey(hit.session, hit.seq, ii))) UNDO.set(undoKey(hit.session, hit.seq, ii), { text: before, kind: 'user', field: 'text', via: 'inbox', messageSeq: syncSeq >= 0 ? syncSeq : undefined, blockIndex: ii, anchorSeq: hit.events.at(-1) && hit.events.at(-1).seq });
            return send(res, 200, { ok: true, ...reportInbox, events: done.count, direct: !!done.direct, diag: DIAG.last });
          }

          let target = null;
          let report;
          let purgeOld = null, freshRef = null;
          let restorable = null;
          if (kind === 'image') {
            const blocks = (hit.event.data.content || []).filter((b) => b.type === 'image');
            const ii = Number.isInteger(body.imageIndex) ? body.imageIndex : 0;
            if (!blocks[ii]) return send(res, 409, { ok: false, error: smsg(body, 'noImageIndex', ii) });
            const att = blocks[ii].attachment || {};
            if (body.field !== 'replace') return send(res, 400, { ok: false, error: smsg(body, 'onlyReplace') });
            {
              const inp = body.image || {};
              const buf = Buffer.from(String(inp.base64 || ''), 'base64');
              if (!buf.length) return send(res, 400, { ok: false, error: smsg(body, 'noBytes') });
              const atts = Reflect.get(ctx, 'attachments');
              if (!atts || typeof atts.saveImage !== 'function') return send(res, 500, { ok: false, error: smsg(body, 'noAttachments') });
              // 干跑不该落盘：先报告，再决定要不要存新图
              if (body.dry) return send(res, 200, {
                ok: true, dry: true, session: hit.session, seq: hit.seq, kind, imageIndex: ii,
                before: String(att.name || att.attachmentId).slice(0, 60), willPurgeOld: String(att.attachmentId || ''),
              });
              let ref;
              try { ref = await atts.saveImage({ data: buf, mediaType: String(inp.mediaType || 'image/png'), name: String(inp.name || att.name || 'image') }); }
              catch (e) { return send(res, 400, { ok: false, error: smsg(body, 'saveFailed', (e && e.message ? e.message : e)) }); }
              freshRef = ref;
              purgeOld = att;
              report = { session: hit.session, seq: hit.seq, kind, imageIndex: ii, before: String(att.name || att.attachmentId).slice(0, 60), newRef: String(ref.attachmentId) };
              const nextAttachment = { attachmentId: ref.attachmentId, mediaType: ref.mediaType, bytes: ref.bytes, width: ref.width, height: ref.height, ...(ref.name === undefined ? {} : { name: ref.name }) };
              blocks[ii].attachment = nextAttachment;
              report.inboxCopies = mirrorInboxImage(hit.events, hit.event.data, att.attachmentId, nextAttachment, ii);
            }
          } else {
            const spec = KINDS[kind];
            const want = kind === 'assistant' && body.field === 'reasoning' ? 'reasoning' : 'text';
            const blocks = spec.blocks(hit.event);
            const idx = Number.isInteger(body.blockIndex) ? body.blockIndex : blocks.findIndex((b) => b.type === want);
            if (idx < 0 || !blocks[idx] || blocks[idx].type !== want) return send(res, 409, { ok: false, error: smsg(body, 'noWant', want) });
            const before = String(blocks[idx].text ?? '');
            report = { session: hit.session, seq: hit.seq, kind, blockIndex: idx, field: want, before: before.slice(0, 60) };
            if (body.dry) return send(res, 200, { ok: true, dry: true, ...report, beforeFull: before.slice(0, 4000) });
            target = { block: blocks[idx], field: 'text' };
            restorable = { text: before, kind, field: want, blockIndex: idx };
          }

          if (target && target.block) {
            const isReason = restorable && restorable.field === 'reasoning';
            const nextText = String(body.newText ?? '');
            target.block[target.field] = isReason && nextText.trim() === '' ? '\u200b' : nextText;
          }
          let done;
          try {
            done = await commitLog(ctx, hit.session, hit.file, hit.events);
          } catch (e) {
            // 写失败：新存的图成了孤儿，能删就删
            if (freshRef) { try { dropIfUnused(ctx, freshRef, '新图', body.lang); } catch {} }
            throw e;
          }
          let purged = null;
          if (purgeOld && String(purgeOld.attachmentId) !== String(report.newRef || '')) {
            purged = dropIfUnused(ctx, purgeOld, '旧图', body.lang);
          }
          if (restorable) {
            if (body.restore) UNDO.delete(undoKey(hit.session, hit.seq, restorable.blockIndex));
            else if (!UNDO.has(undoKey(hit.session, hit.seq, restorable.blockIndex))) UNDO.set(undoKey(hit.session, hit.seq, restorable.blockIndex), { ...restorable, session: hit.session, seq: hit.seq, anchorSeq: hit.events.at(-1) && hit.events.at(-1).seq });
          }
          return send(res, 200, { ok: true, ...report, purged, events: done.count, direct: !!done.direct, diag: DIAG.last });
        }
        return send(res, 404, { ok: false, error: smsg(null, 'noRoute', url.pathname) });
      } catch (e) {
        return send(res, 500, { ok: false, error: String(e && e.message ? e.message : e) });
      }
    },
  }), 'dsh-message-amend: routes');
}
