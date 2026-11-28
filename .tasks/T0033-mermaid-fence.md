---
id: T0033
title: 会话 mermaid 围栏渲染层
status: review
kind: feature
scope:
  - plugins/dsh/client.js
  - plugins/dsh/client.mermaid.js
  - plugins/dsh/package.json
  - plugins/dsh/README.md
  - plugins/dsh/vendor/mermaid.LICENSE
  - plugins/dsh/test/**
updated: 2026-11-28
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 流式显示源码、settle 后渲染 SVG；失败降级源码；图/源码互斥；缩放/平移/复位；mermaid 懒加载且不进首屏；测试覆盖注册与降级
user_surface: true
change_kind: feature
---

## 做什么

按 `docs/designs/mermaid-diagrams.md` §4.1–4.3，在 `conversation.chat.markdown.fence` 注册 `mermaid` 层。`client.mermaid.js` 内联 mermaid 11.12.2 UMD，注册为同包 chunk；`client.js` 在 settle 后 `require.async` 加载并渲染。

## 做完是什么样

- `plugins/dsh/client.mermaid.js` 可由 `require.async('./client.mermaid.js')` 取得 mermaid 命名空间；文件头含版本与来源，`vendor/mermaid.LICENSE` 为 MIT 原文。
- 流式或加载中显示源码；settle 后显示图；解析/渲染失败显示源码与原因；图/源码按钮互斥。
- 图支持滚轮缩放、拖拽平移、复位；`image`/`img`/`click`/`init` 指令/超 20k 字符降级。
- `package.json` 的 `files` 含 chunk 与 license；`dsh.client` 与 `external` 不变。
- `node test/run.mjs` 全绿，新增测试覆盖注册、清洗规则、chunk 打包字段。

## 验收

- `cd plugins/dsh; node test/run.mjs`
- 静态检查 `client.mermaid.js` 顶层注册 chunk，工厂返回 `globalThis.mermaid`；chunk 名匹配 `^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$`。
- 真机：流式不闪图、settle 出图、错误回源码、缩放拖拽复位、离线可用。

## 偏差

- chunk 为一次性生成文件，未引入构建脚本；生成来源是 `mermaid@11.12.2 dist/mermaid.min.js`，版本与 MIT 许可写在文件头与 `vendor/mermaid.LICENSE`。
- UMD 原文放在 `__ModuleLoader__.load` 顶层而不是 factory 内：esbuild 尾部写 `globalThis.__esbuild_esm_mermaid_nm`，函数作用域内会取不到；顶层 classic script 的 `var` 才是全局属性。
- 测试用 `vm.runInThisContext` 模拟 classic script 执行 chunk；真实浏览器渲染未自动化，留给真机验收。
- 图初始缩放固定为 1，未按容器尺寸做 fit/居中；拖拽未限制边界、未实现双击复位；viewport 未加 `max-height`。均不影响基本交互，留真机反馈。
- `sanitizeMermaid` 对 `image`/`click` 用全文拒绝，正文含这些词也会降级；只删除整行 `%%{...}%%`，多行或行内 directive 不处理。
- 滚轮监听改为原生 `addEventListener(..., { passive: false })`；`render` 失败与 effect 清理都会删除 mermaid 遗留的 `d`/`i` 临时节点。
- 测试 270 tests / 269 pass / 0 fail / 1 skip；测试未渲染 React、未走宿主 `register`，由真机验收补。

## 评审卡

- 结论：可 review；两项阻塞（滚轮 passive、失败临时节点）已修，新增静态测试防回退。
- 看这三处：`plugins/dsh/client.js` 的 `MermaidFenceLayer`（viewport ref/原生 wheel/cleanup）、`plugins/dsh/client.mermaid.js` 顶部注册、`plugins/dsh/package.json` 的 `files`。
- 复现：`cd plugins/dsh; node test/run.mjs` → 270 tests / 269 pass / 1 skip。
- 没碰：未改 mermaid UMD 源码，未改 T0032，未跑真实浏览器。
- 建议：真机看流式源码→settle 出图、失败回源码、滚轮缩放不滚页、切换源码后拖拽正常。
- `code_review: skip`；`user_surface: true`；`change_kind: feature`。
