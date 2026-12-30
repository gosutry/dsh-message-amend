// dsh-message-amend 宿主半：可视化编辑会话里「界面可见 / 会发给模型」的内容。
// 安全约定：不写备份；干跑只报告；写入必须拿 DSH 的写租约、写完用只读句柄回验、失败原样回滚。
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync, unlinkSync, statSync, openSync, closeSync, writeSync, fsyncSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { zstdCompressSync, zstdDecompressSync, constants as zlibConstants } from 'node:zlib';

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
  recentOpenTag: '<recent-messages>',
  recentCloseTag: '</recent-messages>',
  preamble: 'This is an automatically generated checkpoint condensing an earlier span of the conversation to free up context. Treat the captured context as established background and build on it without restating it. Do not acknowledge this checkpoint: respond to the messages that follow it, or, when none follow, continue the task from the next steps in <compacted-summary>.',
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

// 0.2.0：写入串行化 / 活会话同步 / 压缩正文编辑相关提示
SERVER_I18N.zh.busy = '这条会话正被另一个窗口、进程或写句柄占用，稍后再试';
SERVER_I18N.en.busy = 'This session is busy in another window, process, or write handle; try again later';
SERVER_I18N.es.busy = 'Esta sesión está ocupada en otra ventana, proceso o identificador de escritura; inténtalo más tarde';
SERVER_I18N.fr.busy = 'Cette session est occupée dans une autre fenêtre, un autre processus ou un descripteur d’écriture ; réessayez plus tard';
SERVER_I18N.ja.busy = 'このセッションは別のウィンドウ・プロセス・書き込みハンドルが使用中です。しばらくしてから再試行してください';
SERVER_I18N.pt.busy = 'Esta sessão está ocupada em outra janela, processo ou identificador de escrita; tente novamente mais tarde';
SERVER_I18N.ru.busy = 'Сессия занята другим окном, процессом или дескриптором записи; попробуйте позже';
SERVER_I18N.de.busy = 'Diese Sitzung ist in einem anderen Fenster, Prozess oder Schreibhandle belegt; bitte später erneut versuchen';
SERVER_I18N.zh.tornLog = '会话日志末尾有未写完的压缩帧；请先在 DSH 里重新打开这条会话，再回来编辑';
SERVER_I18N.en.tornLog = 'The session log ends with an incomplete compressed frame; reopen this session in DSH before editing';
SERVER_I18N.es.tornLog = 'El registro de la sesión termina con un fotograma comprimido incompleto; vuelve a abrir la sesión en DSH antes de editar';
SERVER_I18N.fr.tornLog = 'Le journal de session se termine par une trame compressée incomplète ; rouvrez la session dans DSH avant de modifier';
SERVER_I18N.ja.tornLog = 'セッションログの末尾に未完成の圧縮フレームがあります。DSH でこのセッションを開き直してから編集してください';
SERVER_I18N.pt.tornLog = 'O log da sessão termina com um quadro compactado incompleto; reabra a sessão no DSH antes de editar';
SERVER_I18N.ru.tornLog = 'Журнал сессии заканчивается незавершённым сжатым кадром; сначала откройте сессию в DSH заново, затем редактируйте';
SERVER_I18N.de.tornLog = 'Das Sitzungsprotokoll endet mit einem unvollständigen komprimierten Frame; öffne die Sitzung zuerst in DSH erneut, bevor du bearbeitest';
SERVER_I18N.zh.changed = '内容已被其他操作改过，请重新打开编辑';
SERVER_I18N.en.changed = 'This content changed in the meantime; open the editor again';
SERVER_I18N.es.changed = 'El contenido cambió mientras tanto; vuelve a abrir la edición';
SERVER_I18N.fr.changed = 'Le contenu a changé entre-temps ; rouvrez la modification';
SERVER_I18N.ja.changed = '内容が別の操作で変更されました。もう一度編集を開いてください';
SERVER_I18N.pt.changed = 'O conteúdo mudou nesse meio-tempo; abra a edição novamente';
SERVER_I18N.ru.changed = 'Содержимое успело измениться; откройте редактирование заново';
SERVER_I18N.de.changed = 'Der Inhalt wurde inzwischen geändert; öffne die Bearbeitung erneut';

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
 * 解析 JS 字符串字面量：支持单/双引号、反引号模板、转义与简单插值。
 * @returns {{value:string,end:number}|null}
 */
function readJsLiteral(src, start, env) {
  const BS = String.fromCharCode(92);
  const BT = String.fromCharCode(96);
  let i = start;
  while (i < src.length && /\s/.test(src[i])) i++;
  const quote = src[i];
  if (quote !== '"' && quote !== "'" && quote !== BT) return null;
  let j = i + 1;
  let out = '';
  while (j < src.length) {
    const ch = src[j];
    if (ch === BS) {
      const nx = src[j + 1];
      if (nx === undefined) return null;
      if (nx === 'u') {
        if (src[j + 2] === '{') {
          const close = src.indexOf('}', j + 3);
          if (close < 0) return null;
          const hex = src.slice(j + 3, close);
          if (!/^[0-9a-fA-F]+$/.test(hex)) return null;
          const cp = parseInt(hex, 16);
          if (!Number.isFinite(cp) || cp > 1114111) return null;
          out += String.fromCodePoint(cp);
          j = close + 1;
          continue;
        }
        const hex = src.slice(j + 2, j + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) return null;
        out += String.fromCharCode(parseInt(hex, 16));
        j += 6;
        continue;
      }
      if (nx === 'x') {
        const hex = src.slice(j + 2, j + 4);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) return null;
        out += String.fromCharCode(parseInt(hex, 16));
        j += 4;
        continue;
      }
      if (nx === '\n') { j += 2; continue; }
      if (nx === '\r') { j += (src[j + 2] === '\n') ? 3 : 2; continue; }
      const esc = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0', [BS]: BS, '"': '"', "'": "'", '$': '$' };
      if (Object.prototype.hasOwnProperty.call(esc, nx)) { out += esc[nx]; j += 2; continue; }
      if (nx === BT) { out += BT; j += 2; continue; }
      out += nx; j += 2; continue;
    }
    if (quote === BT && ch === '$' && src[j + 1] === '{') {
      const close = src.indexOf('}', j + 2);
      if (close < 0) return null;
      const expr = src.slice(j + 2, close).trim();
      if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(expr) || !env || typeof env[expr] !== 'string') return null;
      out += env[expr];
      j = close + 1;
      continue;
    }
    if (ch === quote) return { value: out, end: j + 1 };
    out += ch;
    j++;
  }
  return null;
}

