/* 编辑器内核打包入口：只有导出，不含我们自己的代码。
   全局名 MilkdownKit（经典脚本，挂 window）。项目运行时只认这份产物
   （assets/template/资源/编辑器/milkdown/milkdown-kit.js），我们的适配代码
   通过 window.MilkdownKit 取它，不另外装 prosemirror-*。
   改适配请改 资源/笔记适配.js（以后还有 资源/笔记编辑器.js），不用重新打包。
   只有升级 Milkdown 时才重新打包：node scripts/build-editor.js */
import * as core from '@milkdown/kit/core';
import * as ctx from '@milkdown/kit/ctx';
import * as transformer from '@milkdown/kit/transformer';
import * as utils from '@milkdown/kit/utils';
import * as exception from '@milkdown/kit/exception';
import * as commonmark from '@milkdown/kit/preset/commonmark';
import * as gfm from '@milkdown/kit/preset/gfm';
import * as listener from '@milkdown/kit/plugin/listener';
import * as history from '@milkdown/kit/plugin/history';
import * as trailing from '@milkdown/kit/plugin/trailing';
import * as cursor from '@milkdown/kit/plugin/cursor';
import * as clipboard from '@milkdown/kit/plugin/clipboard';
import * as indent from '@milkdown/kit/plugin/indent';
import * as slash from '@milkdown/kit/plugin/slash';
import * as tooltip from '@milkdown/kit/plugin/tooltip';
import * as tableBlock from '@milkdown/kit/component/table-block';
import * as listItemBlock from '@milkdown/kit/component/list-item-block';
import * as linkTooltip from '@milkdown/kit/component/link-tooltip';
import * as model from '@milkdown/kit/prose/model';
import * as state from '@milkdown/kit/prose/state';
import * as view from '@milkdown/kit/prose/view';
import * as commands from '@milkdown/kit/prose/commands';
import * as keymap from '@milkdown/kit/prose/keymap';
import * as inputrules from '@milkdown/kit/prose/inputrules';
import * as transform from '@milkdown/kit/prose/transform';
import * as history$1 from '@milkdown/kit/prose/history';
import * as schemaList from '@milkdown/kit/prose/schema-list';
import * as tables from '@milkdown/kit/prose/tables';
import * as gapcursor from '@milkdown/kit/prose/gapcursor';
import * as dropcursor from '@milkdown/kit/prose/dropcursor';

// ==高亮== 的解析扩展要用的三个小工具（micromark 官方包，Milkdown 自己也依赖它们）
import { resolveAll } from 'micromark-util-resolve-all';
import { classifyCharacter } from 'micromark-util-classify-character';
import { splice } from 'micromark-util-chunked';

export {
  core, ctx, transformer, utils, exception,
  commonmark, gfm,
  listener, history, trailing, cursor, clipboard, indent, slash, tooltip,
  tableBlock, listItemBlock, linkTooltip,
};

// ProseMirror 的各子包。我们的代码只从这里取，不另外装 prosemirror-*
export const pm = {
  model, state, view, commands, keymap, inputrules, transform, history: history$1,
  schemaList, tables, gapcursor, dropcursor,
};

export const micromark = { resolveAll, classifyCharacter, splice };
