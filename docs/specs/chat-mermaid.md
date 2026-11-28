# 会话内 mermaid 图

回答：聊天里的 `mermaid` 围栏如何变成可缩放、可切换源码的图。

## 1. 注册

客户端在 `conversation.chat.markdown.fence` 注册一层：

| 字段 | 值 |
| --- | --- |
| `name` | `conversation.chat.markdown.fence` |
| `key` | `mermaid` |
| `id` | `dsh-hnflow/fence/mermaid` |

`plugins/dsh/client.js` 的 `apply()` 用 `ctx.slots.inject` 等 slot 就绪后
`ctx.slots.register`，注册失败不影响其它客户端功能。

## 2. 懒加载 chunk

- 文件：`plugins/dsh/client.mermaid.js`，随包发布；`package.json` 的 `files` 含该文件与 `vendor/`。
- 加载：首次 settle 到非流式 mermaid 围栏时 `require.async('./client.mermaid.js')`；同一客户端进程只加载一次。
- 内容：顶层 `window.__ModuleLoader__.load({id:'dsh-hnflow', chunk:'client.mermaid.js', factory:() => globalThis.mermaid})`，后接 `mermaid@11.12.2` UMD 原文。
- `id` 必须等于包名 `dsh-hnflow`；chunk 名匹配 `^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$`。
- 文件头与 `plugins/dsh/vendor/mermaid.LICENSE` 保留版本与 MIT 许可。

## 3. 渲染状态

| 状态 | 显示 |
| --- | --- |
| `streaming` 为真 | 源码块 |
| settle 且清洗通过、渲染成功 | SVG，默认“图”视图 |
| 清洗拒绝 / 加载失败 / 渲染失败 | 源码块 + 一行原因；“图”不可用 |

- 图与源码互斥；“源码”视图保留可选中复制的原始围栏内容。
- 失败不清空源码，不在图位置留空白。
- 同一消息多个 mermaid 围栏各自独立渲染；`render` 的 id 前缀 `dsh-mermaid-` 加自增序号。

## 4. 初始化参数

首次渲染前调用：

```js
mermaid.initialize({
  startOnLoad: false,
  securityLevel: "strict",
  maxTextSize: 20000,
  maxEdges: 500,
  theme: "default" | "dark"
});
```

主题按 `data-theme`、`colorMode`、`dark` class、`prefers-color-scheme` 依次判断；主题变化时重新初始化。

## 5. 清洗与拒绝

按顺序：

1. 删除整行 `%%{ ... }%%` 指令。
2. 去空白后为空 → 拒绝，原因“空图”。
3. 长度 > 20,000 → 拒绝，原因“图过大”。
4. 正文出现 `image` 或 `img` → 拒绝，原因“不支持外部图片”（会误伤含这些词的普通标签）。
5. 正文出现 `click` → 拒绝，原因“不支持 click 指令”。

拒绝后只显示源码与原因，不调用 mermaid。

## 6. 交互

- 滚轮缩放：原生 `wheel` 监听，`{ passive: false }`，范围 0.4–4；不滚动页面。
- 拖拽平移：指针在图上拖动；不限制边界。
- 复位：缩放回 1，偏移回 `{x:0,y:0}`。
- 初始缩放固定 1，不做容器自适应或居中；大图可能只显示左上区域。
- 渲染失败与组件卸载时删除 mermaid 遗留的 `d<renderId>`/`i<renderId>` 临时节点。

## 7. 边界

- 不提供源码编辑、导出、复制图片。
- 不加载外部图片、字体或脚本；`securityLevel: "strict"`。
- 不做 SVG 缓存、`ResizeObserver` 或插件级渲染队列；并发由 mermaid 自身的渲染队列串行化。
- 非 mermaid 围栏不经过这一层。

## 8. 验证

- `plugins/dsh/test/mermaid.test.js`：slot key/id、清洗规则、包字段、chunk 注册与工厂、原生 wheel 与失败清理的静态断言。
- `cd plugins/dsh; node test/run.mjs`。
- 真机：流式源码、settle 出图、错误回源码、滚轮不滚页、图/源码切换、拖拽与复位、断网重载。