/** 在压缩后端源码中读取常量；兼容 export、反引号模板与 NAME 插值。 */
function readCompactionConstants(src) {
  const BS = String.fromCharCode(92);
  const names = ['SUMMARY_OPEN_TAG', 'SUMMARY_CLOSE_TAG', 'RECENT_OPEN_TAG', 'RECENT_CLOSE_TAG', 'CHECKPOINT_PREAMBLE'];
  const env = {};
  for (let pass = 0; pass < 3; pass++) {
    let progress = false;
    for (const name of names) {
      if (env[name] !== undefined) continue;
      const re = new RegExp('(?:^|' + BS + 'n)[ ' + BS + 't]*(?:export' + BS + 's+)?(?:const|let|var)' + BS + 's+' + name + BS + 's*=' + BS + 's*', 'g');
      let m;
      while ((m = re.exec(src)) !== null) {
        const lit = readJsLiteral(src, m.index + m[0].length, env);
        if (!lit) continue;
        let k = lit.end;
        while (k < src.length && (src[k] === ' ' || src[k] === '\t' || src[k] === '\r')) k++;
        const tail = k >= src.length ? '' : src[k];
        if (tail !== '' && tail !== ';' && tail !== ',' && tail !== '\n' && tail !== '}') continue;
        env[name] = lit.value;
        progress = true;
        break;
      }
    }
    if (!progress) break;
  }
  return env;
}

/**
 * 从 DSH 的压缩后端源码里读出格式常量；读不到就用内置快照。
 * 0.2.0 起兼容反引号模板与插值，并追踪 recent-messages 标签。
 * @returns {{openTag:string,closeTag:string,recentOpenTag:string,recentCloseTag:string,preamble:string,source:string|null,changed:boolean,error:string|null}}
 */
