/* ═══════════════════════════════════════════════════════════
   笔记适配：Milkdown 内核和笔记 Markdown 写法之间的格式适配
   （重构方案 5.2 的 10 项适配里，属于「解析、显示、写回」的部分）。
   经典脚本，挂 window.笔记适配。依赖 window.MilkdownKit（打包产物，
   资源/编辑器/milkdown/；按需加载——加载由界面层负责，见 笔记编辑器.js）。
   界面（选中气泡、插入菜单、链接浮层、组件图标、保存链）不在这里——
   只管格式；界面层要往编辑器上加自己的插件 / 组件配置，走 选项.装配。

   window.笔记适配.创建(根, 源码, 选项) → Promise<实例>
     根     编辑器挂载的元素（文档模型直接持整篇正文，不按单元切片）
     源码   笔记正文（整篇 Markdown 源码；「正文是唯一的事实」不变）
     选项   变更(md, 之前)   正文更新（0.6 秒防抖的保存链由界面层接）
            聚焦() / 失焦()  编辑器聚焦 / 失焦
            可编辑()        返回 false 时只读（不传默认可编辑）
            嵌入地址(node)  片段块 / 页面嵌入的 iframe 地址（node.attrs 有
                            kind: 'html' | 'page' 和 value: 标识/路径）。返回空串
                            = 不加载（页面嵌入的地址不是项目里的页面时界面层这么给）
            嵌入不可用文本(node)  不加载的嵌入块下面显示的一句说明（不传不显示）
            图片地址(src)   白名单内图片的显示地址（只管显示，文档模型和
                            写回里都是原地址；不传用原地址）
            装配(编辑器)    界面层的装配钩子：Milkdown Editor 在 create 之前
                            交给你，可以再 .config() / .use()（组件配置、
                            快捷键都归界面层，见 笔记编辑器.js）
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
   · x-html / x-page 代码块：原子节点（节点视图），写回还是代码块。片段块（x-html）
     没有外框、没有标题条，内容多高块就多高，比笔记宽的等比缩到笔记宽度——尺寸在
     节点视图里量片段的布局算出（见「片段块的尺寸」）；删除和别的块一样：点一下
     选中、退格删除。页面嵌入（x-page）照旧带标题条和悬停「删除」。
   · 链接 / 图片地址白名单和 笔记渲染.js 一致（方案 5.11）：链接放行 http、
     https、mailto、页内锚点、_附件/；图片放行 http、https、data:image、
     _附件/。Milkdown 内核自己还放行 tel / ftp 的链接和不设限的图片，这里
     收窄：白名单外的地址在编辑器 DOM 里画成不可点的文字（不带 href / 不带
     src，不加载），文档模型和写回里原样保留。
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

  /* ===== 链接 / 图片地址白名单（方案 5.11，和 笔记渲染.js 的规则一致） =====
     链接放行 http / https / mailto、页内锚点（# 开头）、_附件/<文件>；
     图片放行 http / https / data:image/、_附件/<文件>。
     Milkdown 内核自己放行 tel / ftp 的链接和不设限的图片，这里收窄：白名单外的
     地址在编辑器 DOM 里画成不可点的文字（链接 span.note-link 不带 href、图片
     span.note-img-off 不带 src 不加载），文档模型里原值保留，写回 Markdown
     时不变。 */
  const 外链白名单 = /^(https?:\/\/|mailto:)/i;
  const 附件地址 = /^_附件\/[^/]+$/i;
  function 地址放行(地址) {
    const s = String(地址 === undefined || 地址 === null ? "" : 地址);
    return s.charAt(0) === "#" || 外链白名单.test(s) || 附件地址.test(s);
  }
  const 外图白名单 = /^(https?:\/\/|data:image\/)/i;
  function 图片地址放行(地址) {
    const s = String(地址 === undefined || 地址 === null ? "" : 地址);
    return 外图白名单.test(s) || 附件地址.test(s);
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

  // <span style>、<u>、<sub>、<sup>、<mark>：写回时用原来的标签文字。
  // open / close 必须有默认值：ProseMirror 在 handlePaste 拦截之前就会把剪贴板
  // 的 HTML 按解析规则建一遍（网页复制的富文本里有 span[style]），缺属性会直接
  // RangeError 让整次粘贴失败。粘贴进来的标签写回用默认标签文字（正文是唯一
  // 事实——正常路径里标签文字都来自 Markdown 解析，不受默认值影响）
  const 标签标记 = utils.$markSchema("note_tag", function () {
    return {
      attrs: { open: { default: "<span>", validate: "string" }, close: { default: "</span>", validate: "string" }, tag: { default: "span", validate: "string" }, style: { default: "", validate: "string" } },
      parseDOM: [
        { tag: "span[style]", getAttrs: function (dom) { return { tag: "span", style: dom.getAttribute("style") || "" }; } },
        { tag: "u", getAttrs: function () { return { tag: "u", open: "<u>", close: "</u>" }; } },
        { tag: "sub", getAttrs: function () { return { tag: "sub", open: "<sub>", close: "</sub>" }; } },
        { tag: "sup", getAttrs: function () { return { tag: "sup", open: "<sup>", close: "</sup>" }; } },
        { tag: "mark", getAttrs: function () { return { tag: "mark", open: "<mark>", close: "</mark>" }; } },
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

  // 图片：内核的 imageSchema 不设限（方案 5.11 收窄），这里换成自己的定义：
  // 白名单内画 <img src>（显示地址经 选项.图片地址 转换，文档模型里仍是原地址），
  // 白名单外画成不可点的文字（span.note-img-off，不带 src 不加载）；
  // 写回 Markdown 时原样保留
  const 图片节点 = utils.$nodeSchema("image", function (ctx) {
    return {
      inline: true, group: "inline", atom: true, draggable: true, marks: "",
      attrs: { src: { default: "", validate: "string" }, alt: { default: "", validate: "string" }, title: { default: "", validate: "string" } },
      parseDOM: [{
        tag: "img[src]",
        getAttrs: function (dom) { return { src: dom.getAttribute("src") || "", alt: dom.getAttribute("alt") || "", title: dom.getAttribute("title") || dom.getAttribute("alt") || "" }; },
      }],
      toDOM: function (node) {
        const src = String(node.attrs.src || "");
        if (!图片地址放行(src)) {
          const attrs = { class: "note-img-off", "data-src": src };
          if (node.attrs.title) attrs.title = node.attrs.title;
          return ["span", attrs, String(node.attrs.alt || "")];
        }
        const 选项 = ctx.get(选项Slice.key);
        const 显示 = typeof 选项.图片地址 === "function" ? 选项.图片地址(src) : "";
        const attrs = { src: 显示 || src };
        if (node.attrs.alt) attrs.alt = node.attrs.alt;
        if (node.attrs.title) attrs.title = node.attrs.title;
        return ["img", attrs];
      },
      parseMarkdown: {
        match: function (n) { return n.type === "image"; },
        // remark 给没有标题的图片 title: null，attr 校验要 string（内核自己的 runner 也是 ?? ""）
        runner: function (state, node, type) { state.addNode(type, { src: node.url || "", alt: node.alt == null ? "" : node.alt, title: node.title == null ? "" : node.title }); },
      },
      toMarkdown: {
        match: function (n) { return n.type.name === "image"; },
        runner: function (state, node) { state.addNode("image", void 0, void 0, { title: node.attrs.title, url: node.attrs.src, alt: node.attrs.alt }); },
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

  /* ===== 片段块的尺寸：内容多高块就多高，比笔记宽的等比缩到笔记宽度 =====
     片段是 sandbox="allow-same-origin" 的同源文档，父页面读得到里面每个元素的布局
     矩形——尺寸在这里量，片段里不用跑脚本（它本来也不跑）。
     占地 = body 和所有元素的外接矩形的并集（iframe 文档坐标）。不算的：没有面积的
     （display:none、空的行内元素）、整段在视口左上角之外的（left:-9999px 这类藏起来
     的）、铺满视口的固定层（弹窗遮罩——还有别的内容时才不算，整篇只有一层就按铺满算） */
  function 占地(doc) {
    const de = doc.documentElement, body = doc.body;
    if (!de || !body) return null;
    const vw = de.clientWidth || 0, vh = de.clientHeight || 0;
    const 列 = [body].concat(Array.prototype.slice.call(body.querySelectorAll("*")));
    let 左 = Infinity, 上 = Infinity, 右 = 0, 下 = 0, 有内容 = false, 有遮罩 = false;
    for (let i = 0; i < 列.length; i += 1) {
      const el = 列[i], q = el.getBoundingClientRect();
      if (q.width <= 0 && q.height <= 0) continue;
      if (q.right <= 0 || q.bottom <= 0) continue;
      if (i > 0 && q.left <= 0 && q.top <= 0 && q.right >= vw && q.bottom >= vh && getComputedStyle(el).position === "fixed") { 有遮罩 = true; continue; }
      左 = Math.min(左, q.left); 上 = Math.min(上, q.top); 右 = Math.max(右, q.right); 下 = Math.max(下, q.bottom); 有内容 = true;
    }
    if (!有内容 && !有遮罩) return { 有内容: false, 左: 0, 上: 0, 右: 0, 下: 0 };
    if (!有内容) { 左 = 0; 上 = 0; 右 = vw; 下 = vh; }
    return { 有内容: true, 左: 左, 上: 上, 右: 右, 下: 下 };
  }
  /* 把 iframe 的视口改成内容的大小，再按笔记宽度等比缩放。每一步都是量了再改、改了
     再量（视口一变布局可能跟着变），各迭代几轮到不动为止：
     宽：先按笔记宽度排；内容伸出笔记宽度就把视口放宽到内容宽（居中的内容这时才
         完整露出）。放不进笔记宽度的部分靠整体缩放，不在框里横向滚动。只缩不放——
         比笔记窄的内容照原样靠左。
     高：从 1px 起量——跟着视口高的布局（min-height: 100vh 的页面壳）量的是它包着的
         内容，不会把块撑高。每轮视口高改成内容的高；量出来几乎没有高度（整篇都是
         height: 100% 的壳）按默认高度再量一遍；内容高跟着视口涨、一轮正好涨一个
         「上沿」的（100vh + body 边距）停在上一轮。
     返回 1 = 量好了；0 = 读不到文档（跨域的地址），调用方退回固定高度；-1 = 还不能量
     （地址没提交、没有宽度），等下一次机会 */
  const 片段默认高 = 600, 片段最小高 = 10, 片段上限 = 4000;
  function 片段自适应(台, 框) {
    let doc = null;
    try { doc = 框.contentDocument; } catch (err) { doc = null; }
    /* 地址还没提交时文档是初始的 about:blank：不算数，等 load */
    if (!doc || !doc.documentElement || !doc.body || doc.URL === "about:blank") return -1;
    const 可用 = 台.clientWidth || 0;
    if (!(可用 > 0)) return -1;
    let 宽 = 可用, 地 = null;
    框.style.width = 宽 + "px";
    for (let i = 0; i < 6; i += 1) {
      地 = 占地(doc);
      const 需 = Math.min(片段上限, Math.max(可用, 地.右 - Math.min(0, 地.左)));
      if (需 <= 宽 + 0.5) break;
      宽 = 需; 框.style.width = 宽 + "px";
    }
    let 高 = 片段最小高, 上次需 = NaN;
    框.style.height = "1px";
    for (let i = 0; i < 12; i += 1) {
      地 = 占地(doc);
      if (!地.有内容) break;
      const 需 = Math.min(片段上限, Math.max(1, 地.下 - 地.上));
      const 新高 = 地.上 < 0 ? 需 : Math.min(片段上限, Math.max(需, 地.下));
      if (i === 0 && 需 < 4) { 框.style.height = 片段默认高 + "px"; continue; }
      if (Math.abs(需 - 上次需) < 0.5) { 高 = 新高; break; }
      if (Math.abs(需 - 上次需 - 地.上) < 1) break;
      高 = 新高; 框.style.height = 高 + "px"; 上次需 = 需;
    }
    框.style.height = 高 + "px";
    const 比例 = Math.min(1, 可用 / 宽);
    框.style.transform = 比例 < 1 ? "scale(" + 比例 + ")" : "";
    台.style.height = Math.ceil(高 * 比例) + "px";
    return 1;
  }
  /* 什么时候重量：load（地址加载完）、之后片段里再有资源到位（迟到的图片、字体——
     监听挂在片段文档上，父页面的函数照样被调）、笔记宽度变了（ResizeObserver 盯着台；
     自己改台的高度也会触发一次，按宽度没变认出来跳过）。返回收尾函数（节点视图销毁时调） */
  function 跟着内容走(台, 框) {
    let 已量 = false, 上次可用 = 0;
    const 适配 = () => {
      const 结果 = 片段自适应(台, 框);
      if (结果 === 1) { 已量 = true; 上次可用 = 台.clientWidth; } else if (结果 === 0) {
        框.removeAttribute("scrolling");
        台.style.height = "120px";
      }
    };
    框.addEventListener("load", () => {
      适配();
      try {
        const doc = 框.contentDocument;
        if (doc && doc.addEventListener) doc.addEventListener("load", 适配, true);
        if (doc && doc.fonts && doc.fonts.ready && doc.fonts.ready.then) doc.fonts.ready.then(适配, () => {});
      } catch (err) { /* 读不到就算了 */ }
    });
    let 观察器 = null;
    if (typeof ResizeObserver === "function") {
      观察器 = new ResizeObserver(() => {
        if (已量 && 台.clientWidth === 上次可用) return;
        适配();
      });
      观察器.observe(台);
    }
    return () => { if (观察器) 观察器.disconnect(); };
  }

  function 嵌入视图(选项) {
    return function (node, view, getPos) {
      const 是页面 = node.attrs.kind === "page";
      const dom = document.createElement("div");
      dom.className = "note-embed note-embed-" + node.attrs.kind;
      dom.setAttribute("data-note-embed", "");
      dom.setAttribute("data-kind", node.attrs.kind);
      dom.setAttribute("data-value", node.attrs.value);
      dom.contentEditable = "false";
      const 框 = document.createElement("iframe");
      // 片段块保持沙箱、不执行脚本（方案 5.11）；页面嵌入加载的是项目自己的页面，
      // 脚本照常运行、不加 sandbox（方案 5.9，和页卡同一回事）——所以地址必须由
      // 界面层把关：返回空串 = 不加载（页面嵌入的地址不是项目里的页面）
      if (!是页面) 框.setAttribute("sandbox", "allow-same-origin");
      const 地址 = typeof 选项.嵌入地址 === "function" ? 选项.嵌入地址(node) : "";
      if (地址) 框.src = 地址;
      else 框.setAttribute("data-off", "");
      框.className = "note-embed-frame";
      // 页面嵌入：iframe 按页面自己的尺寸铺开（页面照桌面宽度排版），整体缩小到笔记
      // 宽度里——整页连居中的弹窗都在块里看得见。比例是定值：面板宽 400 画布坐标、
      // 正文宽约 365，1440 宽的页缩到 0.24 正好放下；窄页放大一档
      let 台 = null, 收尾 = null;
      if (是页面 && 地址) {
        const 尺寸 = typeof 选项.嵌入尺寸 === "function" ? 选项.嵌入尺寸(node) : null;
        const 宽 = 尺寸 && 尺寸.宽 > 0 ? 尺寸.宽 : 1440;
        const 高 = 尺寸 && 尺寸.高 > 0 ? 尺寸.高 : 900;
        const 缩放 = 宽 >= 1000 ? 0.24 : 0.5;
        框.style.width = 宽 + "px";
        框.style.height = 高 + "px";
        框.style.transformOrigin = "0 0";
        框.style.transform = "scale(" + 缩放 + ")";
        台 = document.createElement("div");
        台.className = "note-embed-scale";
        台.style.height = Math.round(高 * 缩放) + "px";
        台.appendChild(框);
      } else if (!是页面) {
        // 片段块：量出来之前不占高（load 后 片段自适应 撑开）；永远不在框里滚
        台 = document.createElement("div");
        台.className = "note-embed-scale";
        台.style.height = "0px";
        框.setAttribute("scrolling", "no");
        台.appendChild(框);
        收尾 = 跟着内容走(台, 框);
      }
      if (是页面) {
        const 条 = document.createElement("div");
        条.className = "note-embed-bar";
        条.textContent = node.attrs.value;
        dom.appendChild(条);
      }
      if (!地址 && typeof 选项.嵌入不可用文本 === "function") {
        const 说明 = document.createElement("div");
        说明.className = "note-embed-off";
        说明.textContent = String(选项.嵌入不可用文本(node) || "");
        dom.appendChild(说明);
      }
      dom.appendChild(台 || 框);
      // 悬停右上角「删除」：页面嵌入才有——片段块不接鼠标，点一下就是选中它、退格删除
      // （画布.css），和别的块一个交互。节点视图的删除动作经 选项.嵌入删除 交界面层
      // （笔记编辑器.js，dispatch 由它做）；没给回调就不出现（只读 / 测试页）
      if (是页面 && typeof 选项.嵌入删除 === "function") {
        const 删 = document.createElement("button");
        删.type = "button";
        删.className = "note-embed-del";
        删.textContent = "删除";
        删.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
        删.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); 选项.嵌入删除(getPos); });
        dom.appendChild(删);
      }
      return {
        dom: dom,
        update: function () { return false; },
        ignoreMutation: function () { return true; },
        stopEvent: function () { return false; },
        destroy: function () { if (收尾) 收尾(); },
      };
    };
  }

  // 装配选项放进 ctx，视图工厂里取（$view 要传 .node，传数组会注册到 nodeViews[undefined]）
  const 选项Slice = utils.$ctx({}, "noteAdaptOptions");
  function 选项Of(ctx) { return ctx.get(选项Slice.key); }
  const 嵌入视图插件 = utils.$view(嵌入节点.node, function (ctx) {
    const 选项 = 选项Of(ctx);
    return 嵌入视图({ 嵌入地址: 选项.嵌入地址, 嵌入删除: 选项.嵌入删除, 嵌入不可用文本: 选项.嵌入不可用文本 });
  });

  /* ===== 装配 ===== */
  function 创建(根, 源码, 选项) {
    选项 = 选项 || {};
    // 换行 / 链接 / 图片换成自己的定义；标题的 id 只是内部属性、不进文件，关掉同步它的
    // 事务，文档比对才干净（headingIdGenerator 不能动：headingSchema 建的时候就要读它）
    const 基础 = commonmark.commonmark.filter(function (p) {
      return p !== commonmark.hardbreakSchema.node && p !== commonmark.hardbreakSchema.ctx &&
        p !== commonmark.syncHeadingIdPlugin && p !== commonmark.linkSchema.mark && p !== commonmark.linkSchema.ctx &&
        p !== commonmark.imageSchema.node && p !== commonmark.imageSchema.ctx;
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
      .use(图片节点)
      .use(嵌入节点)
      .use(嵌入视图插件)
      .use(listener.listener)
      .use(history.history)
      .use(indent.indent)
      .use(trailing.trailing);
    // 界面层的插件 / 组件配置（列表标签、表格控件、链接浮层、快捷键）：create
    // 之前交给 装配 钩子，适配层只管格式
    if (typeof 选项.装配 === "function") 选项.装配(editor);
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
