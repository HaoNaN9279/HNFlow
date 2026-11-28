---
topic: mermaid-diagrams
title: M18 会话内 mermaid 图
status: implemented
updated: 2026-11-28
related: [ADR-0020]
---
# M18 会话内 mermaid 图

M18 已实现。接口与当前行为见 [`docs/specs/chat-mermaid.md`](../specs/chat-mermaid.md)。

## 1. 目标与非目标

目标：聊天里的 `mermaid` 围栏在 settle 后变成可缩放、可切换源码的 SVG；流式阶段只显示源码。

非目标：源码编辑、导出、复制图片、外部图片/字体、自动高度。

## 2. 约束与已定决策

- 渲染层挂在宿主 `conversation.chat.markdown.fence`，`key` 为 `mermaid`（ADR-0020）。
- mermaid UMD 进同包懒加载 chunk，不进入主 bundle。
- `securityLevel: 'strict'`，清洗拒绝 `image`/`img`/`click` 与超 20k 的图。
- 失败、超限、加载失败都回源码，不留空白。

## 3. 方案与取舍

选插件客户端 slot 而非常驻会话或服务端渲染：图形随消息即时出现，不需要一次模型往返。代价是 chunk 体积约 2.75MB，首次渲染才加载。

图与源码互斥，默认图；用户可切源码。初始缩放固定 1，不做 fit/居中——宿主容器尺寸不可靠，fit 容易把图缩得过小。

## 4. 当前设计

- 渲染层：`plugins/dsh/client.js` 的 `MermaidFenceLayer`；原生 `wheel` 监听 `{ passive:false }`，缩放 0.4–4；指针拖拽、复位。
- chunk：`plugins/dsh/client.mermaid.js` 顶层 `__ModuleLoader__.load({id:'dsh-hnflow', chunk:'client.mermaid.js', factory:()=>globalThis.mermaid})`，后接 `mermaid@11.12.2` UMD 原文。
- 清洗：删整行 `%%{...}%%`；空、>20000 字、含 `image`/`img`、含 `click` 拒绝。
- 失败清理：删除 mermaid 遗留的 `d<renderId>`/`i<renderId>` 临时节点。
- core 规则与 `mermaid-diagrams` 技能约束“何时画、画多大”。

## 5. 未决问题

无。未做项已记录在 spec 与 T0035 契约：初始 fit/居中、平移边界、双击复位、`max-height`、SVG 缓存、`ResizeObserver`、真机交互验收。

## 6. 下一步与恢复入口

- 当前行为：[`chat-mermaid.md`](../specs/chat-mermaid.md)。
- 决策：[ADR-0020](../decisions/ADR-0020-mermaid-diagrams.md)。
- 实现：T0033 `3bf9d56`、T0034 `08262f3`、T0035 收尾。