function checkpointFormat() {
  const file = compactionFileCandidates().find((p) => { try { return existsSync(p); } catch (_) { return false; } });
  if (!file) return { ...FORMAT_BASELINE, source: null, changed: false, error: 'not-found' };
  let st = null;
  try { st = statSync(file); } catch (_) { st = null; }
  if (formatCache.value && formatCache.file === file && st && formatCache.mtimeMs === st.mtimeMs) return formatCache.value;
  let src = '';
  try { src = readFileSync(file, 'utf8'); } catch (_) { return { ...FORMAT_BASELINE, source: file, changed: false, error: 'unreadable' }; }
  const env = readCompactionConstants(src);
  const openTag = env.SUMMARY_OPEN_TAG;
  const closeTag = env.SUMMARY_CLOSE_TAG;
  const preamble = env.CHECKPOINT_PREAMBLE;
  const recentOpenTag = env.RECENT_OPEN_TAG || '';
  const recentCloseTag = env.RECENT_CLOSE_TAG || '';
  const ok = typeof openTag === 'string' && openTag.length > 0
    && typeof closeTag === 'string' && closeTag.length > 0
    && typeof preamble === 'string' && preamble.length > 0;
  const value = ok
    ? {
        openTag, closeTag, recentOpenTag, recentCloseTag, preamble, source: file, error: null,
        changed: openTag !== FORMAT_BASELINE.openTag || closeTag !== FORMAT_BASELINE.closeTag
          || preamble !== FORMAT_BASELINE.preamble
          || recentOpenTag !== FORMAT_BASELINE.recentOpenTag
          || recentCloseTag !== FORMAT_BASELINE.recentCloseTag,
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

/** 拆检查点：首块以开标签结尾、末块以闭标签开头（可带 recent-messages），中间块是可编辑摘要。 */
function checkpointBody(e, fmt) {
  const content = Array.isArray(e && e.data && e.data.content) ? e.data.content : [];
  const allText = content.every((b) => b && b.type === 'text');
  const first = allText && content.length > 0 ? String(content[0].text ?? '') : '';
  const last = allText && content.length > 1 ? String(content[content.length - 1].text ?? '') : '';
  let standard = allText && content.length >= 2
    && first.trimEnd().endsWith(fmt.openTag)
    && last.trimStart().startsWith(fmt.closeTag);
  if (standard) {
    const after = last.trimStart().slice(fmt.closeTag.length).trim();
    if (after && fmt.recentOpenTag && fmt.recentCloseTag) {
      standard = after.startsWith(fmt.recentOpenTag) && after.endsWith(fmt.recentCloseTag);
    }
  }
  const raw = rawOfBlocks(content);
  return {
    content, standard, raw,
    body: standard ? textOfBlocks(content.slice(1, -1)) : textOfBlocks(content),
  };
}

/** 找检查点：seq 优先，其次按界面上看到的正文匹配；只有一个时直接用它。 */
function findCheckpoint(events, body, fmt) {
  const cps = events.filter((e) => isCheckpointEvent(e));
  if (!cps.length) return null;
  if (Number.isInteger(body.seq)) return cps.find((e) => e.seq === body.seq) || null;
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

/** 改检查点摘要正文：首块/末块原样保留（前言、recent-messages 都不动）；非标准格式则整体替换。 */
function applyCheckpointEdit(ev, next, fmt) {
  const parts = checkpointBody(ev, fmt);
  if (parts.standard) {
    ev.data.content = [parts.content[0], { type: 'text', text: next }, parts.content[parts.content.length - 1]];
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

/** 反向同步：编辑 compaction/summary 时，把对应检查点的摘要正文一起换掉（保留框架）。 */
function syncCheckpointOfSummary(events, summaryEv, next, fmt) {
  const cid = summaryEv && summaryEv.data ? summaryEv.data.compactionId : undefined;
  if (cid === undefined) return false;
  const cp = events.find((e) => isCheckpointEvent(e) && e.data && e.data.source && e.data.source.compactionId === cid);
  if (!cp) return false;
  const parts = checkpointBody(cp, fmt);
  if (parts.standard) cp.data.content = [parts.content[0], { type: 'text', text: next }, parts.content[parts.content.length - 1]];
  else cp.data.content = [{ type: 'text', text: next }];
  return true;
}

/** 处理 /read 的 checkpoint / summary。 */
function readCompactionTarget(body) {
  const hit = loadSession(body.session, body.lang);
  if (!hit) return null;
  const fmt = checkpointFormat();
  const ZW = String.fromCharCode(0x200b);
  if (body.kind === 'checkpoint') {
    const ev = findCheckpoint(hit.events, body, fmt);
    if (!ev) return null;
    if (ev.ambiguous) return { ambiguous: true, sessions: [body.session] };
    const parts = checkpointBody(ev, fmt);
    const editable = parts.standard ? parts.body : parts.raw;
    return {
      session: body.session, file: hit.file, events: hit.events, seq: ev.seq,
      standard: parts.standard,
      text: editable === ZW ? '' : editable,
      body: parts.body, raw: parts.raw,
    };
  }
  const ev = Number.isInteger(body.seq)
    ? hit.events.find((e) => e.seq === body.seq && e.type === 'compaction/summary') || null
    : hit.events.filter((e) => e.type === 'compaction/summary').pop() || null;
  if (!ev) return null;
  return { session: body.session, file: hit.file, events: hit.events, seq: ev.seq, standard: true, text: textOfBlocks(ev.data && ev.data.summary) };
}


/** 带 HTTP 状态码的编辑错误。 */
function editFail(code, message) {
  const e = new Error(message);
  e.statusCode = code;
  return e;
}

/** 读取压缩目标在给定事件列表中的可编辑文本。 */
function editableCompactionText(ev, kind, fmt) {
  if (kind === 'checkpoint') {
    const parts = checkpointBody(ev, fmt);
    return parts.standard ? parts.body : parts.raw;
  }
  return textOfBlocks(ev && ev.data && ev.data.summary);
}

/** 处理 /edit 的 checkpoint / summary；所有修改都在最新日志上按 seq 重新应用。 */
async function editCompaction(ctx, body) {
  const found = loadSession(body.session, body.lang);
  if (!found) return { code: 404, obj: { ok: false, error: smsg(body, 'notFound') } };
  if (isRunning(ctx, body.session)) return { code: 409, obj: { ok: false, error: smsg(body, 'running') } };
  const fmt = checkpointFormat();
  let seq = Number.isInteger(body.seq) ? body.seq : null;
  let probe = null;
  if (body.kind === 'checkpoint') {
    if (seq !== null) {
      probe = found.events.find((e) => e.seq === seq && isCheckpointEvent(e)) || null;
      if (!probe) return { code: 404, obj: { ok: false, error: smsg(body, 'notFound') } };
    } else {
      const picked = findCheckpoint(found.events, body, fmt);
      if (picked && picked.ambiguous) return { code: 409, obj: { ok: false, error: smsg(body, 'ambiguous') } };
      probe = picked || null;
      if (!probe) return { code: 404, obj: { ok: false, error: smsg(body, 'notFound') } };
      seq = probe.seq;
    }
  } else {
    if (seq !== null) {
      probe = found.events.find((e) => e.seq === seq && e.type === 'compaction/summary') || null;
      if (!probe) return { code: 404, obj: { ok: false, error: smsg(body, 'notFound') } };
    } else {
      probe = found.events.filter((e) => e.type === 'compaction/summary').pop() || null;
      if (!probe) return { code: 404, obj: { ok: false, error: smsg(body, 'notFound') } };
      seq = probe.seq;
    }
  }
  const beforeNow = editableCompactionText(probe, body.kind, fmt);
  const notices = noticesFor(found.events, body.lang);
  const standardNow = body.kind === 'checkpoint' ? checkpointBody(probe, fmt).standard : true;
  if (body.dry) {
    return { code: 200, obj: { ok: true, dry: true, seq, kind: body.kind, standard: standardNow, before: beforeNow.slice(0, 60), beforeFull: beforeNow.slice(0, 4000), notices } };
  }
  const next = String(body.newText ?? '');
  const ZW = String.fromCharCode(0x200b);
  let done;
  try {
    done = await commitLog(ctx, body.session, found.file, (events) => {
      const ev = events.find((e) => e.seq === seq);
      if (!ev) throw editFail(404, smsg(body, 'notFound'));
      let before = '';
      let standard = true;
      let synced = false;
      let summaryText = next;
      if (body.kind === 'checkpoint') {
        if (!isCheckpointEvent(ev)) throw editFail(409, smsg(body, 'changed'));
        const parts = checkpointBody(ev, fmt);
        before = parts.standard ? parts.body : parts.raw;
        const storeText = next === '' ? ZW : next;
        if (parts.standard) {
          ev.data.content = [parts.content[0], { type: 'text', text: storeText }, parts.content[parts.content.length - 1]];
          summaryText = storeText;
          standard = true;
        } else {
          const split = splitFramed(storeText, fmt);
          standard = split.framed;
          if (split.framed) {
            ev.data.content = [
              { type: 'text', text: split.head },
              { type: 'text', text: split.body },
              { type: 'text', text: split.tail },
            ];
            summaryText = split.body;
          } else {
            ev.data.content = [{ type: 'text', text: storeText }];
            summaryText = storeText;
          }
        }
        synced = syncCounterpart(events, ev, summaryText);
      } else {
        if (ev.type !== 'compaction/summary') throw editFail(409, smsg(body, 'changed'));
        before = textOfBlocks(ev.data && ev.data.summary);
        ev.data.summary = [{ type: 'text', text: next }];
        synced = syncCheckpointOfSummary(events, ev, next, fmt);
      }
      return { before, standard, synced, summaryText };
    }, { lang: body.lang });
  } catch (e) {
    const code = Number.isInteger(e && e.statusCode) ? e.statusCode : 500;
    return { code, obj: { ok: false, error: String((e && e.message) || e), notices } };
  }
  const value = done.value || {};
  const ukey = undoKey(body.session, seq, 0);
  if (body.restore) UNDO.delete(ukey);
  else if (!UNDO.has(ukey)) UNDO.set(ukey, {
    text: typeof value.before === 'string' ? value.before : beforeNow,
    kind: body.kind === 'checkpoint' ? 'checkpoint' : 'summary',
    field: body.kind === 'checkpoint' ? 'body' : 'text',
    blockIndex: 0,
    anchorSeq: done.lastSeq,
  });
  const bodyOut = body.kind === 'checkpoint' ? value.summaryText : next;
  return {
    code: 200,
    obj: {
      ok: true, seq, kind: body.kind, standard: value.standard !== false, synced: !!value.synced,
      events: done.count, body: bodyOut, notices, direct: !!done.direct, mode: done.mode,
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

// DSH 0.4 的会话日志是结构化多帧 zstd，不能靠魔数扫描切片：
// 这里按 Zstandard 帧头/块头走帧，末尾不完整帧单独报出，逐帧解码与 DSH 一致。
const ZSTD_MAGIC = 0xfd2fb528;
const NL = String.fromCharCode(10);
function scanZstdFrames(buf, maxFrames) {
  const limit = Number.isInteger(maxFrames) && maxFrames > 0 ? maxFrames : Number.POSITIVE_INFINITY;
  const frames = [];
  let offset = 0;
  while (offset < buf.length) {
    const start = offset;
    if (buf.length - offset < 4) return { frames, tornStart: start };
    if (buf.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error('会话日志损坏：字节 ' + offset + ' 处不是 zstd 帧头');
    offset += 4;
    if (offset === buf.length) return { frames, tornStart: start };
    const descriptor = buf.readUInt8(offset);
    offset += 1;
    if ((descriptor & 0x18) !== 0) throw new Error('会话日志损坏：zstd 帧头保留位非零');
    const contentSizeFlag = descriptor >>> 6;
    const singleSegment = (descriptor & 0x20) !== 0;
    const checksum = (descriptor & 0x04) !== 0;
    const dictionaryFlag = descriptor & 0x03;
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
    if (buf.length - offset < remainingHeaderBytes) return { frames, tornStart: start };
    offset += remainingHeaderBytes;
    for (;;) {
      if (buf.length - offset < 3) return { frames, tornStart: start };
      const blockHeader = buf.readUIntLE(offset, 3);
      offset += 3;
      const lastBlock = (blockHeader & 1) !== 0;
      const blockType = (blockHeader >>> 1) & 0x03;
      const blockSize = blockHeader >>> 3;
      if (blockType === 0x03) throw new Error('会话日志损坏：zstd 块类型保留值');
      const payloadBytes = blockType === 0x01 ? 1 : blockSize;
      if (buf.length - offset < payloadBytes) return { frames, tornStart: start };
      offset += payloadBytes;
      if (lastBlock) break;
    }
    if (checksum) {
      if (buf.length - offset < 4) return { frames, tornStart: start };
      offset += 4;
    }
    frames.push({ start, end: offset });
    if (frames.length === limit) return { frames };
  }
  return { frames };
}

function decodeLogBuffer(buf, lang) {
  const L = lang || 'zh';
  if (!buf || buf.length === 0) throw editFail(409, smsg({ lang: L }, 'tornLog'));
  let scanned;
  try { scanned = scanZstdFrames(buf); }
  catch (e) { throw editFail(500, String((e && e.message) || e)); }
  if (scanned.tornStart !== undefined) throw editFail(409, smsg({ lang: L }, 'tornLog'));
  if (!scanned.frames.length) throw editFail(409, '会话日志没有完整的 zstd 帧');
  const parts = [];
  for (let i = 0; i < scanned.frames.length; i++) {
    const fr = scanned.frames[i];
    let out;
    try { out = zstdDecompressSync(buf.subarray(fr.start, fr.end)); }
    catch (e) { throw editFail(409, '第 ' + (i + 1) + ' 个 zstd 帧解压失败：' + String((e && e.message) || e)); }
    if (i === 0 && (out.length === 0 || out.indexOf(0x0a) !== out.length - 1)) {
      throw editFail(409, '会话日志损坏：第一帧不是单独一行 session 题头');
    }
    parts.push(out);
  }
  const text = Buffer.concat(parts).toString('utf8');
  const lines = text.split(NL).filter((l) => l.length > 0);
  const events = [];
  for (let i = 0; i < lines.length; i++) {
    try { events.push(JSON.parse(lines[i])); }
    catch (e) { throw editFail(409, '第 ' + (i + 1) + ' 行 JSON 解析失败：' + String((e && e.message) || e)); }
  }
  if (!events.length || !events[0] || events[0].type !== 'session') throw editFail(409, '会话日志缺少 session 题头');
  for (let i = 1; i < events.length; i++) {
    if (!events[i] || events[i].seq !== i - 1) {
      throw editFail(409, '会话日志序号不连续：第 ' + i + ' 个事件的 seq 是 ' + (events[i] && events[i].seq) + '，期望 ' + (i - 1));
    }
  }
  return events;
}

function readEvents(file, lang) {
  return decodeLogBuffer(readFileSync(file), lang);
}

const ZSTD_FRAME_OPTIONS = (() => {
  try {
    const flag = zlibConstants && zlibConstants.ZSTD_c_checksumFlag;
    if (Number.isInteger(flag)) return { params: { [flag]: 1 } };
  } catch (_) {}
  return undefined;
})();

function zstdFrame(buf) {
  return ZSTD_FRAME_OPTIONS ? zstdCompressSync(buf, ZSTD_FRAME_OPTIONS) : zstdCompressSync(buf);
}

// 物理编码与 DSH 一致：第一帧只装题头一行，之后事件另起一帧（带校验和）。
export function encodeLog(events) {
  if (!Array.isArray(events) || events.length === 0) throw new Error('日志为空');
  if (!events[0] || events[0].type !== 'session') throw new Error('日志第一条必须是 session 题头，已放弃写入');
  for (let i = 1; i < events.length; i++) {
    if (!events[i] || events[i].seq !== i - 1) throw new Error('日志序号不连续，已放弃写入');
  }
  const headerFrame = zstdFrame(Buffer.from(JSON.stringify(events[0]) + NL, 'utf8'));
  const body = events.slice(1).map((e) => JSON.stringify(e) + NL).join('');
  if (body === '') return headerFrame;
  return Buffer.concat([headerFrame, zstdFrame(Buffer.from(body, 'utf8'))]);
}

// 原子替换：临时文件与目标同目录 → 写完 fsync → rename 覆盖。
// 不依赖宿主 write handle，所以这个同步块内任何 DSH 异步追加都插不进来。
function writeBytes(file, bytes) {
  let mode = 0o600;
  try { mode = statSync(file).mode & 0o777; } catch (_) {}
  const tmp = file + '.msg-edit-' + process.pid + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.tmp';
  let fd = null;
  try {
    fd = openSync(tmp, 'wx', mode);
    let off = 0;
    while (off < bytes.length) off += writeSync(fd, bytes, off, bytes.length - off);
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameSync(tmp, file);
  } catch (e) {
    try { if (fd !== null) closeSync(fd); } catch (_) {}
    try { unlinkSync(tmp); } catch (_) {}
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

// 写完盘之后，把同一个会话在内存里的历史也换成新内容，并清掉快照与派生缓存。
// 某个 seq 如果注册过消息投影（如 DSH 0.4 的图片卸载投影），先在原位置重算该投影，
// 避免旧投影把刚改的文本又盖回旧值；算不出来就删掉该条，让派生逻辑退回原始事件。
function reprojectChangedEvent(target, surface, state, seq) {
  if (!state || !state.projectedMessages || typeof state.projectedMessages.delete !== 'function') return;
  try {
    const projs = surface && Reflect.get(surface, 'projections');
    const ev = Array.isArray(target.log) ? target.log.find((e) => e && e.seq === seq) : null;
    if (!ev || !Array.isArray(projs)) { state.projectedMessages.delete(seq); return; }
    const matching = projs.filter((p) => p && p.type === ev.type && typeof p.project === 'function');
    if (!matching.length) { state.projectedMessages.delete(seq); return; }
    let applied = false;
    for (const proj of matching) {
      try {
        const map = proj.project(ev, {
          nodes: state.nodes || [],
          get events() { return target.log; },
          baseSeq: 0,
          messages: state.projectedMessages,
        });
        let hasThis = false;
        if (map && typeof map[Symbol.iterator] === 'function') {
          for (const [s, m] of map) {
            state.projectedMessages.set(s, deepFreezeAll(m));
            if (s === seq) hasThis = true;
          }
        }
        if (!hasThis) state.projectedMessages.delete(seq);
        applied = true;
      } catch (_) {}
    }
    if (!applied) state.projectedMessages.delete(seq);
  } catch (_) {
    try { state.projectedMessages.delete(seq); } catch (_) {}
  }
}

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
        try { Reflect.set(data, 'eventsSnapshot', undefined); } catch (_) {}
      }
      changedSeqs.push(old.seq);
      changed++;
    }
    if (!changed) continue;
    target.eventsSnapshot = void 0;
    const surface = Reflect.get(target, 'surfaceManager');
    const surfaceState = surface && Reflect.get(surface, '_state');
    for (const seq of changedSeqs) reprojectChangedEvent(target, surface, surfaceState, seq);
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
  if (state && Number.isInteger(state.contentGeneration)) {
    state.contentGeneration += 1;
    return { ok: true, generation: state.contentGeneration };
  }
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

// 写一笔事务：同一会话的插件写入先串行；有活写句柄先排空它，再在同一个同步块里
// 读最新日志 → 在最新事件上应用修改 → 原子替换 → 回读校验 → 同步运行时内存。
// 拿不到锁（别的窗口/进程持有写租约）就明确 409，不再无锁整文件覆盖。
const COMMIT_CHAINS = new Map();
function withCommitLock(id, task) {
  const prev = COMMIT_CHAINS.get(id) || Promise.resolve();
  const run = prev.catch(() => {}).then(task);
  const tail = run.then(() => undefined, () => undefined);
  COMMIT_CHAINS.set(id, tail);
  return run.finally(() => { if (COMMIT_CHAINS.get(id) === tail) COMMIT_CHAINS.delete(id); });
}

function writerInfo(sp, id) {
  const tracker = sp && Reflect.get(sp, 'tracker');
  const writers = tracker && Reflect.get(tracker, 'writers');
  if (!writers || typeof writers.has !== 'function' || typeof writers.get !== 'function') {
    return { accessible: false, tracked: false, writer: null };
  }
  if (!writers.has(id)) return { accessible: true, tracked: false, writer: null };
  return { accessible: true, tracked: true, writer: writers.get(id) || null };
}

function isAlreadyOwned(e) {
  const name = e && e.name ? String(e.name) : '';
  const msg = e && e.message ? String(e.message) : '';
  return name === 'SessionAlreadyOwnedError' || name === 'SessionAlreadyExistsError'
    || msg.includes('active write handle') || msg.includes('already owned') || msg.includes('already exists');
}

function isClosedHandle(e) {
  const name = e && e.name ? String(e.name) : '';
  const msg = e && e.message ? String(e.message) : '';
  return name === 'SessionHandleClosedError' || msg.includes('closed');
}

function tuneLiveWriter(writer, count) {
  if (!writer) return;
  try {
    const st = writer.state;
    if (st && typeof st === 'object') st.primed = undefined;
  } catch (_) {}
  try { if ('observedLength' in writer) writer.observedLength = count; } catch (_) {}
}

async function flushWriter(writer) {
  if (writer && typeof writer.drainLive === 'function') {
    await writer.drainLive();
    if (typeof writer.flush === 'function') await writer.flush();
    return;
  }
  throw new Error('活会话写句柄没有 drainLive，无法安全排空');
}

export async function commitLog(ctx, id, file, mutate, opts = {}) {
  if (typeof mutate !== 'function') throw new Error('commitLog 需要传入基于最新日志的同步修改函数');
  const lang = opts.lang || 'zh';
  return withCommitLock(id, async () => {
    const sp = storeOf(ctx);
    let lease = null;
    let writer = null;
    let mode = 'unmanaged';
    if (sp) {
      let info = writerInfo(sp, id);
      if (info.tracked) {
        if (!info.writer) throw editFail(409, smsg({ lang }, 'busy'));
        if (info.writer.closing || info.writer.closeCompletion) {
          try { await info.writer.closeCompletion; } catch (_) {}
          info = writerInfo(sp, id);
          if (info.tracked) throw editFail(409, smsg({ lang }, 'busy'));
        } else {
          writer = info.writer;
        }
      }
      if (writer) {
        mode = 'live';
        try {
          await flushWriter(writer);
        } catch (e) {
          if (isClosedHandle(e)) {
            try { await writer.closeCompletion; } catch (_) {}
            writer = null;
            try { lease = await sp.open(id, 'write'); mode = 'lease'; }
            catch (e2) {
              if (isAlreadyOwned(e2)) throw editFail(409, smsg({ lang }, 'busy'));
              throw e2;
            }
          } else {
            throw e;
          }
        }
      } else {
        try {
          lease = await sp.open(id, 'write');
          mode = 'lease';
        } catch (e) {
          if (isAlreadyOwned(e)) throw editFail(409, smsg({ lang }, 'busy'));
          throw e;
        }
      }
    }

    // ===== 从这里到 syncLiveSession 结束没有任何 await：DSH 的异步追加插不进来 =====
    let before = null;
    let replaced = false;
    try {
      before = readFileSync(file);
      const events = decodeLogBuffer(before, lang);
      const value = mutate(events);
      if (value && typeof value.then === 'function') throw new Error('commitLog 的修改函数必须是同步的');
      if (!Array.isArray(events) || events.length === 0 || !events[0] || events[0].type !== 'session') {
        throw new Error('修改后日志缺少 session 题头');
      }
      for (let i = 1; i < events.length; i++) {
        if (!events[i] || events[i].seq !== i - 1) throw new Error('修改后日志序号不连续');
      }
      const encoded = encodeLog(events);
      writeBytes(file, encoded);
      replaced = true;
      const back = decodeLogBuffer(readFileSync(file), lang);
      if (back.length !== events.length || !back[0] || back[0].type !== 'session') {
        throw new Error('回验失败：写后读回 ' + back.length + ' 条，期望 ' + events.length + ' 条');
      }
      if (writer) tuneLiveWriter(writer, back.length - 1);
      const liveChanged = syncLiveSession(ctx, id, back);
      if (DIAG.last) DIAG.last = { ...DIAG.last, via: mode, liveChanged };
      return {
        count: back.length - 1, direct: mode === 'unmanaged', mode, value,
        lastSeq: back.length ? back[back.length - 1].seq : undefined,
      };
    } catch (e) {
      if (replaced) {
        try { writeBytes(file, before); }
        catch (e2) { throw new Error('写入失败且回滚也失败：' + ((e2 && e2.message) || e2)); }
      }
      throw e;
    } finally {
      if (lease) { try { await lease.close(); } catch (_) {} }
    }
  });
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

function loadSession(sessionId, lang) {
  const found = findFile(sessionId);
  if (!found) return null;
  return { file: found.file, events: readEvents(found.file, lang) };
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

export { checkpointFormat, checkpointBody, noticesFor, readCompactionTarget, editCompaction, findCheckpoint, EXPECTED_LOG_VERSION, readEvents, decodeLogBuffer, scanZstdFrames };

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
          const events = found ? readEvents(found.file, body.lang) : [];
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
              const events = readEvents(found.file, body.lang);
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

          const targetSeq = hit.seq;
          const ZW = String.fromCharCode(0x200b);

          // 用户消息的正文存在 inbox 的 inserted 里：改那一份，并把同 id 的空 user/message 一起补上。
          // 真正的修改在 commitLog 里按 seq 对最新日志重新应用，避免覆盖读取后 DSH 追加的事件。
          if (hit.event.type === 'agent/inbox/spliced' && kind === 'user') {
            const ii = Number.isInteger(body.blockIndex) ? body.blockIndex : 0;
            const item0 = (hit.event.data.inserted || [])[ii];
            if (!item0) return send(res, 409, { ok: false, error: smsg(body, 'noInsert') });
            const before0 = textOf(item0);
            const reportInbox = { session: hit.session, seq: targetSeq, kind: 'user', via: 'inbox', blockIndex: ii, before: before0.slice(0, 60) };
            if (body.dry) return send(res, 200, { ok: true, dry: true, ...reportInbox, beforeFull: before0.slice(0, 4000) });
            const newText = String(body.newText ?? '');
            const done = await commitLog(ctx, hit.session, hit.file, (events) => {
              const ev = events.find((e) => e.seq === targetSeq && e.type === 'agent/inbox/spliced');
              if (!ev || !ev.data || !Array.isArray(ev.data.inserted)) throw editFail(409, smsg(body, 'changed'));
              const item = ev.data.inserted[ii];
              if (!item) throw editFail(409, smsg(body, 'noInsert'));
              const before = textOf(item);
              const blocks = Array.isArray(item.content) ? item.content : [];
              const bi = blocks.findIndex((b) => b && b.type === 'text');
              if (bi >= 0) blocks[bi].text = newText;
              else item.content = [{ type: 'text', text: newText }];
              let syncSeq = Number.isInteger(body.messageSeq) ? body.messageSeq : -1;
              if (syncSeq < 0) {
                const same = events.find((e) => e.type === 'user/message' && e.data && e.data.id === item.id);
                if (same) syncSeq = same.seq;
              }
              const msg = syncSeq >= 0 ? events.find((e) => e.seq === syncSeq && e.type === 'user/message') : null;
              if (msg && msg.data) {
                if (!Array.isArray(msg.data.content)) msg.data.content = [];
                const mi = msg.data.content.findIndex((b) => b && b.type === 'text');
                if (mi >= 0) msg.data.content[mi].text = newText;
                else msg.data.content.push({ type: 'text', text: newText });
              }
              return { before, syncSeq: syncSeq >= 0 ? syncSeq : undefined };
            }, { lang: body.lang });
            const before = done.value && typeof done.value.before === 'string' ? done.value.before : before0;
            const syncSeq = done.value ? done.value.syncSeq : undefined;
            if (body.restore) UNDO.delete(undoKey(hit.session, targetSeq, ii));
            else if (!UNDO.has(undoKey(hit.session, targetSeq, ii))) {
              UNDO.set(undoKey(hit.session, targetSeq, ii), {
                text: before, kind: 'user', field: 'text', via: 'inbox', messageSeq: syncSeq,
                blockIndex: ii, anchorSeq: done.lastSeq,
              });
            }
            return send(res, 200, {
              ok: true, ...reportInbox, before: before.slice(0, 60),
              events: done.count, direct: !!done.direct, mode: done.mode, diag: DIAG.last,
            });
          }


          // 图片与文字：先做只读校验/干跑；真正写入时再按 seq 在最新日志上核对并应用。
          let purgeOld = null;
          let freshRef = null;
          let nextAttachment = null;
          let imageIndex = 0;
          let oldAttId = '';
          let textWant = '';
          let textIdx = -1;
          let textBefore = '';
          if (kind === 'image') {
            if (hit.event.type !== 'user/message') return send(res, 409, { ok: false, error: smsg(body, 'changed') });
            const blocksNow = (hit.event.data.content || []).filter((b) => b && b.type === 'image');
            imageIndex = Number.isInteger(body.imageIndex) ? body.imageIndex : 0;
            if (!blocksNow[imageIndex]) return send(res, 409, { ok: false, error: smsg(body, 'noImageIndex', imageIndex) });
            const att = blocksNow[imageIndex].attachment || {};
            oldAttId = String(att.attachmentId || '');
            if (body.field !== 'replace') return send(res, 400, { ok: false, error: smsg(body, 'onlyReplace') });
            const inp = body.image || {};
            const buf = Buffer.from(String(inp.base64 || ''), 'base64');
            if (!buf.length) return send(res, 400, { ok: false, error: smsg(body, 'noBytes') });
            const atts = Reflect.get(ctx, 'attachments');
            if (!atts || typeof atts.saveImage !== 'function') return send(res, 500, { ok: false, error: smsg(body, 'noAttachments') });
            // 干跑不该落盘：先报告，再决定要不要存新图
            if (body.dry) return send(res, 200, {
              ok: true, dry: true, session: hit.session, seq: targetSeq, kind, imageIndex,
              before: String(att.name || att.attachmentId).slice(0, 60), willPurgeOld: oldAttId,
            });
            let ref;
            try { ref = await atts.saveImage({ data: buf, mediaType: String(inp.mediaType || 'image/png'), name: String(inp.name || att.name || 'image') }); }
            catch (e) { return send(res, 400, { ok: false, error: smsg(body, 'saveFailed', (e && e.message ? e.message : e)) }); }
            freshRef = ref;
            purgeOld = att;
            nextAttachment = { attachmentId: ref.attachmentId, mediaType: ref.mediaType, bytes: ref.bytes, width: ref.width, height: ref.height, ...(ref.name === undefined ? {} : { name: ref.name }) };
          } else {
            const spec = KINDS[kind];
            textWant = kind === 'assistant' && body.field === 'reasoning' ? 'reasoning' : 'text';
            const blocksNow = spec.blocks(hit.event);
            textIdx = Number.isInteger(body.blockIndex) ? body.blockIndex : blocksNow.findIndex((b) => b.type === textWant);
            if (textIdx < 0 || !blocksNow[textIdx] || blocksNow[textIdx].type !== textWant) {
              return send(res, 409, { ok: false, error: smsg(body, 'noWant', textWant) });
            }
            textBefore = String(blocksNow[textIdx].text ?? '');
            if (body.dry) return send(res, 200, {
              ok: true, dry: true, session: hit.session, seq: targetSeq, kind,
              blockIndex: textIdx, field: textWant, before: textBefore.slice(0, 60), beforeFull: textBefore.slice(0, 4000),
            });
          }


          const newText = String(body.newText ?? '');
          let done;
          try {
            done = await commitLog(ctx, hit.session, hit.file, (events) => {
              const ev = events.find((e) => e.seq === targetSeq);
              if (!ev) throw editFail(404, smsg(body, 'notFound'));
              if (kind === 'image') {
                if (ev.type !== 'user/message' || !ev.data) throw editFail(409, smsg(body, 'changed'));
                const imgs = (Array.isArray(ev.data.content) ? ev.data.content : []).filter((b) => b && b.type === 'image');
                const block = imgs[imageIndex];
                if (!block) throw editFail(409, smsg(body, 'noImageIndex', imageIndex));
                const curAtt = block.attachment || {};
                if (oldAttId && String(curAtt.attachmentId || '') !== oldAttId) throw editFail(409, smsg(body, 'changed'));
                const before = String(curAtt.name || curAtt.attachmentId || '');
                block.attachment = { ...nextAttachment };
                const copies = mirrorInboxImage(events, ev.data, oldAttId || curAtt.attachmentId, nextAttachment, imageIndex);
                return { before, inboxCopies: copies };
              }
              const spec = KINDS[kind];
              const blocks = spec.blocks(ev);
              if (!Array.isArray(blocks)) throw editFail(409, smsg(body, 'noBlock'));
              const idx = Number.isInteger(body.blockIndex) ? body.blockIndex : blocks.findIndex((b) => b && b.type === textWant);
              if (idx < 0 || !blocks[idx] || blocks[idx].type !== textWant) throw editFail(409, smsg(body, 'noWant', textWant));
              const before = String(blocks[idx].text ?? '');
              const isReason = kind === 'assistant' && textWant === 'reasoning';
              blocks[idx].text = isReason && newText.trim() === '' ? ZW : newText;
              return { before, blockIndex: idx };
            }, { lang: body.lang });
          } catch (e) {
            // 写失败：新存的图成了孤儿，能删就删
            if (freshRef) { try { dropIfUnused(ctx, freshRef, '新图', body.lang); } catch (_) {} }
            throw e;
          }

          let purged = null;
          if (purgeOld && String(purgeOld.attachmentId) !== String((freshRef && freshRef.attachmentId) || '')) {
            purged = dropIfUnused(ctx, purgeOld, '旧图', body.lang);
          }
          const value = done.value || {};
          if (kind === 'image') {
            const report = {
              session: hit.session, seq: targetSeq, kind, imageIndex,
              before: String(value.before || '').slice(0, 60),
              newRef: String(freshRef.attachmentId),
              inboxCopies: value.inboxCopies || 0,
            };
            return send(res, 200, {
              ok: true, ...report, purged, events: done.count,
              direct: !!done.direct, mode: done.mode, diag: DIAG.last,
            });
          }
          const idx = Number.isInteger(value.blockIndex) ? value.blockIndex : textIdx;
          const before = typeof value.before === 'string' ? value.before : textBefore;
          const restorable = { text: before, kind, field: textWant, blockIndex: idx };
          if (body.restore) UNDO.delete(undoKey(hit.session, targetSeq, idx));
          else if (!UNDO.has(undoKey(hit.session, targetSeq, idx))) {
            UNDO.set(undoKey(hit.session, targetSeq, idx), { ...restorable, session: hit.session, seq: targetSeq, anchorSeq: done.lastSeq });
          }
          return send(res, 200, {
            ok: true, session: hit.session, seq: targetSeq, kind, blockIndex: idx, field: textWant,
            before: before.slice(0, 60), purged, events: done.count,
            direct: !!done.direct, mode: done.mode, diag: DIAG.last,
          });
        }

        return send(res, 404, { ok: false, error: smsg(null, 'noRoute', url.pathname) });
      } catch (e) {
        const code = e && Number.isInteger(e.statusCode) ? e.statusCode : 500;
        return send(res, code, { ok: false, error: String(e && e.message ? e.message : e) });
      }
    },
  }), 'dsh-message-amend: routes');
}
