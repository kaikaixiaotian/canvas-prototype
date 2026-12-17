/* ═══════════════════════════════════════════════════════════
   笔记适配：Milkdown 内核和笔记 Markdown 写法之间的格式适配
   （重构方案 5.2 的 10 项适配里，属于「解析、显示、写回」的部分）。
   经典脚本，挂 window.笔记适配。依赖 window.MilkdownKit（打包产物，
   资源/编辑器/milkdown/；按需加载——加载由界面层负责，第 4 步接线）。
   界面（选中气泡、插入菜单、保存链）不在这里；这里的装配函数 创建
   暂时收着组件配置（选项.组件 / 选项.图标），第 4 步会搬到 笔记编辑器.js。

   window.笔记适配.创建(根, 源码, 选项) → Promise<实例>
     根     编辑器挂载的元素（文档模型直接持整篇正文，不按单元切片）
     源码   笔记正文（整篇 Markdown 源码；「正文是唯一的事实」不变）
     选项   变更(md, 之前)   正文更新（0.6 秒防抖的保存链由界面层接）
            聚焦() / 失焦()  编辑器聚焦 / 失焦
            可编辑()        返回 false 时只读（不传默认可编辑）
            嵌入地址(node)  片段块 / 页面嵌入的 iframe 地址（node.attrs 有
                            kind: 'html' | 'page' 和 value: 标识/路径）
            组件            true 时装配 Crepe 的界面组件（列表标签、表格
                            行列控件、链接浮层），需要下面的 图标
            图标            组件用的图标表（bulletIcon、checkBoxCheckedIcon、
                            checkBoxUncheckedIcon、表格按钮图标、copyIcon、
                            editIcon、confirmIcon、removeIcon）
     实例   取值()            当前正文（整篇 Markdown）
            设值(md)          整篇替换
            聚焦() / 失焦()
            只读(flag)        切换只读
            销毁()
            编辑器 / 视图     Milkdown Editor / ProseMirror EditorView
                            （测试和界面层取 ctx、dispatch 用）
   window.笔记适配.转换(tree, file)  remark 转换器（标签配对、嵌入块、
                            只有空格的行），测试和排查用。

   格式约定（详见重构方案 5.2 / 5.4 / 5.11）：
   · 打开保留原文（preserveSource）：没改的块写回逐字节不变；改动的块按
     Milkdown 写法重写（表格重新对齐、~~~ 变反引号、正文里的 * ~ ` [ 等会
     转义成 \* 等——笔记渲染.js 认这个转义）。
   · ==高亮==：自定义 micromark 扩展（仿删除线），成对就算，和渲染器一致；
     落单的 == 写回时拆开（=\=）。
   · <span style> / <u> / <sub> / <sup>：同层开闭标签配对成标记，写回用原
     标签文字；不认识的标签和落单的标签按字面显示。
   · 只有空格的行：并进前一段落末尾（行内节点 note_blank），写回
     「换行 + 原空白」——这也是现有渲染器的语义（没有真空行就是同一段）。
   · x-html / x-page 代码块：原子节点（节点视图），写回还是代码块。
   · 链接白名单和 笔记渲染.js 一致（方案 5.11）：http、https、mailto、页内
     锚点、_附件/。Milkdown 自己还放行 tel 和 ftp，这里收窄：白名单外的
     地址在编辑器 DOM 里画成不可点的文字，文档模型和写回里原样保留。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const MK = window.MilkdownKit;
  const core = MK.core, utils = MK.utils, commonmark = MK.commonmark, gfm = MK.gfm;
  const listener = MK.listener, history = MK.history, trailing = MK.trailing, indent = MK.indent;
  const micromark = MK.micromark;

  const 嵌入语言 = { "x-html": "html", "x-page": "page" };
  const 配对标签 = { span: "span", u: "u", sub: "sub", sup: "sup", mark: "mark" };
  const 空行正则 = /^<br\s*\/?\s*>$/i;
  const 标签正则 = /^\s*<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>\s*$/;
  const 样式正则 = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
  // ==高亮== 写出时，正文里落单的 == 要拆开，免得下次读回来变成高亮
  const 高亮之外 = ["autolink", "destinationLiteral", "destinationRaw", "reference", "titleQuote", "titleApostrophe"];

  /* ===== 链接地址白名单（方案 5.11，和 笔记渲染.js 的链接规则一致） =====
     放行 http / https / mailto、页内锚点（# 开头）、_附件/<文件>。
     Milkdown 内核自己放行 tel 和 ftp，这里收窄：白名单外的地址在编辑器
     DOM 里画成不可点的文字（span.note-link，不带 href），文档模型里
     href 原样保留，写回 Markdown 时不变。 */
  const 外链白名单 = /^(https?:\/\/|mailto:)/i;
  const 附件地址 = /^_附件\/[^/]+$/i;
  function 地址放行(地址) {
    const s = String(地址 === undefined || 地址 === null ? "" : 地址);
    return s.charAt(0) === "#" || 外链白名单.test(s) || 附件地址.test(s);
  }

  /* ===== ==高亮==：解析扩展（仿删除线，micromark 文本级） ===== */
  function 高亮解析扩展() {
    const tokenizer = { name: "noteHighlight", tokenize: tokenize序列, resolveAll: resolveAll高亮 };
    return {
      text: { 61: tokenizer },
      insideSpan: { null: [tokenizer] },
      attentionMarkers: { null: [61] },
    };

    function resolveAll高亮(events, context) {
      let index = -1;
      while (++index < events.length) {
        if (events[index][0] === "enter" && events[index][1].type === "noteHighlightSequenceTemporary" && events[index][1]._close) {
          let open = index;
          while (open--) {
            if (events[open][0] === "exit" && events[open][1].type === "noteHighlightSequenceTemporary" && events[open][1]._open &&
              events[index][1].end.offset - events[index][1].start.offset === events[open][1].end.offset - events[open][1].start.offset) {
              events[index][1].type = "noteHighlightSequence";
              events[open][1].type = "noteHighlightSequence";
              const 高亮 = { type: "noteHighlight", start: Object.assign({}, events[open][1].start), end: Object.assign({}, events[index][1].end) };
              const 文字 = { type: "noteHighlightText", start: Object.assign({}, events[open][1].end), end: Object.assign({}, events[index][1].start) };
              const nextEvents = [["enter", 高亮, context], ["enter", events[open][1], context], ["exit", events[open][1], context], ["enter", 文字, context]];
              const insideSpan = context.parser.constructs.insideSpan.null;
              if (insideSpan) micromark.splice(nextEvents, nextEvents.length, 0, micromark.resolveAll(insideSpan, events.slice(open + 1, index), context));
              micromark.splice(nextEvents, nextEvents.length, 0, [["exit", 文字, context], ["enter", events[index][1], context], ["exit", events[index][1], context], ["exit", 高亮, context]]);
              micromark.splice(events, open - 1, index - open + 3, nextEvents);
              index = open + nextEvents.length - 2;
              break;
            }
          }
        }
      }
      index = -1;
      while (++index < events.length) {
        if (events[index][1].type === "noteHighlightSequenceTemporary") events[index][1].type = "data";
      }
      return events;
    }

    function tokenize序列(effects, ok, nok) {
      const previous = this.previous;
      const events = this.events;
      let size = 0;
      return start;

      function start(code) {
        if (previous === 61 && events[events.length - 1][1].type !== "characterEscape") return nok(code);
        effects.enter("noteHighlightSequenceTemporary");
        return more(code);
      }

      function more(code) {
        const before = micromark.classifyCharacter(previous);
        if (code === 61) {
          if (size > 1) return nok(code);
          effects.consume(code);
          size++;
          return more;
        }
        if (size < 2) return nok(code);
        effects.exit("noteHighlightSequenceTemporary");
        // 笔记的写法：成对就算，不要求两侧是空白（==“引号”==、==高亮==说明、==**加粗**== 都要认）
        const token = events[events.length - 1][1];
        token._open = true;
        token._close = true;
        return ok(code);
      }
    }
  }

  function 高亮读入扩展() {
    return {
      canContainEols: ["highlight"],
      enter: { noteHighlight: function (token) { this.enter({ type: "highlight", children: [], position: undefined }, token); } },
      exit: { noteHighlight: function (token) { this.exit(token); } },
    };
  }

  function 高亮写出(node, _, state, info) {
    const tracker = state.createTracker(info);
    const exit = state.enter("highlight");
    let value = tracker.move("==");
    value += state.containerPhrasing(node, Object.assign({}, tracker.current(), { before: value, after: "=" }));
    value += tracker.move("==");
    exit();
    return value;
  }

  function 标签写出(node, _, state, info) {
    const exit = state.enter("noteTag");
    const value = state.containerPhrasing(node, Object.assign({}, info, { before: node.open, after: node.close }));
    exit();
    return node.open + value + node.close;
  }

  // 段内空行：写回就是「换行 + 原来的空白」，不走转义（行首空格会被转义成字符引用）
  function 空行写出(node) {
    return "\n" + node.value;
  }

  // 新输入的分割线写成 ---（笔记里的写法），Milkdown 默认写 ***
  function 分割线写出() {
    return "---";
  }

  /* ===== remark 转换：标签配对、嵌入块、只有空格的行 ===== */
  function 解析标签(value, position) {
    const m = value.match(标签正则);
    if (!m) return null;
    const 闭合 = m[1] === "/";
    const 名 = m[2].toLowerCase();
    if (!配对标签[名]) return null;
    let style = "";
    if (名 === "span" && !闭合) {
      // 没写 style 的 span 和渲染器一样按字面显示
      const s = (m[3] || "").match(样式正则);
      style = s ? (s[1] || s[2] || s[3] || "") : "";
      if (!style) return null;
    }
    return { 闭合: 闭合, name: 名, style: style, 原文: value, position: position };
  }

  function 含标签(children) {
    for (let i = 0; i < children.length; i++) {
      const c = children[i];
      if (c.type === "html" || (c.children && 含标签(c.children))) return true;
    }
    return false;
  }

  // 同一层的开、闭标签配成对，中间的内容收进去
  function 配对一层(children) {
    const 栈 = [];
    let i = 0;
    while (i < children.length) {
      const n = children[i];
      if (n.type === "html") {
        const t = 解析标签(n.value, n.position);
        if (t && !t.闭合) {
          栈.push({ t: t, i: i });
        } else if (t && t.闭合) {
          let k = -1;
          for (let j = 栈.length - 1; j >= 0; j--) {
            if (栈[j].t.name === t.name) { k = j; break; }
          }
          if (k >= 0) {
            const 开 = 栈[k];
            栈.length = k;
            const 内容 = children.slice(开.i + 1, i);
            children.splice(开.i, i - 开.i + 1, {
              type: "noteTag", open: 开.t.原文, close: t.原文, tag: 开.t.name, style: 开.t.style,
              children: 内容, position: { start: 开.t.position.start, end: t.position.end },
            });
            i = 开.i + 1;
            continue;
          }
        }
      } else if (n.children && 含标签(n.children)) {
        配对一层(n.children);
      }
      i++;
    }
    return children;
  }

  function 嵌入块(node) {
    const children = node.children || [];
    for (let i = 0; i < children.length; i++) {
      const c = children[i];
      if (c.type === "code" && 嵌入语言[c.lang]) {
        c.type = "noteEmbed";
        c.kind = 嵌入语言[c.lang];
        delete c.lang;
      } else if (c.children) {
        嵌入块(c);
      }
    }
  }

  // 段后紧跟「只有空格的行」：CommonMark 把它当空行、把段落切开，渲染器却把它
  // 当段内容（没有真空行就是同一段）。并进前一段的末尾，行内节点 note_blank 记住
  // 原来的空白，写回时还原成「换行 + 空白」。不做成独立空段落：相邻块被改写后
  // 分隔符变成空行，空白行就不再紧跟前一段，会被写成 <br />。
  function 空白行(tree, 源码) {
    const 行模式 = /^\r?\n([ \t]+)(?:\r?\n|$)/;
    const 列 = tree.children || [];
    for (let i = 0; i < 列.length; i++) {
      const n = 列[i], 下 = 列[i + 1];
      if (n.type !== "paragraph" || !n.position || (下 && !下.position)) continue;
      let end = n.position.end.offset;
      const 止 = 下 ? 下.position.start.offset : 源码.length;
      const 追加 = [];
      while (end < 止) {
        const m = 源码.slice(end, 止).match(行模式);
        if (!m) break;
        追加.push({ type: "noteBlank", value: m[1] });
        end += 1 + m[1].length;
      }
      if (!追加.length) continue;
      n.children = (n.children || []).concat(追加);
      const 行尾 = 源码.lastIndexOf("\n", end - 1);
      n.position = { start: n.position.start, end: { offset: end, line: n.position.end.line + 追加.length, column: end - 行尾 } };
    }
  }

  function 转换(tree, file) {
    if (tree.children && 含标签(tree.children)) 配对一层(tree.children);
    嵌入块(tree);
    空白行(tree, String(file));
  }

  const 适配remark = utils.$remark("noteAdapt", function () {
    return function () {
      const data = this.data();
      data.micromarkExtensions = (data.micromarkExtensions || []).concat([高亮解析扩展()]);
      data.fromMarkdownExtensions = (data.fromMarkdownExtensions || []).concat([高亮读入扩展()]);
      data.toMarkdownExtensions = (data.toMarkdownExtensions || []).concat([{
        handlers: { highlight: 高亮写出, noteTag: 标签写出, noteBlank: 空行写出, thematicBreak: 分割线写出 },
        unsafe: [{ character: "=", before: "=", inConstruct: "phrasing", notInConstruct: 高亮之外 }],
      }]);
      return 转换;
    };
  });

  /* ===== 节点和标记 ===== */
  // 段内换行：kit 默认画成一个空格，这里画成 <br>；写回一律是单个换行。
  // 只换节点定义，键位和过滤器留着（withoutGroups 连键位一起删，Shift+回车会失效）
  const 硬换行节点 = utils.$nodeSchema("hardbreak", function () {
    return {
      inline: true, group: "inline", selectable: false,
      parseDOM: [{ tag: "br" }, { tag: 'span[data-type="hardbreak"]' }],
      toDOM: function () { return ["br", { "data-type": "hardbreak" }]; },
      parseMarkdown: {
        match: function (n) { return n.type === "break"; },
        runner: function (state, node, type) { state.addNode(type); },
      },
      leafText: function () { return "\n"; },
      toMarkdown: {
        match: function (n) { return n.type.name === "hardbreak"; },
        runner: function (state) { state.addNode("text", void 0, "\n"); },
      },
    };
  });

  // 段内空行（见 空白行）：独占一行，写回原样
  const 空行节点 = utils.$nodeSchema("note_blank", function () {
    return {
      inline: true, group: "inline", atom: true, selectable: false,
      attrs: { value: { default: " ", validate: "string" } },
      toDOM: function (node) { return ["span", { class: "note-blank", contenteditable: "false", "data-value": node.attrs.value }, "\u00a0"]; },
      parseDOM: [{ tag: "span.note-blank", getAttrs: function (dom) { return { value: dom.getAttribute("data-value") || " " }; } }],
      parseMarkdown: {
        match: function (n) { return n.type === "noteBlank"; },
        runner: function (state, node, type) { state.addNode(type, { value: node.value }); },
      },
      leafText: function (node) { return "\n" + node.attrs.value; },
      toMarkdown: {
        match: function (n) { return n.type.name === "note_blank"; },
        runner: function (state, node) { state.addNode("noteBlank", void 0, node.attrs.value); },
      },
    };
  });

  // 行内标签：配对成功的变成了标记，剩下的是字面文字；<br> 画成真的换行
  const 字面节点 = utils.$nodeSchema("html", function () {
    return {
      atom: true, group: "inline", inline: true,
      attrs: { value: { default: "", validate: "string" } },
      toDOM: function (node) {
        const v = node.attrs.value;
        if (空行正则.test(v)) return ["br", { "data-type": "html", "data-value": v }];
        return ["span", { "data-type": "html", "data-value": v }, v];
      },
      parseDOM: [
        { tag: 'span[data-type="html"]', getAttrs: function (dom) { return { value: dom.getAttribute("data-value") || "" }; } },
        { tag: "br[data-value]", getAttrs: function (dom) { return { value: dom.getAttribute("data-value") || "" }; } },
      ],
      parseMarkdown: {
        match: function (n) { return n.type === "html"; },
        runner: function (state, node, type) { state.addNode(type, { value: node.value }); },
      },
      toMarkdown: {
        match: function (n) { return n.type.name === "html"; },
        runner: function (state, node) { state.addNode("html", void 0, node.attrs.value); },
      },
    };
  });

  const 高亮标记 = utils.$markSchema("highlight", function () {
    return {
      parseDOM: [{ tag: "mark" }, { tag: 'span[data-type="highlight"]' }],
      toDOM: function () { return ["mark", 0]; },
      parseMarkdown: {
        match: function (n) { return n.type === "highlight"; },
        runner: function (state, node, markType) {
          if (state.hasMark(markType)) { state.next(node.children); return; }
          state.openMark(markType);
          state.next(node.children);
          state.closeMark(markType);
        },
      },
      toMarkdown: {
        match: function (m) { return m.type.name === "highlight"; },
        runner: function (state, mark) { state.withMark(mark, "highlight"); },
      },
    };
  });

  function 标签DOM(tag, style) {
    if (tag === "span") return ["span", { style: style }, 0];
    return [tag, 0];
  }

  // <span style>、<u>、<sub>、<sup>、<mark>：写回时用原来的标签文字
  const 标签标记 = utils.$markSchema("note_tag", function () {
    return {
      attrs: { open: { validate: "string" }, close: { validate: "string" }, tag: { validate: "string" }, style: { default: "", validate: "string" } },
      parseDOM: [
        { tag: "span[style]", getAttrs: function (dom) { return { tag: "span", style: dom.getAttribute("style") || "" }; } },
        { tag: "u", getAttrs: function () { return { tag: "u" }; } },
        { tag: "sub", getAttrs: function () { return { tag: "sub" }; } },
        { tag: "sup", getAttrs: function () { return { tag: "sup" }; } },
        { tag: "mark", getAttrs: function () { return { tag: "mark" }; } },
      ],
      toDOM: function (mark) { return 标签DOM(mark.attrs.tag, mark.attrs.style); },
      parseMarkdown: {
        match: function (n) { return n.type === "noteTag"; },
        runner: function (state, node, markType) {
          state.openMark(markType, { open: node.open, close: node.close, tag: node.tag, style: node.style });
          state.next(node.children);
          state.closeMark(markType);
        },
      },
      toMarkdown: {
        match: function (m) { return m.type.name === "note_tag"; },
        runner: function (state, mark) { state.withMark(mark, "noteTag", void 0, { open: mark.attrs.open, close: mark.attrs.close }); },
      },
    };
  });

  // 链接：内核的 linkSchema 放行 tel 和 ftp（方案 5.11 收窄到渲染器的白名单），
  // 这里换成自己的定义：白名单内画 <a href>，白名单外画成不可点的文字；
  // 文档模型里 href 一直是原值，写回 Markdown 时原样保留
  const 链接标记 = utils.$markSchema("link", function () {
    return {
      attrs: { href: { validate: "string" }, title: { default: null, validate: "string|null" } },
      inclusive: false,
      parseDOM: [
        { tag: "a[href]", getAttrs: function (dom) { return { href: dom.getAttribute("href") || "", title: dom.getAttribute("title") }; } },
        { tag: "span.note-link", getAttrs: function (dom) { return { href: dom.getAttribute("data-href") || "", title: dom.getAttribute("title") }; } },
      ],
      toDOM: function (mark) {
        const href = String(mark.attrs.href || "");
        if (!地址放行(href)) {
          const attrs = { class: "note-link", "data-href": href };
          if (mark.attrs.title) attrs.title = mark.attrs.title;
          return ["span", attrs, 0];
        }
        const attrs = { href: href };
        if (mark.attrs.title) attrs.title = mark.attrs.title;
        return ["a", attrs, 0];
      },
      parseMarkdown: {
        match: function (n) { return n.type === "link"; },
        runner: function (state, node, markType) {
          state.openMark(markType, { href: node.url, title: node.title });
          state.next(node.children);
          state.closeMark(markType);
        },
      },
      toMarkdown: {
        match: function (m) { return m.type.name === "link"; },
        runner: function (state, mark) {
          state.withMark(mark, "link", void 0, { title: mark.attrs.title, url: mark.attrs.href });
        },
      },
    };
  });

  // 片段块和页面嵌入：源码里是 ```x-html / ```x-page 代码块
  const 嵌入节点 = utils.$nodeSchema("note_embed", function () {
    return {
      atom: true, group: "block", draggable: false,
      attrs: { kind: { default: "html", validate: "string" }, value: { default: "", validate: "string" } },
      parseDOM: [{
        tag: "div[data-note-embed]",
        getAttrs: function (dom) { return { kind: dom.getAttribute("data-kind") || "html", value: dom.getAttribute("data-value") || "" }; },
      }],
      toDOM: function (node) { return ["div", { "data-note-embed": "", "data-kind": node.attrs.kind, "data-value": node.attrs.value }]; },
      parseMarkdown: {
        match: function (n) { return n.type === "noteEmbed"; },
        runner: function (state, node, type) { state.addNode(type, { kind: node.kind, value: node.value }); },
      },
      toMarkdown: {
        match: function (n) { return n.type.name === "note_embed"; },
        runner: function (state, node) {
          state.addNode("code", void 0, node.attrs.value, { lang: node.attrs.kind === "page" ? "x-page" : "x-html" });
        },
      },
    };
  });

  function 嵌入视图(选项) {
    return function (node) {
      const dom = document.createElement("div");
      dom.className = "note-embed note-embed-" + node.attrs.kind;
      dom.setAttribute("data-note-embed", "");
      dom.setAttribute("data-kind", node.attrs.kind);
      dom.setAttribute("data-value", node.attrs.value);
      dom.contentEditable = "false";
      const 条 = document.createElement("div");
      条.className = "note-embed-bar";
      条.textContent = node.attrs.kind === "page" ? node.attrs.value : "片段";
      const 框 = document.createElement("iframe");
      框.setAttribute("sandbox", "allow-same-origin");
      框.className = "note-embed-frame";
      框.src = 选项.嵌入地址(node);
      dom.appendChild(条);
      dom.appendChild(框);
      return {
        dom: dom,
        update: function () { return false; },
        ignoreMutation: function () { return true; },
        stopEvent: function () { return false; },
      };
    };
  }

  // 装配选项放进 ctx，视图工厂里取（$view 要传 .node，传数组会注册到 nodeViews[undefined]）
  const 选项Slice = utils.$ctx({}, "noteAdaptOptions");
  function 选项Of(ctx) { return ctx.get(选项Slice.key); }
  const 嵌入视图插件 = utils.$view(嵌入节点.node, function (ctx) { return 嵌入视图({ 嵌入地址: 选项Of(ctx).嵌入地址 }); });

  /* ===== 装配 ===== */
  const 表格按钮 = {
    add_row: "plusIcon", add_col: "plusIcon", delete_row: "removeIcon", delete_col: "removeIcon",
    align_col_left: "alignLeftIcon", align_col_center: "alignCenterIcon", align_col_right: "alignRightIcon",
    col_drag_handle: "dragHandleIcon", row_drag_handle: "dragHandleIcon",
  };

  function 创建(根, 源码, 选项) {
    选项 = 选项 || {};
    const 图标 = 选项.图标 || {};
    // 换行节点和链接换成自己的定义；标题的 id 只是内部属性、不进文件，关掉同步它的
    // 事务，文档比对才干净（headingIdGenerator 不能动：headingSchema 建的时候就要读它）
    const 基础 = commonmark.commonmark.filter(function (p) {
      return p !== commonmark.hardbreakSchema.node && p !== commonmark.hardbreakSchema.ctx &&
        p !== commonmark.syncHeadingIdPlugin && p !== commonmark.linkSchema.mark && p !== commonmark.linkSchema.ctx;
    });
    const editor = core.Editor.make()
      .config(function (ctx) {
        ctx.set(选项Slice.key, 选项);
        ctx.set(core.rootCtx, 根);
        ctx.set(core.defaultValueCtx, 源码);
        ctx.set(core.preserveSourceCtx, true);
        ctx.set(core.editorViewOptionsCtx, {
          editable: function () { return 选项.可编辑 ? 选项.可编辑() : true; },
          // milkdown：Crepe 组件样式的作用域类
          attributes: { class: "milkdown note-prose", spellcheck: "false" },
        });
        const 监听 = ctx.get(listener.listenerCtx);
        if (选项.变更) 监听.markdownUpdated(function (_, md, prev) { 选项.变更(md, prev); });
        if (选项.聚焦) 监听.focus(function () { 选项.聚焦(); });
        if (选项.失焦) 监听.blur(function () { 选项.失焦(); });
        if (选项.组件) {
          ctx.set(MK.listItemBlock.listItemBlockConfig.key, {
            renderLabel: function (props) {
              if (props.checked == null) return props.listType === "bullet" ? (图标.bulletIcon || "") : props.label;
              return props.checked ? (图标.checkBoxCheckedIcon || "") : (图标.checkBoxUncheckedIcon || "");
            },
          });
          ctx.set(MK.tableBlock.tableBlockConfig.key, {
            renderButton: function (type) { return 图标[表格按钮[type]] || ""; },
          });
          ctx.update(MK.linkTooltip.linkTooltipConfig.key, function (prev) {
            return Object.assign({}, prev, {
              linkIcon: 图标.copyIcon, editButton: 图标.editIcon, confirmButton: 图标.confirmIcon, removeButton: 图标.removeIcon,
              inputPlaceholder: "粘贴链接…",
            });
          });
        }
      })
      .use(utils.withoutGroups(基础, "Html"))
      .use(gfm.gfm)
      .use(commonmark.remarkCjkFriendlyPlugin)
      .use(commonmark.remarkUnsupportedPlugin)
      .use(选项Slice)
      .use(适配remark)
      .use(硬换行节点)
      .use(空行节点)
      .use(字面节点)
      .use(高亮标记)
      .use(标签标记)
      .use(链接标记)
      .use(嵌入节点)
      .use(嵌入视图插件)
      .use(listener.listener)
      .use(history.history)
      .use(indent.indent)
      .use(trailing.trailing);
    if (选项.组件) {
      editor.use(MK.listItemBlock.listItemBlockComponent).use(MK.tableBlock.tableBlock).config(MK.linkTooltip.configureLinkTooltip).use(MK.linkTooltip.linkTooltipPlugin);
    }
    return editor.create().then(function () {
      const view = editor.ctx.get(core.editorViewCtx);
      return {
        取值: function () { return utils.getMarkdown()(editor.ctx); },
        设值: function (md) { utils.setMarkdown(md)(editor.ctx); },
        聚焦: function () { view.focus(); },
        失焦: function () { view.dom.blur(); },
        只读: function (flag) {
          view.setProps({ editable: function () { return !flag; } });
          view.updateState(view.state);
        },
        销毁: function () { return editor.destroy(); },
        编辑器: editor,
        视图: view,
      };
    });
  }

  window.笔记适配 = { 创建: 创建, 转换: 转换 };
})();
