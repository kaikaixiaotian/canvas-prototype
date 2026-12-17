/* 笔记文件的解析、校验、清单内容生成——对 sync-core.js（同步 笔记/笔记清单.js）和
   lint-rules.js（「笔记」类规则）的兼容入口。实现全部委托给项目模板里的
   资源/笔记库.js（笔记文件格式的唯一实现；本地服务的笔记接口、线上同步也用它），
   这里不保留第二份解析 / 文件名 / 清单生成的代码，只做转发和对外导出。
   导出名和委托前一致：KNOWN_KEYS、ENTRY_KEYS、parseNote、keyToFileName、readNotes、
   buildNotesManifest，行为不变（readNotes 只收 (项目根, 页面) 两个参数，笔记根固定是
   <项目根>/笔记；要传别的笔记根直接用 资源/笔记库.js 的 readNotes / regenManifest）。
   2.4 起在 scripts/lib/（2.0–2.3 在 scripts/legacy/lib/）。格式约定见 资源/笔记库.js 的文件头。 */
"use strict";
const lib = require("../../assets/template/资源/笔记库.js");

module.exports = {
  KNOWN_KEYS: lib.KNOWN_KEYS,
  ENTRY_KEYS: lib.ENTRY_KEYS,
  parseNote: lib.parseNote,
  keyToFileName: lib.keyToFileName,
  readNotes: (root, pages) => lib.readNotes(root, pages),
  buildNotesManifest: lib.buildNotesManifest,
};
