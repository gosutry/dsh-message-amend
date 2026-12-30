// dsh-message-amend 客户端半：用户正文、助手正文、助手思考、用户图片的就地改写。
// 点「编辑」后正文原地变成输入框（就地），不浮层、不弹窗；写入要重启 DSH 生效。
window.__ModuleLoader__.load({
  id: 'dsh-message-amend',
  factory: function msgEditFactory() {
    const API = '/dsh-message-amend';
    // 与同类插件隔离：按钮、编辑框、动作行全部用自己的命名空间。
    // 别人占着同名位置时本插件只「额外追加」自己的节点，不接管、不改写别人的节点。
    const MARK = 'data-msg-amend-btn';
    const BTN_SEL = '[' + MARK + ']';
    const BUSY = '[data-msg-amend-active]';
    const BAR = 'data-msg-amend-bar';
    const KIND = 'data-msg-amend-kind';
    const IMG = 'data-msg-amend-img';
    const IMG_REPLACED = 'data-msg-amend-image';
    const BOX = 'data-msg-amend-box';

    // DSH 的 8 种语言：de / en / es / fr / ja / pt / ru / zh；zh 在 DOM 上写作 zh-CN
    const I18N = {
      zh: {
        colon: '：',
        editUser: '修改输入', editAssistant: '编辑回复', editReasoning: '编辑思考', editGeneric: '编辑',
        labelUser: '你说的话', labelAssistant: '回复正文', labelReasoning: '思考',
        titleUser: '编辑你说的话', titleAssistant: '编辑回复正文',
        thinkingTitle: '编辑这段思考',
        image: (n) => '替换图' + n,
        imageTitle: '替换成另一张图（会先把新图存进附件库）',
        hint: 'Ctrl+Enter 保存 · Esc 关闭',
        restore: '还原', restoreTitleDraft: '还原成发消息之前的内容（丢弃所有保存的草稿）', restoreTitleLocal: '恢复成编辑之前的内容',
        close: '关闭', closeTitle: '不保存，退出编辑',
        save: '保存', saveTitle: '写入会话日志并同步当前会话',
        already: '已经是编辑前的内容', restored: '已还原成编辑前的内容',
        cantOpen: '打不开这条内容：', failed: '失败：', restoreFailed: '还原失败：',
        cantReadImage: '读不到这张图',
        imageReplaced: (ref, why) => '已换图（新对象 ' + ref + '…' + why + '），页面已更新',
        whyDeleted: '，旧图已删除',
        whyKept: (reason) => '，旧图保留（' + reason + '）',
        editCheckpoint: '编辑压缩',
        checkpointTitle: '改这段压缩检查点（模型读的那份，界面那份同步改）',
        savedCheckpoint: '压缩检查点已保存',
        unknown: '未知',
      },
      en: {
        colon: ': ',
        editUser: 'Edit input', editAssistant: 'Edit reply', editReasoning: 'Edit thinking', editGeneric: 'Edit',
        labelUser: 'your message', labelAssistant: 'reply text', labelReasoning: 'thinking',
        titleUser: 'Edit your message', titleAssistant: 'Edit reply text',
        thinkingTitle: 'Edit this thinking block',
        image: (n) => 'Replace image ' + n,
        imageTitle: 'Swap in another image (the new image is saved to the attachment store first)',
        hint: 'Ctrl+Enter to save · Esc to close',
        restore: 'Restore', restoreTitleDraft: 'Restore the content before sending (discard all saved drafts)', restoreTitleLocal: 'Restore the content before editing',
        close: 'Close', closeTitle: 'Discard changes and leave editing',
        save: 'Save', saveTitle: 'Write to the session log and sync the live session',
        already: 'Already the content before editing', restored: 'Restored the content before editing',
        cantOpen: 'Cannot open this content: ', failed: 'Failed: ', restoreFailed: 'Restore failed: ',
        cantReadImage: 'Cannot read this image',
        imageReplaced: (ref, why) => 'Image replaced (new object ' + ref + '…' + why + '). Page updated',
        whyDeleted: ', old image deleted',
        whyKept: (reason) => ', old image kept (' + reason + ')',
        editCheckpoint: 'Edit checkpoint',
        checkpointTitle: 'Edit this compaction checkpoint (model-facing copy; the UI copy is synced)',
        savedCheckpoint: 'Checkpoint saved',
        unknown: 'unknown',
      },
      es: {
        colon: ': ',
        editUser: 'Editar entrada', editAssistant: 'Editar respuesta', editReasoning: 'Editar razonamiento', editGeneric: 'Editar',
        labelUser: 'tu mensaje', labelAssistant: 'texto de la respuesta', labelReasoning: 'razonamiento',
        titleUser: 'Editar tu mensaje', titleAssistant: 'Editar el texto de la respuesta',
        thinkingTitle: 'Editar este bloque de razonamiento',
        image: (n) => 'Reemplazar imagen ' + n,
        imageTitle: 'Cambiar por otra imagen (la nueva imagen se guarda primero en el almacén de adjuntos)',
        hint: 'Ctrl+Enter para guardar · Esc para cerrar',
        restore: 'Restaurar', restoreTitleDraft: 'Restaurar el contenido anterior al envío (descartar todos los borradores guardados)', restoreTitleLocal: 'Restaurar el contenido anterior a la edición',
        close: 'Cerrar', closeTitle: 'Descartar cambios y salir de la edición',
        save: 'Guardar', saveTitle: 'Escribir en el registro de la sesión y sincronizar la sesión activa',
        already: 'Ya es el contenido anterior a la edición', restored: 'Contenido anterior a la edición restaurado',
        cantOpen: 'No se puede abrir este contenido: ', failed: 'Error: ', restoreFailed: 'Error al restaurar: ',
        cantReadImage: 'No se puede leer esta imagen',
        imageReplaced: (ref, why) => 'Imagen reemplazada (nuevo objeto ' + ref + '…' + why + '). Página actualizada',
        whyDeleted: ', imagen anterior eliminada',
        whyKept: (reason) => ', imagen anterior conservada (' + reason + ')',
        unknown: 'desconocido',
      },
      fr: {
        colon: ' : ',
        editUser: 'Modifier la saisie', editAssistant: 'Modifier la réponse', editReasoning: 'Modifier le raisonnement', editGeneric: 'Modifier',
        labelUser: 'votre message', labelAssistant: 'texte de la réponse', labelReasoning: 'raisonnement',
        titleUser: 'Modifier votre message', titleAssistant: 'Modifier le texte de la réponse',
        thinkingTitle: 'Modifier ce bloc de raisonnement',
        image: (n) => 'Remplacer l’image ' + n,
        imageTitle: 'Échanger avec une autre image (la nouvelle image est d’abord enregistrée dans les pièces jointes)',
        hint: 'Ctrl+Entrée pour enregistrer · Échap pour fermer',
        restore: 'Restaurer', restoreTitleDraft: 'Restaurer le contenu d’avant l’envoi (supprimer tous les brouillons enregistrés)', restoreTitleLocal: 'Restaurer le contenu d’avant la modification',
        close: 'Fermer', closeTitle: 'Abandonner les modifications et quitter la modification',
        save: 'Enregistrer', saveTitle: 'Écrire dans le journal de session et synchroniser la session active',
        already: 'C’est déjà le contenu d’avant la modification', restored: 'Contenu d’avant la modification restauré',
        cantOpen: 'Impossible d’ouvrir ce contenu : ', failed: 'Échec : ', restoreFailed: 'Échec de la restauration : ',
        cantReadImage: 'Impossible de lire cette image',
        imageReplaced: (ref, why) => 'Image remplacée (nouvel objet ' + ref + '…' + why + '). Page mise à jour',
        whyDeleted: ', ancienne image supprimée',
        whyKept: (reason) => ', ancienne image conservée (' + reason + ')',
        unknown: 'inconnu',
      },
      ja: {
        colon: '：',
        editUser: '入力を編集', editAssistant: '返信を編集', editReasoning: '思考を編集', editGeneric: '編集',
        labelUser: 'あなたの発言', labelAssistant: '返信本文', labelReasoning: '思考',
        titleUser: 'あなたの発言を編集', titleAssistant: '返信本文を編集',
        thinkingTitle: 'この思考ブロックを編集',
        image: (n) => '画像を差し替え' + n,
        imageTitle: '別の画像に差し替えます（新しい画像は先に添付ストアへ保存されます）',
        hint: 'Ctrl+Enter で保存 · Esc で閉じる',
        restore: '元に戻す', restoreTitleDraft: '送信前の内容に戻す（保存した下書きはすべて破棄）', restoreTitleLocal: '編集前の内容に戻す',
        close: '閉じる', closeTitle: '保存せずに編集を終了',
        save: '保存', saveTitle: 'セッションログに書き込み、現在のセッションにも反映',
        already: 'すでに編集前の内容です', restored: '編集前の内容に戻しました',
        cantOpen: 'この内容を開けません：', failed: '失敗：', restoreFailed: '復元に失敗：',
        cantReadImage: 'この画像を読み取れません',
        imageReplaced: (ref, why) => '画像を差し替えました（新オブジェクト ' + ref + '…' + why + '）。ページを更新しました',
        whyDeleted: '、古い画像を削除しました',
        whyKept: (reason) => '、古い画像を保持（' + reason + '）',
        unknown: '不明',
      },
      pt: {
        colon: ': ',
        editUser: 'Editar entrada', editAssistant: 'Editar resposta', editReasoning: 'Editar raciocínio', editGeneric: 'Editar',
        labelUser: 'sua mensagem', labelAssistant: 'texto da resposta', labelReasoning: 'raciocínio',
        titleUser: 'Editar sua mensagem', titleAssistant: 'Editar o texto da resposta',
        thinkingTitle: 'Editar este bloco de raciocínio',
        image: (n) => 'Substituir imagem ' + n,
        imageTitle: 'Trocar por outra imagem (a nova imagem é salva primeiro no armazenamento de anexos)',
        hint: 'Ctrl+Enter para salvar · Esc para fechar',
        restore: 'Restaurar', restoreTitleDraft: 'Restaurar o conteúdo antes do envio (descartar todos os rascunhos salvos)', restoreTitleLocal: 'Restaurar o conteúdo antes da edição',
        close: 'Fechar', closeTitle: 'Descartar alterações e sair da edição',
        save: 'Salvar', saveTitle: 'Gravar no registro da sessão e sincronizar a sessão ativa',
        already: 'Já é o conteúdo antes da edição', restored: 'Conteúdo antes da edição restaurado',
        cantOpen: 'Não foi possível abrir este conteúdo: ', failed: 'Falha: ', restoreFailed: 'Falha ao restaurar: ',
        cantReadImage: 'Não foi possível ler esta imagem',
        imageReplaced: (ref, why) => 'Imagem substituída (novo objeto ' + ref + '…' + why + '). Página atualizada',
        whyDeleted: ', imagem antiga excluída',
        whyKept: (reason) => ', imagem antiga mantida (' + reason + ')',
        unknown: 'desconhecido',
      },
      ru: {
        colon: ': ',
        editUser: 'Изменить ввод', editAssistant: 'Изменить ответ', editReasoning: 'Изменить рассуждение', editGeneric: 'Изменить',
        labelUser: 'ваше сообщение', labelAssistant: 'текст ответа', labelReasoning: 'рассуждение',
        titleUser: 'Изменить ваше сообщение', titleAssistant: 'Изменить текст ответа',
        thinkingTitle: 'Изменить этот блок рассуждения',
        image: (n) => 'Заменить изображение ' + n,
        imageTitle: 'Заменить на другое изображение (новое изображение сначала сохраняется в хранилище вложений)',
        hint: 'Ctrl+Enter — сохранить · Esc — закрыть',
        restore: 'Восстановить', restoreTitleDraft: 'Вернуть содержимое до отправки (удалить все сохранённые черновики)', restoreTitleLocal: 'Вернуть содержимое до редактирования',
        close: 'Закрыть', closeTitle: 'Не сохранять и выйти из редактирования',
        save: 'Сохранить', saveTitle: 'Записать в журнал сессии и синхронизировать текущую сессию',
        already: 'Это уже содержимое до редактирования', restored: 'Содержимое до редактирования восстановлено',
        cantOpen: 'Не удалось открыть это содержимое: ', failed: 'Ошибка: ', restoreFailed: 'Ошибка восстановления: ',
        cantReadImage: 'Не удалось прочитать это изображение',
        imageReplaced: (ref, why) => 'Изображение заменено (новый объект ' + ref + '…' + why + '). Страница обновлена',
        whyDeleted: ', старое изображение удалено',
        whyKept: (reason) => ', старое изображение сохранено (' + reason + ')',
        unknown: 'неизвестно',
      },
      de: {
        colon: ': ',
        editUser: 'Eingabe bearbeiten', editAssistant: 'Antwort bearbeiten', editReasoning: 'Denken bearbeiten', editGeneric: 'Bearbeiten',
        labelUser: 'deine Nachricht', labelAssistant: 'Antworttext', labelReasoning: 'Denken',
        titleUser: 'Deine Nachricht bearbeiten', titleAssistant: 'Antworttext bearbeiten',
        thinkingTitle: 'Diesen Denkblock bearbeiten',
        image: (n) => 'Bild ersetzen ' + n,
        imageTitle: 'Durch ein anderes Bild ersetzen (das neue Bild wird zuerst im Anhangspeicher gespeichert)',
        hint: 'Strg+Enter zum Speichern · Esc zum Schließen',
        restore: 'Wiederherstellen', restoreTitleDraft: 'Inhalt vor dem Senden wiederherstellen (alle gespeicherten Entwürfe verwerfen)', restoreTitleLocal: 'Inhalt vor dem Bearbeiten wiederherstellen',
        close: 'Schließen', closeTitle: 'Nicht speichern und Bearbeitung verlassen',
        save: 'Speichern', saveTitle: 'In das Sitzungsprotokoll schreiben und die laufende Sitzung synchronisieren',
        already: 'Ist bereits der Inhalt vor dem Bearbeiten', restored: 'Inhalt vor dem Bearbeiten wiederhergestellt',
        cantOpen: 'Dieser Inhalt kann nicht geöffnet werden: ', failed: 'Fehler: ', restoreFailed: 'Wiederherstellung fehlgeschlagen: ',
        cantReadImage: 'Dieses Bild kann nicht gelesen werden',
        imageReplaced: (ref, why) => 'Bild ersetzt (neues Objekt ' + ref + '…' + why + '). Seite aktualisiert',
        whyDeleted: ', altes Bild gelöscht',
        whyKept: (reason) => ', altes Bild behalten (' + reason + ')',
        unknown: 'unbekannt',
      },
    };

    // 其余语言的补充键（缺键时 T() 会回退到 en）
    I18N.es.editCheckpoint = 'Editar compresión';
    I18N.es.checkpointTitle = 'Editar este punto de control de compresión (copia del modelo; la de la interfaz se sincroniza)';
    I18N.es.savedCheckpoint = 'Punto de control guardado';
    I18N.fr.editCheckpoint = 'Modifier la compaction';
    I18N.fr.checkpointTitle = 'Modifier ce point de contrôle de compactage (copie du modèle ; celle de l’interface est synchronisée)';
    I18N.fr.savedCheckpoint = 'Point de contrôle enregistré';
    I18N.ja.editCheckpoint = '圧縮を編集';
    I18N.ja.checkpointTitle = 'この圧縮チェックポイントを編集（モデルが読む側。画面側も同時に更新）';
    I18N.ja.savedCheckpoint = '圧縮チェックポイントを保存しました';
    I18N.pt.editCheckpoint = 'Editar compactação';
    I18N.pt.checkpointTitle = 'Editar este ponto de verificação da compactação (cópia do modelo; a da interface é sincronizada)';
    I18N.pt.savedCheckpoint = 'Ponto de verificação salvo';
    I18N.ru.editCheckpoint = 'Изменить сжатие';
    I18N.ru.checkpointTitle = 'Изменить эту контрольную точку сжатия (копия для модели; копия интерфейса синхронизируется)';
    I18N.ru.savedCheckpoint = 'Контрольная точка сохранена';
    I18N.de.editCheckpoint = 'Komprimierung bearbeiten';
    I18N.de.checkpointTitle = 'Diesen Komprimierungs-Checkpoint bearbeiten (Modellkopie; die Anzeigekopie wird mitgeführt)';
    I18N.de.savedCheckpoint = 'Checkpoint gespeichert';

    function currentLang() {
      let raw = '';
      try { raw = (document.documentElement && document.documentElement.lang) || ''; } catch (_) {}
      if (!raw) { try { raw = navigator.language || ''; } catch (_) {} }
      const s = String(raw).toLowerCase();
      if (s.indexOf('zh') === 0) return 'zh';
      const short = s.split('-')[0];
      return I18N[short] ? short : 'en';
    }
    function T(key, a, b) {
      const d = I18N[currentLang()] || I18N.en;
      let v = d[key];
      if (v === undefined) v = I18N.en[key];
      if (v === undefined) return key;
      return typeof v === 'function' ? v(a, b) : v;
    }

    function kindLabel(kind) {
      return kind === 'user' ? T('editUser') : kind === 'assistant' ? T('editAssistant') : kind === 'reasoning' ? T('editReasoning') : T('editGeneric');
    }
    function kindWhat(kind) {
      return kind === 'user' ? T('labelUser') : kind === 'assistant' ? T('labelAssistant') : T('labelReasoning');
    }
    // ── 0.1.7 性能修复：只在内容真的变了才写 DOM ──────────────────────────────
    // 现场（长会话 100+ 条消息）：inject() 每帧给每个已存在的按钮重写一次
    // textContent/title。写 textContent 等于「删掉旧文本节点 + 插入新文本节点」，
    // 100+ 个按钮 × 每帧 ≈ 每秒两千多次 DOM 变更；而 MutationObserver 又盯着
    // document.body 全子树，于是每帧都排下一次 inject，成为自激循环 —— 主线程被
    // 样式重算与布局钉死，界面掉到个位数帧（实测 2 秒内 9126 次变更 / 8 FPS，
    // 修完 89 次 / 130+ FPS）。这三只助手把「写」变成幂等操作。
    function setTextIfChanged(el, text) {
      if (!el) return;
      const next = String(text == null ? '' : text);
      if (el.textContent !== next) el.textContent = next;
    }
    function setTitleIfChanged(el, title) {
      if (!el) return;
      const next = String(title == null ? '' : title);
      if (el.title !== next) el.title = next;
    }
    function setStyleIfChanged(el, prop, value) {
      if (!el || !el.style) return;
      try { if (el.style[prop] !== value) el.style[prop] = value; } catch (_) {}
    }
    function setEditButton(btn, kind) {
      setTextIfChanged(btn, kindLabel(kind));
      // 三个键的悬停恢复原版：编辑你说的话 / 编辑回复正文 / 编辑这段思考
      setTitleIfChanged(btn, kind === 'user' ? T('titleUser') : kind === 'assistant' ? T('titleAssistant') : T('thinkingTitle'));
      return btn;
    }

    function textOf(el) {
      if (!el) return '';
      let text = '';
      try {
        if (el.cloneNode) {
          const copy = el.cloneNode(true);
          for (const b of copy.querySelectorAll(BTN_SEL)) b.remove();
          text = copy.textContent || '';
        } else { text = el.textContent || ''; }
      } catch (_) { text = el.textContent || ''; }
      return text.replace(/\s+/g, ' ').trim();
    }

    // 双重保险：DRAFT 草稿只存在内存，不落盘。
    const DRAFTS = new Map();
    const ZWSP = '\u200b';

    function showText(v) {
      if (typeof v !== 'string') return v;
      return v.replace(/\u200b/g, '');
    }
    function firstLine(s) {
      const str = String(s == null ? '' : s);
      const i = str.indexOf('\n');
      return i < 0 ? str : str.slice(0, i);
    }
    function previewOf(s) {
      return firstLine(showText(s)).replaceAll('**', '').trim();
    }
    function normText(s) {
      return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    }
    function isReasoningField(kind, field) {
      return kind === 'assistant' && field === 'reasoning';
    }
    function draftId(host, kind, field) {
      const session = sessionOf(host) || '';
      const turn = Number.isInteger(turnOf(host)) ? turnOf(host) : '';
      if (kind === 'user') {
        const a = anchorOf(host, 'user');
        return [session, 'user', a && a.msgId ? a.msgId : turn].join('|');
      }
      const a = anchorOf(host, 'assistant');
      const step = a ? a.step : '';
      let ri = '';
      if (isReasoningField(kind, field)) {
        const i = reasoningIndexOf(host);
        ri = Number.isInteger(i) ? i : '';
      }
      return [session, 'assistant', turn, step, ri].join('|');
    }
    function pickBody(host) {
      if (!host || !host.querySelector) return null;
      return host.querySelector('[data-markdown-variant], [data-chat-flow-kind="assistant-text"], [class*="markdown"]');
    }

    async function post(path, payload) {
      const r = await fetch(API + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(Object.assign({ lang: currentLang() }, payload)),
      });
      return r.json().catch(() => ({ ok: false, error: 'HTTP ' + r.status }));
    }

    function mkButton(label, title) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title || label;
      b.setAttribute(MARK, '');
      b.style.cssText = [
        'flex:0 0 auto', 'display:inline-flex', 'align-items:center', 'justify-content:center',
        'box-sizing:border-box', 'min-height:28px', 'white-space:nowrap',
        'font:inherit', 'font-size:12px', 'line-height:1',
        'padding:6px 10px', 'margin:0 6px', 'border-radius:9px', 'cursor:pointer',
        'color:#92400e', 'background:#fffbeb', 'border:1px solid #fde68a',
      ].join(';');
      return b;
    }

    // 页面节点上带 data-chat-turn：第几轮。轮次只在一条会话里唯一，配上会话号就够定位了
    function turnOf(el) {
      let n = el;
      for (let i = 0; i < 40 && n && n.closest; i++) {
        const host = n.closest('[data-chat-turn]');
        if (host) {
          const v = Number(host.getAttribute('data-chat-turn'));
          if (Number.isInteger(v)) return v;
        }
        n = n.parentElement;
      }
      return undefined;
    }

    const USER_SEL = '[data-message-bubble]';
    const STEP_SEL = '[data-chat-node-key*="assistant-step"]';

    // 轮内序号：界面的顺序与日志里的顺序一致，比渲染后的文字可靠。
    // 助手节点可能嵌套重复，只数最外层；内层按钮向上找到所属步骤。
    function turnIndexOf(el, selector, outermost) {
      const turn = turnOf(el);
      if (!Number.isInteger(turn)) return undefined;
      const root = el.closest('[data-conversation-content]') || document.body;
      let nodes = [...root.querySelectorAll(selector)].filter((n) => {
        const host = n.closest('[data-chat-turn]');
        return host && Number(host.getAttribute('data-chat-turn')) === turn;
      });
      if (outermost) nodes = nodes.filter((n) => !(n.parentElement && n.parentElement.closest(selector)));
      let node = el;
      while (node && nodes.indexOf(node) < 0) node = node.parentElement;
      return node ? nodes.indexOf(node) : undefined;
    }

    // 节点自带的锚点：用户 input-message{uuid}，助手 assistant-step{turn}:{step}
    function anchorOf(el, kind) {
      let n = el;
      for (let i = 0; i < 20 && n && n.getAttribute; i++) {
        const k = n.getAttribute('data-chat-node-key');
        if (k) {
          if (kind === 'assistant') {
            const m = k.match(/assistant-step(\d+):(\d+)/);
            if (m) return { turn: Number(m[1]), step: Number(m[2]) };
          } else if (kind === 'user') {
            const m = k.match(/input-message([0-9a-fA-F-]{8,})/);
            if (m) return { msgId: m[1] };
          }
        }
        n = n.parentElement;
      }
      return null;
    }

    // 等折叠展开后正文出现：MutationObserver + 帧回调，不用定时器
    function waitForContent(scopeEl) {
      // 纯事件：只认 DOM 变化，不按帧数兜底
      const ready = () => !!(scopeEl.querySelector && scopeEl.querySelector('[data-markdown-variant]'));
      if (ready()) return Promise.resolve(true);
      return new Promise((resolve) => {
        let mo = null, done = false;
        const finish = () => {
          if (done) return;
          done = true;
          try { if (mo) mo.disconnect(); } catch (_) {}
          resolve(true);
        };
        try {
          mo = new MutationObserver(() => { if (ready()) finish(); });
          mo.observe(scopeEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
        } catch (_) { finish(); }
      });
    }

    // 同一步里的第几个思考块：DOM 顺序与日志里 reasoning 块的顺序一致
    function reasoningIndexOf(el) {
      const keyOf = (n) => {
        for (let i = 0; i < 20 && n; i++) {
          const k = n.getAttribute && n.getAttribute('data-chat-node-key');
          if (k) return k;
          n = n.parentElement;
        }
        return null;
      };
      const group = el.closest && el.closest('[data-chat-group-part="reasoning"]');
      if (!group) return undefined;
      const mine = keyOf(group);
      if (!mine) return undefined;
      const all = [...document.querySelectorAll('[data-chat-group-part="reasoning"]')].filter((n) => keyOf(n) === mine);
      return all.indexOf(group);
    }

    // 页面上的会话号（全局唯一），用来把搜索钉死在这一条会话里
    function sessionOf(el) {
      let n = el;
      while (n && n.closest) {
        const host = n.closest('[data-conversation-session]');
        if (host) { const v = host.getAttribute('data-conversation-session'); if (v && v !== 'undefined') return v; }
        n = n.parentElement;
      }
      // 兜底：页面上任意一处带着会话号就用它（会话号全局唯一）
      const any = document.querySelector('[data-conversation-session]');
      const v = any && any.getAttribute('data-conversation-session');
      return v && v !== 'undefined' ? v : undefined;
    }

    // toast 用 CSS 动画 + animationend 收尾，不用定时器
    function ensureToastStyle() {
      if (document.querySelector('style[data-msg-edit-toast-style]')) return;
      const st = document.createElement('style');
      st.setAttribute('data-msg-edit-toast-style', '');
      st.textContent = '@keyframes msg-edit-toast-out{from{opacity:1}to{opacity:0}}'
        + '[data-msg-edit-toast]{animation:msg-edit-toast-out 2.6s linear forwards}'
        + '[data-msg-edit-toast][data-bad]{animation-duration:6s}';
      (document.head || document.documentElement).appendChild(st);
    }
    // 深色适配：DSH 深色模式在根节点挂 data-ds-dark-theme。
    // 按钮与编辑框的内联色原是浅色主题的一套暖色，这里在深色下覆盖成主题色，
    // 保证「框内全白、字看不见」不再出现；浅色模式一个字都不改。
    function ensureThemeStyle() {
      if (document.querySelector('style[data-msg-amend-theme]')) return;
      const st = document.createElement('style');
      st.setAttribute('data-msg-amend-theme', '');
      st.textContent = [
        '[data-ds-dark-theme] [data-msg-amend-btn]{',
        'color:var(--dsw-alias-label-primary,#e8e8e8)!important;',
        'background:var(--dsw-alias-bg-elevated,#2a2a2a)!important;',
        'border-color:var(--dsw-alias-border-l2,#4a4a4a)!important;',
        '}',
        '[data-ds-dark-theme] [data-msg-amend-btn]:hover{',
        'background:var(--dsw-alias-interactive-bg-hover,#343434)!important;',
        '}',
        '[data-ds-dark-theme] [data-msg-amend-box]{',
        'background:var(--dsw-alias-bg-elevated,#242424)!important;',
        'border-color:var(--dsw-alias-border-l2,#4a4a4a)!important;',
        'color:var(--dsw-alias-label-primary,#e8e8e8)!important;',
        '}',
        '[data-ds-dark-theme] [data-msg-amend-box] textarea{',
        'color:inherit!important;background:transparent!important;',
        '}',
      ].join('');
      (document.head || document.documentElement).appendChild(st);
    }
    function toast(msg, bad) {
      ensureToastStyle();
      let el = document.querySelector('[data-msg-edit-toast]');
      if (!el) {
        el = document.createElement('div');
        el.setAttribute('data-msg-edit-toast', '');
        el.addEventListener('animationend', () => { try { el.remove(); } catch (_) {} });
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.style.cssText = [
        'position:fixed', 'left:50%', 'bottom:18px', 'transform:translateX(-50%)',
        'z-index:2147483001', 'max-width:92vw', 'padding:10px 14px', 'border-radius:10px',
        'font-size:13px', 'line-height:1.4', 'box-shadow:0 6px 20px rgba(0,0,0,.22)',
        'background:' + (bad ? '#7f1d1d' : '#1f2937'), 'color:#fff',
      ].join(';');
      // 淡出完全交给 CSS 动画，移除只由 animationend 事件触发；JS 不记时长、不排回调
      if (bad) el.setAttribute('data-bad', ''); else el.removeAttribute('data-bad');
      try {
        el.getAnimations().forEach((a) => { try { a.cancel(); } catch (_) {} });
      } catch (_) {}
      void el.offsetWidth;
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    }

    // 找真正装着文字的节点
    function pickTextEl(anchor) {
      if (!anchor || !anchor.querySelector) return anchor;
      return anchor.querySelector('[data-markdown-variant], [data-chat-flow-kind="assistant-text"], [class*="markdown"]') || anchor;
    }

    let restoreFn = null, hiddenBtns = [];
    function closeEditor() {
      const f = restoreFn; restoreFn = null;
      if (f) { try { f(); } catch (_) {} }
      const box = document.querySelector('[' + BOX + ']');
      if (box) { try { box.remove(); } catch (_) {} }
      for (const [b, d] of hiddenBtns) { try { b.style.display = d; } catch (_) {} }
      hiddenBtns = [];
    }

    // 就地编辑：正文本身变成输入框，随页面滚动、随键盘走
    function overEditor(anchorEl, current, hint, onSave, onRestore) {
      closeEditor();
      const target = pickTextEl(anchorEl);
      if (!target) return;
      // 字号/行高/字体族跟着 DSH 当前设置走：取目标正文的实际计算样式（思考块与回复各自不同）
      let cs = null;
      try { cs = getComputedStyle(target); } catch (_) { cs = null; }
      const fontFamily = cs && cs.fontFamily ? cs.fontFamily : 'inherit';
      const fontSize = cs && cs.fontSize ? cs.fontSize : 'inherit';
      const lineHeight = cs && cs.lineHeight && cs.lineHeight !== 'normal' ? cs.lineHeight : '1.55';
      const fontStyle = 'font-family:' + fontFamily + ';font-size:' + fontSize + ';line-height:' + lineHeight + ';';
      hiddenBtns = [...document.querySelectorAll(BTN_SEL)].map((b) => [b, b.style.display]);
      for (const [b] of hiddenBtns) { try { b.style.display = 'none'; } catch (_) {} }
      const rect = target.getBoundingClientRect();
      const minH = Math.max(60, Math.min(rect.height || 0, 4000));
      const isImg = String(target.tagName || '').toUpperCase() === 'IMG';

      // 宽度跟着“这条用户消息气泡”走（不撑满整行）；窗口/栏变化时同步重算宽度与高度。
      let rowEl = null, bubbleEl = null, onResize = null, resizeObserver = null;
      let bubbleW = 0;
      try {
        rowEl = target.closest ? target.closest('[data-chat-turn]') : null;
        bubbleEl = target.closest ? target.closest('[data-message-bubble]') : null;
        if (bubbleEl) bubbleW = Math.floor(bubbleEl.getBoundingClientRect().width);
      } catch (_) { bubbleEl = null; bubbleW = 0; }
      const widthStyle = bubbleW > 0 ? ('width:' + bubbleW + 'px;max-width:' + bubbleW + 'px') : 'width:100%';

      const wrap = document.createElement('div');
      wrap.setAttribute(BOX, '');
      wrap.setAttribute('data-msg-amend-active', '');
      wrap.style.cssText = [
        'display:flex', 'flex-direction:column', 'gap:6px', widthStyle, 'box-sizing:border-box',
        'padding:6px', 'border-radius:10px', 'border:1px solid #fde68a',
        'background:var(--dsw-static-neutral-50,#fff)', 'color:inherit', fontStyle,
      ].join(';');

      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;align-items:center;flex:0 0 auto';
      const tip = document.createElement('span');
      tip.textContent = hint || '';
      tip.style.cssText = 'margin-right:auto;font-size:11px;opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      // 还原：有保存记录时撤销那一次保存；没有记录时把框里的字退回原文。
      const revert = mkButton(T('restore'), onRestore ? T('restoreTitleDraft') : T('restoreTitleLocal'));
      const cancel = mkButton(T('close'), T('closeTitle'));
      const ok = mkButton(T('save'), T('saveTitle'));
      revert.style.margin = '0';
      cancel.style.margin = '0';
      ok.style.margin = '0';
      bar.appendChild(tip); bar.appendChild(revert); bar.appendChild(cancel); bar.appendChild(ok);

      const original = String(current ?? ''); // 点编辑那一刻的日志原文，还原就退回到这里
      const ta = document.createElement('textarea');
      ta.value = original;
      ta.setAttribute('enterkeyhint', 'done');
      ta.style.cssText = [
        'display:block', 'width:100%', 'box-sizing:border-box', fontStyle,
        'padding:6px 8px', 'border:0', 'outline:0', 'border-radius:8px',
        'background:transparent', 'color:inherit', 'resize:none', 'overflow:hidden', 'min-height:52px',
      ].join(';');
      wrap.appendChild(bar); wrap.appendChild(ta);

      const fit = () => {
        ta.style.height = 'auto';
        ta.style.height = Math.max(isImg ? 52 : minH, ta.scrollHeight) + 'px';
      };

      // 不碰 React 管的节点内容：只隐藏它，把输入框插在它原来的位置（同一个父节点里）
      const savedDisplay = target.style.display;
      try { target.style.display = 'none'; } catch (_) {}
      try { target.insertAdjacentElement('afterend', wrap); } catch (_) { document.body.appendChild(wrap); }
      restoreFn = () => {
        try { target.style.display = savedDisplay; } catch (_) {}
        try { if (onResize) window.removeEventListener('resize', onResize); } catch (_) {}
        try { if (resizeObserver) resizeObserver.disconnect(); } catch (_) {}
      };

      fit();
      // 行宽/窗口变化时实时跟随：气泡宽度同步 + 高度重算
      const syncWidth = () => {
        try {
          if (!bubbleEl) return;
          const w = Math.floor(bubbleEl.getBoundingClientRect().width);
          if (w > 0 && w !== bubbleW) { bubbleW = w; wrap.style.width = w + 'px'; wrap.style.maxWidth = w + 'px'; }
        } catch (_) {}
      };
      onResize = () => { syncWidth(); fit(); };
      try { window.addEventListener('resize', onResize); } catch (_) {}
      try {
        if (typeof ResizeObserver === 'function' && (bubbleEl || rowEl)) {
          resizeObserver = new ResizeObserver(() => { syncWidth(); fit(); });
          resizeObserver.observe(bubbleEl || rowEl);
        }
      } catch (_) { resizeObserver = null; }
      const save = () => { const v = ta.value; closeEditor(); onSave(v); };
      // 还原：退回到点编辑之前的原文。此刻日志还没被动过，所以只动框里的字，不写盘
      const restore = () => {
        if (ta.value === original) { toast(T('already')); return; }
        ta.value = original;
        fit();
        try { const n = ta.value.length; ta.focus(); ta.setSelectionRange(n, n); } catch (_) {}
        toast(T('restored'));
      };
      ok.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); save(); });
      revert.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (onRestore) onRestore(); else restore(); });
      cancel.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); closeEditor(); });
      ta.addEventListener('input', fit);
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeEditor(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); save(); }
      });
      // 布局稳定后再聚焦/补算高度：两帧回调，不用定时器
      const settle = () => {
        try {
          ta.focus();
          const n = ta.value.length;
          ta.setSelectionRange(n, n);
          fit();
        } catch (_) {}
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(settle));
      else queueMicrotask(settle);
    }

    // 写完立刻在页面上显示新内容（内存提示，不依赖重启）
    function showNow(el, text) {
      if (!el) return;
      try {
        el.style.display = '';
        el.textContent = String(text);
        el.style.whiteSpace = 'pre-wrap';
      } catch (_) {}
    }

    function applyText(el, text) {
      if (!el) return;
      const val = String(text == null ? '' : text);
      if (el.textContent === val) return;
      el.textContent = val;
      el.style.whiteSpace = 'pre-wrap';
    }

    function paintBlock(host, opts, text) {
      if (!host) return;
      const isReason = isReasoningField(opts.kind, opts.field);
      const body = pickBody(host) || (!isReason ? host : null);
      if (body) applyText(body, isReason ? showText(text) : text);
      if (isReason) {
        const sum = host.querySelector('[class*="summaryText"]');
        if (sum) {
          const pv = previewOf(text);
          if (normText(sum.textContent) !== normText(pv)) sum.textContent = pv;
        }
      }
    }

    // 点编辑：先向宿主要“日志里的原文”（顺带把是第几条定死），框里显示的就是文件内容
    async function doEdit(host, opts) {
      const targetEl = opts.target || host;
      // 思考行默认折叠：先展开再找正文。否则找不到正文、退回到整行，
      // 保存时会把「思考」这个折叠头一起抹掉（看起来就是“框没了”）。
      if (opts.field === 'reasoning') {
        try {
          const closed = targetEl.querySelector ? targetEl.querySelector('[data-disclosure-row][aria-expanded="false"]') : null;
          if (closed && typeof closed.click === 'function') { closed.click(); await waitForContent(targetEl); }
        } catch (_) {}
      }
      const boxTarget = pickBody(targetEl) || pickTextEl(targetEl);
      const draftKey = draftId(targetEl, opts.kind, opts.field);
      const domText = textOf(boxTarget);
      const ask = { kind: opts.kind, field: opts.field, text: domText.slice(0, 200) };
      // 锚点优先：用户消息 id / 助手 轮次+步号；拿不到才退回轮内序号。
      if (opts.field === 'content' || opts.field === 'text') {
        if (opts.kind === 'assistant') {
          const a = anchorOf(targetEl, 'assistant');
          if (a) { ask.turn = a.turn; ask.step = a.step; }
          else {
            const i = turnIndexOf(targetEl, STEP_SEL, true);
            if (Number.isInteger(i)) ask.index = i;
          }
        } else if (opts.kind === 'user') {
          const a = anchorOf(targetEl, 'user');
          if (a) ask.msgId = a.msgId;
          else {
            const i = turnIndexOf(targetEl, USER_SEL, false);
            if (Number.isInteger(i)) ask.index = i;
          }
        }
      }
      const sid = sessionOf(boxTarget || host);
      if (sid) ask.session = sid;
      const tv = turnOf(boxTarget || host);
      if (Number.isInteger(tv)) ask.turn = tv;
      if (Number.isInteger(opts.fileIndex)) ask.fileIndex = opts.fileIndex;
      if (opts.field === 'reasoning') {
        // 精确定位：同一步里的「第几个思考块」，不靠文字猜
        const a = anchorOf(targetEl, 'assistant');
        if (a) { ask.turn = a.turn; ask.step = a.step; }
        const ri = reasoningIndexOf(targetEl);
        if (Number.isInteger(ri)) ask.reasonIndex = ri;
        const bodyEl = targetEl && targetEl.querySelector ? targetEl.querySelector('[data-markdown-variant], [data-chat-flow-kind="assistant-text"]') : null;
        const anchorText = textOf(bodyEl);
        if (anchorText) ask.anchor = anchorText.slice(0, 200);
      }
      const got = await post('/read', ask);
      if (!got || got.ok !== true) {
        toast(T('cantOpen') + ((got && got.error) || T('unknown')), true);
        return;
      }
      const draftValue = DRAFTS.get(draftKey);
      const initValue = typeof draftValue === 'string' ? draftValue : (isReasoningField(opts.kind, opts.field) ? showText(got.text) : got.text);
      overEditor(boxTarget, initValue, T('hint'), async (next) => {
        const prev = DRAFTS.get(draftKey);
        DRAFTS.set(draftKey, next);
        paintBlock(targetEl, opts, next);
        const res = await post('/edit', {
          kind: opts.kind, field: opts.field,
          session: got.session, seq: got.seq, blockIndex: got.blockIndex,
          via: got.via, messageSeq: got.messageSeq,
          newText: next,
        });
        if (res.ok) {
          return;
        }
        if (prev === undefined) { DRAFTS.delete(draftKey); } else { DRAFTS.set(draftKey, prev); }
        paintBlock(targetEl, opts, prev === undefined ? '' : prev);
        toast(T('failed') + (res.error || T('unknown')), true);
      }, got.undo === undefined ? null : async () => {
        const res = await post('/edit', {
          kind: opts.kind, field: opts.field,
          session: got.session, seq: got.seq, blockIndex: got.blockIndex,
          via: got.undoVia, messageSeq: got.undoMessageSeq,
          restore: true, newText: got.undo,
        });
        if (res.ok) {
          DRAFTS.delete(draftKey);
          closeEditor();
          paintBlock(targetEl, opts, got.undo);
          return;
        }
        toast(T('restoreFailed') + (res.error || T('unknown')), true);
      });
    }

    // 本插件自己的动作行：始终是独立一块，追加在消息宿主末尾。
    // 只认自己的 BAR 标记，绝不复用别的插件的动作行；flex-basis:100% + order:9999
    // 让本插件排在最后单独成行，别家插件先占的行和按钮仍然照常显示。
    function actionsBar(host, side) {
      if (!host) return null;
      const align = side === 'flex-start' ? 'flex-start' : 'flex-end';
      for (const c of host.children || []) {
        if (c.hasAttribute && c.hasAttribute(BAR)) {
          setStyleIfChanged(c, 'justifyContent', align);
          return c;
        }
      }
      const bar = document.createElement('div');
      bar.setAttribute(BAR, '');
      bar.style.cssText = [
        'display:flex', 'flex-wrap:wrap', 'gap:6px', 'justify-content:' + align, 'align-items:center',
        'width:100%', 'flex:0 0 100%', 'order:9999', 'margin-top:4px',
      ].join(';');
      host.appendChild(bar);
      return bar;
    }

    function place(host, opts) {
      if (!host) return;
      const side = opts.kind === 'user' ? 'flex-end' : 'flex-start';
      const existing = host.querySelector('[' + KIND + '="' + opts.kind + '"]');
      if (existing) { setEditButton(existing, opts.kind); actionsBar(host, side); return; }
      const btn = mkButton(kindLabel(opts.kind), '');
      btn.setAttribute(KIND, opts.kind);
      btn.style.margin = '0';
      setEditButton(btn, opts.kind);
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doEdit(host, opts); });
      actionsBar(host, side).appendChild(btn);
    }

    // 契约提示：会话日志版本 / DSH 压缩格式。只在不对时冒一条，不占界面。
    const SEEN_NOTICES = new Set();
    function showNotices(res) {
      const list = res && Array.isArray(res.notices) ? res.notices : [];
      for (const n of list) {
        if (!n || typeof n.text !== 'string' || !n.text) continue;
        const key = String(n.code || '') + '|' + n.text;
        if (SEEN_NOTICES.has(key)) continue;
        SEEN_NOTICES.add(key);
        toast(n.text, true);
      }
    }
    let noticeSession = null;
    async function checkNotices(scope) {
      const sid = sessionOf(scope);
      if (!sid || sid === noticeSession) return;
      noticeSession = sid;
      try { showNotices(await post('/notice', { session: sid })); } catch (_) {}
    }

    // 保存后 React 会用旧数据重画卡片：记住「旧正文→新正文」，每次重渲染后再补一次
    const SAVED_PAINT = new Map();
    function checkpointIndexOf(row) {
      return [...document.querySelectorAll('[class*="compactionRow"]')].indexOf(row);
    }
    // 卡片正文里还有一层 DSH 的 Markdown 渲染（容器 14px、内层 16px）；
    // 直接写容器会把这层顶掉，字号和行内结构都会变，所以固定写最内层。
    function cardTextEl(host) {
      if (!host) return null;
      const first = host.firstElementChild;
      if (first && String(first.className || '').includes('markdown')) return first;
      return host;
    }
    function repaintCheckpoint(row) {
      const bodyEl = row.querySelector && row.querySelector('[class*="compactionBody"]');
      if (!bodyEl) return;
      const el = cardTextEl(bodyEl);
      const cur = normText(el.textContent);
      const want = SAVED_PAINT.get(cur);
      if (typeof want !== 'string' || cur === normText(want)) return;
      try { setTextIfChanged(el, want); setStyleIfChanged(el, 'whiteSpace', 'pre-wrap'); } catch (_) {}
    }

    function setCheckpointButton(btn) {
      setTextIfChanged(btn, T('editCheckpoint'));
      setTitleIfChanged(btn, T('checkpointTitle'));
      return btn;
    }

    // 压缩卡片：0.4.0 起卡片里不再渲染正文，只留一个带 data-compaction-seq 的按钮；
    // 摘要正文在右侧栏。所以只要有按钮就能编辑：优先用 data-compaction-seq 精确定位，
    // 旧版有 compactionBody 时继续用正文 + 卡片顺序兜底。
    async function editCheckpointRow(row, btn) {
      const seqHost = (row.querySelector && row.querySelector('[data-compaction-seq]'))
        || (row.hasAttribute && row.hasAttribute('data-compaction-seq') ? row : null);
      const seqRaw = seqHost ? seqHost.getAttribute('data-compaction-seq') : null;
      const seqNum = seqRaw === null || seqRaw === '' ? NaN : Number(seqRaw);
      const seq = Number.isInteger(seqNum) ? seqNum : undefined;
      const bodyEl = row.querySelector ? row.querySelector('[class*="compactionBody"]') : null;
      const head = row.querySelector ? row.querySelector('[class*="compactionButton"]') : null;
      const ask = { kind: 'checkpoint', session: sessionOf(row) };
      if (seq !== undefined) ask.seq = seq;
      else {
        ask.text = textOf(bodyEl).slice(0, 120);
        ask.checkpointIndex = checkpointIndexOf(row);
      }
      const got = await post('/read', ask);
      if (!got || got.ok !== true) { toast(T('cantOpen') + ((got && got.error) || T('unknown')), true); return; }
      showNotices(got);
      const cardIndex = checkpointIndexOf(row);
      const draftKey = [got.session || '', 'checkpoint', got.seq !== undefined ? got.seq : cardIndex].join('|');
      const original = typeof got.text === 'string' ? got.text : '';
      const init = DRAFTS.has(draftKey) ? DRAFTS.get(draftKey) : original;
      const beforeBody = bodyEl ? textOf(bodyEl) : '';
      const paintCard = (text) => {
        const body = row.querySelector ? row.querySelector('[class*="compactionBody"]') : null;
        if (!body) return;
        const el = cardTextEl(body);
        if (el) { try { el.textContent = text; el.style.whiteSpace = 'pre-wrap'; } catch (_) {} }
      };
      const bar = btn && btn.parentElement && btn.parentElement.getAttribute
        && btn.parentElement.getAttribute('data-msg-amend-card') === 'checkpoint' ? btn.parentElement : null;
      const anchor = bodyEl || bar || btn || head || row;
      overEditor(anchor, init, T('hint'), async (next) => {
        const prev = DRAFTS.get(draftKey);
        DRAFTS.set(draftKey, next);
        const res = await post('/edit', { kind: 'checkpoint', session: got.session, seq: got.seq, newText: next });
        if (!res || res.ok !== true) {
          if (prev === undefined) DRAFTS.delete(draftKey); else DRAFTS.set(draftKey, prev);
          paintCard(prev === undefined ? '' : prev);
          toast(T('failed') + ((res && res.error) || T('unknown')), true);
          return;
        }
        showNotices(res);
        const shown = typeof res.body === 'string' ? res.body : next;
        if (beforeBody) SAVED_PAINT.set(normText(beforeBody), shown);
        paintCard(shown);
        toast(T('savedCheckpoint'));
      }, got.undo === undefined ? null : async () => {
        // 「还原」= 撤销上一次保存（服务端记的保存前内容），会话继续往前走后该记录作废
        const res = await post('/edit', { kind: 'checkpoint', session: got.session, seq: got.seq, restore: true, newText: got.undo });
        if (!res || res.ok !== true) { toast(T('restoreFailed') + ((res && res.error) || T('unknown')), true); return; }
        DRAFTS.delete(draftKey);
        closeEditor();
        const shown = typeof res.body === 'string' ? res.body : got.undo;
        paintCard(shown);
        toast(T('restored'));
      });
    }


    // 换图与其它编辑键共用同一思路：新内容先记在本页内存，React 重画后由 inject() 再补回 DOM。
    // 键 = 会话 + 用户消息锚点 + 第几张图；只在本页有效，刷新后由宿主日志恢复。
    const REPLACED_IMAGES = new Map();
    function imageKey(row, idx) {
      const sid = sessionOf(row) || '';
      const a = anchorOf(row, 'user');
      const msg = a && a.msgId ? a.msgId : (Number.isInteger(turnOf(row)) ? turnOf(row) : '');
      return [sid, 'image', msg, idx].join('|');
    }
    function repaintImages(row) {
      const imgs = [...row.querySelectorAll('img')];
      for (let i = 0; i < imgs.length; i++) {
        const src = REPLACED_IMAGES.get(imageKey(row, i));
        if (!src) continue;
        const im = imgs[i];
        try {
          if (im.src !== src) im.src = src;
          if (im.getAttribute(IMG_REPLACED) !== imageKey(row, i)) im.setAttribute(IMG_REPLACED, imageKey(row, i));
        } catch (_) {}
      }
    }
    let imageViewer = null;
    function closeImageViewer() {
      if (!imageViewer) return;
      try { document.removeEventListener('keydown', imageViewer._msgAmendKey, true); } catch (_) {}
      try { imageViewer.remove(); } catch (_) {}
      imageViewer = null;
    }
    function openImageViewer(src) {
      closeImageViewer();
      const overlay = document.createElement('div');
      overlay.setAttribute('data-msg-amend-viewer', '');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:rgba(0,0,0,.88);cursor:zoom-out';
      const im = document.createElement('img');
      im.src = src;
      im.alt = '';
      im.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;box-shadow:0 10px 40px rgba(0,0,0,.5)';
      overlay.appendChild(im);
      overlay.addEventListener('click', closeImageViewer);
      const onKey = (ev) => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
        closeImageViewer();
      };
      overlay._msgAmendKey = onKey;
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(overlay);
      imageViewer = overlay;
    }
    // DSH 的缩略图按钮用 React 里旧的 src 开灯箱；换过图后要在捕获阶段接管这次点击，否则仍打开旧图。
    document.addEventListener('click', (e) => {
      try {
        const t = e.target;
        const btn = t && t.closest ? t.closest('button[data-variant]') : null;
        if (!btn) return;
        const im = btn.querySelector('img[' + IMG_REPLACED + ']');
        if (!im) return;
        const src = REPLACED_IMAGES.get(im.getAttribute(IMG_REPLACED));
        if (!src) return;
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        openImageViewer(src);
      } catch (_) {}
    }, true);

    function inject() {
      try {
        ensureThemeStyle();
        if (document.querySelector(BUSY)) return; // 正在编辑时不再插按钮
        // 只扫会话内容区，不扫整个 body（侧栏、设置面板不参与）
        const scope = document.querySelector('[data-conversation-content]') || document;
        void checkNotices(scope);
        // 1. 用户气泡
        for (const bubble of scope.querySelectorAll('[data-message-bubble]')) {
          const row = bubble.parentElement;
          if (!row) continue;
          const dkeyU = draftId(bubble, 'user', 'text');
          if (DRAFTS.has(dkeyU)) paintBlock(bubble, { kind: 'user', field: 'text' }, DRAFTS.get(dkeyU));
          place(row, { kind: 'user', field: 'text', target: bubble });
        }
        // 2. 助手正文
        for (const step of scope.querySelectorAll('[data-chat-node-key*="assistant-step"]')) {
          // 思考部分由下面的“编辑思考”负责，别把改正文的“编辑”先塞进思考块。
          const part = step.closest('[data-chat-group-part]');
          if (part && part.getAttribute('data-chat-group-part') === 'reasoning') continue;
          const dkeyA = draftId(step, 'assistant', 'content');
          if (DRAFTS.has(dkeyA)) paintBlock(step, { kind: 'assistant', field: 'content' }, DRAFTS.get(dkeyA));
          const existing = step.querySelector('[' + KIND + '="assistant"]');
          if (existing) { setEditButton(existing, 'assistant'); continue; }
          // 不挤进 DSH 自己的 [data-turn-tail] 动作行：本插件在整步末尾单独追加一行。
          place(step, { kind: 'assistant', field: 'content', target: step });
        }
        // 3. 思考块：只给最外层
        for (const think of scope.querySelectorAll('[data-chat-group-part="reasoning"]')) {
          let anc = think.parentElement, nested = false;
          while (anc) { if (anc.getAttribute && anc.getAttribute('data-chat-group-part') === 'reasoning') { nested = true; break; } anc = anc.parentElement; }
          if (nested) continue;
          const dkeyR = draftId(think, 'assistant', 'reasoning');
          if (DRAFTS.has(dkeyR)) paintBlock(think, { kind: 'assistant', field: 'reasoning' }, DRAFTS.get(dkeyR));
          const host = think.firstElementChild || think;
          const existing = host.querySelector('[' + KIND + '="reasoning"]') || think.querySelector('[' + KIND + '="reasoning"]');
          if (existing) { setEditButton(existing, 'reasoning'); continue; }
          const btn = mkButton(kindLabel('reasoning'), '');
          btn.setAttribute(KIND, 'reasoning');
          setEditButton(btn, 'reasoning');
          btn.style.margin = '0';
          btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doEdit(think, { kind: 'assistant', field: 'reasoning', target: think }); });
          actionsBar(think, 'flex-start').appendChild(btn);
        }
        // 4. 用户消息里的图片：换图键跟其它按键一样排在消息下方（不是叠在图片行里）
        for (const row of scope.querySelectorAll('[data-message-attachments]')) {
          repaintImages(row);
          const imgs = [...row.querySelectorAll('img')];
          if (imgs.length === 0) continue;
          const box = row.parentElement;
          const bubble = box && box.querySelector('[data-message-bubble]');
          const host = (bubble && bubble.parentElement) || box || row;
          // 换图键与「修改输入」同放在一条横向动作行里，行本身在消息下方
          const bar = actionsBar(host, 'flex-end');
          const anchor = bar.querySelector(BTN_SEL + ':not([' + IMG + '])');
          // 图片变少时收掉多余的旧键
          for (const old of bar.querySelectorAll('[' + IMG + ']')) {
            if (Number(old.getAttribute(IMG)) >= imgs.length) old.remove();
          }
          imgs.forEach((img, idx) => {
            const label = T('image', idx + 1);
            const title = label + T('colon') + T('imageTitle');
            let swapBtn = bar.querySelector('[' + IMG + '="' + idx + '"]');
            if (swapBtn) { setTextIfChanged(swapBtn, label); setTitleIfChanged(swapBtn, title); return; }
            swapBtn = mkButton(label, title);
            swapBtn.style.margin = '0';
            swapBtn.setAttribute(IMG, String(idx));
            swapBtn.setAttribute(KIND, 'image');
            swapBtn.addEventListener('click', (e) => {
              e.preventDefault(); e.stopPropagation();
              const pick = document.createElement('input');
              pick.type = 'file';
              pick.accept = 'image/png,image/jpeg,image/webp';
              pick.addEventListener('change', () => {
                const file = pick.files && pick.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  const dataUrl = String(reader.result || '');
                  const comma = dataUrl.indexOf(',');
                  if (comma < 0) { toast(T('cantReadImage'), true); return; }
                  const sid = sessionOf(bubble);
                  const tv = turnOf(bubble);
                  const res = await post('/edit', { kind: 'image', field: 'replace', session: sid, turn: tv, text: textOf(bubble).slice(0, 200), imageIndex: idx, image: { mediaType: file.type || 'image/png', name: file.name, base64: dataUrl.slice(comma + 1) } });
                  const why = res.purged && (res.purged.deleted ? T('whyDeleted') : (res.purged.reason ? T('whyKept', res.purged.reason) : ''));
                  if (res.ok) {
                    // 对齐文本编辑键：把新图记在本页的内存表里，React 重画或切会话回来由 inject() 再补到 DOM。
                    REPLACED_IMAGES.set(imageKey(row, idx), dataUrl);
                    repaintImages(row);
                  }
                  toast(res.ok ? T('imageReplaced', String(res.newRef || '').slice(0, 18), why) : T('failed') + (res.error || T('unknown')), !res.ok);
                };
                reader.readAsDataURL(file);
              });
              pick.click();
            });
            if (anchor && anchor.parentElement === bar) bar.insertBefore(swapBtn, anchor);
            else bar.appendChild(swapBtn);
          });
        }
        // 5. 压缩卡片：改的是模型读的检查点，同时同步界面那份
        const compactionRows = [...scope.querySelectorAll('[class*="compactionRow"]')];
        const compactionRowSet = new Set(compactionRows);
        // 清掉已不对应现存卡片的旧动作行（React 换节点后遗留）
        for (const oldBar of scope.querySelectorAll('[data-msg-amend-card="checkpoint"]')) {
          if (!oldBar._msgAmendRow || !compactionRowSet.has(oldBar._msgAmendRow)) {
            try { oldBar.remove(); } catch (_) {}
          }
        }
        for (const row of compactionRows) {
          repaintCheckpoint(row);
          // 每张压缩卡片单独一行动作条，紧跟在卡片后面；旧版 DSH 的卡片正文若存在，
          // editCheckpointRow 仍会以正文为锚点，新版没有 compactionBody 时以动作条为锚点。
          const host = row.parentElement || row;
          let bar = null;
          for (const c of host.children) {
            if (c && c.getAttribute && c.getAttribute('data-msg-amend-card') === 'checkpoint' && c._msgAmendRow === row) { bar = c; break; }
          }
          if (!bar) {
            bar = document.createElement('div');
            bar.setAttribute('data-msg-amend-card', 'checkpoint');
            bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-start;align-items:center;width:100%;margin-top:4px';
            try { row.insertAdjacentElement('afterend', bar); } catch (_) { try { host.appendChild(bar); } catch (_) { continue; } }
          }
          bar._msgAmendRow = row;
          const existing = bar.querySelector('[' + KIND + '="checkpoint"]');
          if (existing) { setCheckpointButton(existing); continue; }
          const btn = mkButton(T('editCheckpoint'), T('checkpointTitle'));
          btn.setAttribute(KIND, 'checkpoint');
          btn.style.margin = '0';
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const curRow = bar._msgAmendRow && bar._msgAmendRow.isConnected ? bar._msgAmendRow : row;
            if (curRow && curRow.isConnected) editCheckpointRow(curRow, btn);
          });
          bar.appendChild(btn);
        }

      } catch (err) {
        try { console.warn('[dsh-message-amend] inject failed', err); } catch (_) {}
      }
    }

    return {
      inject: [],
      apply() {
        inject();
        // 合并到一帧最多扫一次；只对“跟消息有关”的新节点触发，插件自己的节点不触发
        let queued = false;
        const schedule = () => {
          if (queued) return;
          queued = true;
          const run = () => { queued = false; inject(); };
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
          else if (typeof queueMicrotask === 'function') queueMicrotask(run);
          else Promise.resolve().then(run);
        };
        const relevant = (n) => {
          try {
            if (!n || n.nodeType !== 1) return false;
            if (n.hasAttribute && (n.hasAttribute(MARK) || n.hasAttribute(IMG) || n.hasAttribute(BOX))) return false;
            if (n.closest && n.closest('[' + BOX + ']')) return false;
            if (n.matches && n.matches('[data-chat-turn],[data-message-bubble],[data-chat-group-part],[data-message-attachments],[class*="compactionRow"],[data-compaction-seq]')) return true;
            if (n.querySelector && n.querySelector('[data-chat-turn],[data-message-bubble],[data-chat-group-part],[data-message-attachments],[class*="compactionRow"],[data-compaction-seq]')) return true;
            // 图片画廊是异步挂载的：图片本身不带上表选择器，但它的祖先在消息轮次里
            if (n.isConnected && n.matches && n.matches('img') && n.closest && n.closest('[data-chat-turn]')) return true;
            if (n.isConnected && n.querySelector && n.querySelector('img') && n.closest && n.closest('[data-chat-turn]')) return true;
          } catch (_) {}
          return false;
        };
        const mo = new MutationObserver((records) => {
          for (const rec of records) {
            const ts = rec.target;
            if (ts && ts.closest && ts.closest('[data-chat-group-part="reasoning"]')) { schedule(); return; }
            // 卡片正文是 React 管的重渲染：文本节点变化不会命中下面的 relevant()，这里单独兜住。
            // 必须在这里同步重画：MutationObserver 回调是微任务，早于浏览器绘制，
            // 排到 rAF 就会先画出 React 的旧文本（展开时闪一下原文）。
            if (ts && ts.closest && ts.closest('[class*="compactionRow"]')) {
              repaintCheckpoint(ts.closest('[class*="compactionRow"]'));
              schedule();
              return;
            }
            for (const n of rec.addedNodes) {
              if (relevant(n)) { schedule(); return; }
            }
            for (const n of rec.removedNodes) {
              if (!n || n.nodeType !== 1) continue;
              try {
                if (n.hasAttribute(MARK) || n.hasAttribute(IMG) || n.hasAttribute(BOX) || n.hasAttribute(BAR)
                  || (n.querySelector && n.querySelector('[' + MARK + '],[' + IMG + '],[' + BOX + '],[' + BAR + ']'))) { schedule(); return; }
              } catch (_) {}
            }
          }
        });
        mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'data-expanded', 'data-compaction-seq'] });
        // DSH 切语言时只改 documentElement.lang；跟着把已有按钮的文案刷新一遍
        try {
          const langMo = new MutationObserver(() => schedule());
          langMo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
        } catch (_) {}
      },
    };
  },
});
