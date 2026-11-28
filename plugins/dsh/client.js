// HNFlow browser half, bundled with the capability surface.
//
// One module, two halves: the capability surface (agent picker, context
// inventory, model-layer settings and model seat) and the HNFlow surface
// (flow/run/inbox panels, session view, right tab and notice). They render
// into different slots and share the same routes.
//
// Both halves ride the ONE factory whose id equals the package name
// (`dsh-hnflow`): the Cordis Loader imports the module named after the package,
// so a factory registered under any other id is stored but never materialized.
// Splitting them under two ids silently drops whichever half does not match.

// Capability browser half for DeepSeek Harness.
//
// Shipped as a prebuilt client bundle: a factory registered on the module
// loader. Only React and react-dom (platform-seeded modules) are required, so
// no build step is involved.
//
// The picker occupies `conversation.input.left` — the compact control strip on
// the bottom-left of the composer — and opens its own menu above that strip.
// The menu is portalled to `document.body` and positioned from the trigger's
// viewport rect, so it is never clipped by the composer card.
//
// It renders only while the session runs the `capability` agent preset.
// Selecting an agent runs the mode's `/capability-agent <name>` command; the
// command log event is what the `capability` projection folds, so the choice
// survives a restart without any plugin-owned session event type.
function createCapabilityModule(require) {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const react = require("react");
    const reactDom = require("react-dom");
    const h = react.createElement;

    /** Services this client plugin consumes. */
    const inject = ["slots", "remote", "remote.commands", "remote.session", "sessions"];

    /**
     * Agent preset whose mode owns the HNFlow surfaces.
     *
     * The HNFlow half keys its session tab on the same id (`PRESET_ID`), so the
     * strip and the tab cannot drift apart.
     */
    const HNFLOW_PRESET = "hnflow";

    /**
     * The client context that owns the slot registration.
     *
     * Two Loader entries reference this package (the root UI row and the preset
     * row); the first one to mount owns the slot and later mounts are no-ops.
     */
    let owner = null;

    /** Menu ids stay unique per mounted picker (single React instance, no useId dependency). */
    let pickerSeq = 0;

    const styles = {
      root: { position: "relative", display: "inline-flex", alignItems: "center", maxWidth: "100%" },
      trigger: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        height: "28px",
        maxWidth: "200px",
        padding: "0 8px",
        borderRadius: "var(--dsw-radius-sm, 6px)",
        border: "none",
        background: "transparent",
        color: "var(--dsw-alias-label-secondary, inherit)",
        fontFamily: "inherit",
        fontSize: "13px",
        fontWeight: 500,
        lineHeight: "20px",
        whiteSpace: "nowrap",
        cursor: "pointer"
      },
      triggerOpen: { background: "var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.18))" },
      triggerDisabled: { opacity: 0.6, cursor: "default" },
      glyph: { flex: "none", fontSize: "10px", lineHeight: "1", opacity: 0.8 },
      label: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" },
      placeholder: { color: "var(--dsw-alias-label-tertiary, inherit)", fontWeight: 400 },
      caret: { flex: "none", fontSize: "9px", lineHeight: "1", opacity: 0.7 },
      menu: {
        display: "flex",
        flexDirection: "column",
        gap: "1px",
        boxSizing: "border-box",
        overflowY: "auto",
        overscrollBehavior: "contain",
        padding: "4px",
        borderRadius: "var(--dsw-radius-lg, 12px)",
        border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))",
        background: "var(--dsw-specific-menu, var(--dsw-specific-input-major, #1f1f1f))",
        backdropFilter: "blur(40px) saturate(150%)",
        WebkitBackdropFilter: "blur(40px) saturate(150%)",
        boxShadow: "var(--dsw-elevation-prominent, 0 8px 24px rgba(0,0,0,0.28))",
        zIndex: 1100
      },
      menuHeader: {
        display: "flex",
        flexDirection: "column",
        gap: "1px",
        padding: "5px 8px",
        marginBottom: "2px",
        borderBottom: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.18))"
      },
      menuTitle: {
        fontSize: "11px",
        fontWeight: 600,
        letterSpacing: "0.02em",
        color: "var(--dsw-alias-label-caption, inherit)"
      },
      menuHint: { fontSize: "11px", lineHeight: "15px", color: "var(--dsw-alias-label-tertiary, inherit)" },
      item: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        width: "100%",
        padding: "6px 8px",
        borderRadius: "var(--dsw-radius-sm, 6px)",
        border: "none",
        background: "transparent",
        color: "var(--dsw-alias-label-primary, inherit)",
        textAlign: "left",
        fontFamily: "inherit",
        fontSize: "13px",
        cursor: "pointer"
      },
      itemActive: { background: "var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.16))" },
      itemDisabled: { opacity: 0.45, cursor: "default" },
      check: {
        flex: "none",
        width: "14px",
        fontSize: "12px",
        lineHeight: "1",
        color: "var(--dsw-alias-state-business-primary, inherit)"
      },
      itemBody: { display: "flex", flexDirection: "column", gap: "1px", minWidth: 0, flex: "1 1 auto" },
      itemName: { fontWeight: 500, lineHeight: "18px" },
      itemGroup: {
        marginLeft: "6px",
        fontSize: "10px",
        fontWeight: 400,
        lineHeight: "14px",
        padding: "0 4px",
        borderRadius: "4px",
        color: "var(--dsw-alias-label-tertiary, inherit)",
        background: "var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.14))"
      },
      itemDesc: {
        fontSize: "11px",
        lineHeight: "15px",
        color: "var(--dsw-alias-label-caption, inherit)",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap"
      },
      empty: {
        padding: "6px 8px 8px",
        fontSize: "12px",
        color: "var(--dsw-alias-label-tertiary, inherit)"
      }
    };

    /**
     * Place the portal menu against the trigger: above it when there is room,
     * otherwise below, always inside the viewport.
     * @param {HTMLElement} trigger - the picker button.
     * @returns {{position: string, left: string, top?: string, bottom?: string, width: string, maxHeight: string}} fixed style.
     */
    function placeMenu(trigger) {
      const rect = trigger.getBoundingClientRect();
      const margin = 8;
      const gap = 8;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(320, Math.max(248, Math.round(rect.width) + 40));
      const left = Math.min(
        Math.max(margin, Math.round(rect.left) - 4),
        Math.max(margin, viewportWidth - width - margin)
      );
      const spaceAbove = Math.round(rect.top) - gap - margin;
      const spaceBelow = viewportHeight - Math.round(rect.bottom) - gap - margin;
      const upward = spaceAbove >= 180 || spaceAbove >= spaceBelow;
      const maxHeight = Math.max(120, Math.min(320, upward ? spaceAbove : spaceBelow));
      const style = {
        position: "fixed",
        left: left + "px",
        width: width + "px",
        maxHeight: maxHeight + "px"
      };
      if (upward) style.bottom = viewportHeight - Math.round(rect.top) + gap + "px";
      else style.top = Math.round(rect.bottom) + gap + "px";
      return style;
    }

    /** Exact Fetch route owned by the host core row. */
    const LAYERS_PATH = "/api/capability/models";
    /** Read-only roster route used before the first pre-step publishes one. */
    const ROSTER_PATH = "/api/capability/roster";
    /** Idempotent workspace initialisation route owned by the host core row. */
    const PREPARE_PATH = "/api/capability/prepare";

    /**
     * Make a window's workspace ready for the HNFlow mode.
     *
     * Switching the preset must not leave the composer waiting: the host
     * creates `.hnflow/stack.json` when needed and resolves the plan once, so
     * the roster, the model layers and the preview all read a warm plan.
     * @param {string} sessionId - session id from the slot.
     * @param {string} [hint] - workspace directory the window belongs to.
     * @returns {Promise<object>} readiness report; never rejects on a failed resolve.
     */
    async function prepareWorkspace(sessionId, hint) {
      const query = new URLSearchParams({ sessionId });
      if (typeof hint === "string" && hint.length > 0) query.set("cwd", hint);
      const response = await fetch(PREPARE_PATH + "?" + query.toString(), {
        credentials: "same-origin",
        cache: "no-store"
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.ready === undefined) {
        // The route is missing (older host) or answered an error envelope: stay
        // silent instead of claiming the workspace is unusable. The preview
        // still shows its own missing-plan error when that one is real.
        return { ready: null, cwd: hint || null, reason: "", warnings: [] };
      }
      return {
        ready: payload.ready === true,
        cwd: typeof payload.cwd === "string" ? payload.cwd : hint || null,
        project: typeof payload.project === "string" ? payload.project : "",
        created: payload.created === true,
        reason: typeof payload.reason === "string" ? payload.reason : "",
        warnings: Array.isArray(payload.warnings) ? payload.warnings : []
      };
    }

    /**
     * Read the roster for a session that has not published one yet.
     * @param {string} sessionId - session id from the slot.
     * @param {string} [hint] - workspace directory the window belongs to.
     * @returns {Promise<object | null>} roster payload or null.
     */
    async function readRoster(sessionId, hint) {
      const query = new URLSearchParams({ sessionId });
      if (typeof hint === "string" && hint.length > 0) query.set("cwd", hint);
      const response = await fetch(
        ROSTER_PATH + "?" + query.toString(),
        { credentials: "same-origin", cache: "no-store" }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok === false) return null;
      return payload.roster ?? null;
    }

    /**
     * Read the model-layer document from the host route.
     * @returns {Promise<{layers: object[], default: string | null, warnings?: string[], catalog?: object}>} payload.
     */
    async function readLayerConfig() {
      const response = await fetch(LAYERS_PATH, { credentials: "same-origin", cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
      }
      return payload;
    }

    /**
     * Write a model-layer document through the host route.
     * @param {{bindings: object, custom: object[], default: string | null}} document - proposed bindings.
     * @returns {Promise<object>} payload.
     */
    async function writeLayerConfig(document) {
      const response = await fetch(LAYERS_PATH, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(document)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok === false) {
        const detail = payload.message ?? ((payload.warnings ?? []).join("; ") || `HTTP ${response.status}`);
        throw new Error(detail);
      }
      return payload;
    }

    /**
     * Derive the active layer from a session's model projection.
     *
     * Several default layers can share one route (all four default to
     * `deepseek-flash`), so a preferred id breaks the tie without hiding the
     * route-based fallback.

     * @param {object[]} layers - configured layers.
     * @param {object | undefined} selection - `{provider, model, reasoningEffort?}`.
     * @param {string | null} [preferredId] - layer to prefer when several match.
     * @returns {object | undefined} matching layer.
     */
    function activeLayer(layers, selection, preferredId = null) {
      if (!selection || typeof selection !== "object") return undefined;
      const matches = layers.filter(
        (layer) =>
          layer.bound !== false &&
          typeof layer.provider === "string" &&
          typeof layer.model === "string" &&
          layer.provider === selection.provider &&
          layer.model === selection.model &&
          (layer.reasoningEffort === undefined || layer.reasoningEffort === selection.reasoningEffort)
      );
      return matches.find((layer) => layer.id === preferredId) ?? matches[0];
    }


    /**
     * Settings page for model layers.
     * @param {{ctx?: object}} props - settings section props.
     * @returns {object} react element.
     */
    function LayerSettings(props) {
      const [layers, setLayers] = react.useState([]);
      const [defaultId, setDefaultId] = react.useState(null);
      const [draft, setDraft] = react.useState(null);
      const [busy, setBusy] = react.useState(false);
      const [message, setMessage] = react.useState(null);
      const [error, setError] = react.useState(null);
      const [catalog, setCatalog] = react.useState(null);

      const load = react.useCallback(async () => {
        try {
          const payload = await readLayerConfig();
          setLayers(Array.isArray(payload.layers) ? payload.layers : []);
          setDefaultId(typeof payload.default === "string" ? payload.default : null);
          setCatalog(payload.catalog ?? null);
          setError(null);
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      }, []);

      react.useEffect(() => {
        void load();
      }, [load]);

      const toCustom = (layer) => ({
        id: layer.id,
        label: layer.label,
        description: layer.description ?? "",
        provider: layer.provider,
        model: layer.model,
        ...(layer.reasoningEffort ? { reasoningEffort: layer.reasoningEffort } : {})
      });

      const snapshot = (overrideId = null) => {
        const custom = [];
        for (const layer of layers) {
          if (overrideId !== null && layer.id === overrideId) continue;
          if (layer.custom) custom.push(toCustom(layer));
        }
        return { custom };
      };

      const publish = async (nextCustom, nextDefault) => {
        setBusy(true);
        setMessage(null);
        setError(null);
        try {
          // Platform bindings stay owned by `.capability/models.json`; omitting
          // `bindings` asks the service to keep only explicit local overrides.
          const payload = await writeLayerConfig({
            custom: nextCustom,
            default: nextDefault
          });
          setLayers(Array.isArray(payload.layers) ? payload.layers : []);
          setDefaultId(typeof payload.default === "string" ? payload.default : null);
          setMessage("已保存");
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        } finally {
          setBusy(false);
        }
      };

      const defaultFor = (custom, candidate) => {
        if (candidate === null) return null;
        // Undefined asks the service to keep the explicit local default (if
        // any) instead of pinning the project default into the local config.
        return custom.some((layer) => layer.id === candidate) ? candidate : undefined;
      };

      const save = async () => {
        if (draft === null || !draft.custom) return;
        const originalId = draft._originalId ?? draft.id;
        const { custom } = snapshot(originalId);
        if (!draft.id) {
          setError("自定义层需要 id");
          return;
        }
        custom.push(toCustom(draft));
        const nextDefault = defaultId === originalId ? draft.id : defaultId;
        await publish(custom, defaultFor(custom, nextDefault));
        setDraft(null);
      };

      const removeCustom = async (layer) => {
        const { custom } = snapshot(layer.id);
        await publish(custom, defaultFor(custom, defaultId === layer.id ? null : defaultId));
      };

      const makeDefault = async (layer) => {
        if (layer.bound === false || !layer.custom) return;
        const { custom } = snapshot();
        await publish(custom, defaultFor(custom, defaultId === layer.id ? null : layer.id));
      };

      const resetDefault = async () => {
        const { custom } = snapshot();
        await publish(custom, null);
      };

      const field = (key, placeholder, value, onInput, type = "text") =>
        h("input", {
          type,
          value: value ?? "",
          placeholder,
          onChange: (event) => onInput(event.target.value),
          style: {
            boxSizing: "border-box",
            width: "100%",
            padding: "7px 9px",
            borderRadius: "var(--dsw-radius-sm, 6px)",
            border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))",
            background: "transparent",
            color: "inherit",
            fontFamily: "inherit",
            fontSize: "13px"
          }
        });

      const rowStyle = {
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "8px 0",
        borderBottom: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.14))"
      };

      const routeOf = (layer) => layer.bound === false
        ? "未绑定本机模型"
        : `${layer.provider}/${layer.model}${layer.reasoningEffort ? " · " + layer.reasoningEffort : ""}`;
      const customDefault = layers.some((layer) => layer.custom && layer.id === defaultId);

      return h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "14px", padding: "4px 0 20px" } },
        h("div", { style: { fontSize: "13px", color: "var(--dsw-alias-label-tertiary, inherit)", lineHeight: "19px" } },
          "四个平台层由项目 .capability/models.json 提供，此处只读显示，默认层也由项目配置决定。本页只管理仅 DSH 可用的自定义层；能力组只写 model: <layer>。"),
        error ? h("div", { style: { color: "var(--dsw-alias-state-error-primary, #d33)", fontSize: "12px" } }, error) : null,
        message ? h("div", { style: { color: "var(--dsw-alias-state-success-primary, #2a7)", fontSize: "12px" } }, message) : null,
        catalog && !catalog.error
          ? h("div", { style: { fontSize: "12px", color: "var(--dsw-alias-label-tertiary, inherit)" } },
              `路由检测：${(catalog.available ?? []).length} 可用，${(catalog.unroutable ?? []).length} 不可用` +
                ((catalog.unroutable ?? []).length === 0
                  ? ""
                  : " · " + (catalog.unroutable ?? []).map((layer) => `${layer.id}: ${layer.reason}`).join("; ")))
          : null,
        layers.length === 0
          ? h("div", { style: { fontSize: "13px", color: "var(--dsw-alias-label-tertiary, inherit)" } }, "模型层目录不可用（检查 hnflow-stack 安装与版本）。")
          : h("div", null, layers.map((layer) => {
              const readOnly = !layer.custom;
              return h("div", {
                key: layer.id,
                style: readOnly
                  ? Object.assign({}, rowStyle, { opacity: 0.55 })
                  : rowStyle
              },
                h("button", {
                  type: "button",
                  title: readOnly
                    ? "平台层默认由项目配置决定"
                    : layer.bound === false ? "未绑定，不能设为默认层" : "设为默认层",
                  disabled: readOnly || layer.bound === false || busy,
                  onClick: () => void makeDefault(layer),
                  style: {
                    flex: "none",
                    width: "20px",
                    height: "20px",
                    borderRadius: "50%",
                    border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.4))",
                    background: defaultId === layer.id ? "var(--dsw-alias-state-business-primary, #4a7)" : "transparent",
                    color: "transparent",
                    cursor: readOnly || layer.bound === false ? "default" : "pointer"
                  }
                }, "•"),
                h("div", { style: { display: "flex", flexDirection: "column", minWidth: 0, flex: "1 1 auto" } },
                  h("span", { style: { fontSize: "13px", fontWeight: 500 } },
                    `${layer.label} (${layer.id})${layer.custom ? " · 自定义" : " · 平台"}`),
                  h("span", { style: { fontSize: "11px", color: "var(--dsw-alias-label-tertiary, inherit)" } },
                    `${routeOf(layer)}${defaultId === layer.id ? " · 默认" : ""}`)
                ),
                readOnly
                  ? h("span", { style: { flex: "none", fontSize: "11px", color: "var(--dsw-alias-label-tertiary, inherit)" } }, "项目配置")
                  : h(react.Fragment, null,
                      h("button", { type: "button", onClick: () => setDraft({ ...layer, _originalId: layer.id }), style: smallButton }, "编辑"),
                      h("button", { type: "button", disabled: busy, onClick: () => void removeCustom(layer), style: smallButton }, "删除")
                    )
              );
            })),
        h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
          h("button", {
            type: "button",
            onClick: () => setDraft({ id: "", label: "", description: "", provider: "", model: "", reasoningEffort: "", custom: true }),
            style: primaryButton
          }, "新增自定义层（仅 DSH）"),
          customDefault
            ? h("button", { type: "button", disabled: busy, onClick: () => void resetDefault(), style: smallButton }, "恢复项目默认层")
            : null,
          h("button", { type: "button", onClick: () => void load(), style: smallButton }, "检测路由 / 重新读取")
        ),
        draft === null
          ? null
          : h("div", { style: { display: "flex", flexDirection: "column", gap: "8px", padding: "12px", borderRadius: "var(--dsw-radius-md, 10px)", border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.2))" } },
              h("div", { style: { fontSize: "12px", fontWeight: 600 } },
                draft.custom ? "自定义层（仅 DSH）" : `平台层绑定：${draft.id}`),
              draft.custom
                ? h(react.Fragment, null,
                    field("id", "id（小写 kebab，如 my-fast）", draft.id, (value) => setDraft({ ...draft, id: value })),
                    field("label", "显示名", draft.label, (value) => setDraft({ ...draft, label: value })),
                    field("description", "说明（可选）", draft.description, (value) => setDraft({ ...draft, description: value })))
                : h("div", { style: { fontSize: "11px", color: "var(--dsw-alias-label-tertiary, inherit)" } },
                    `${draft.label} · 平台层 id 与名称不可修改`),
              field("provider", "provider（如 deepseek-account）", draft.provider, (value) => setDraft({ ...draft, provider: value })),
              field("model", "model（如 deepseek-flash）", draft.model, (value) => setDraft({ ...draft, model: value })),
              field("reasoningEffort", "reasoningEffort（可选）", draft.reasoningEffort, (value) => setDraft({ ...draft, reasoningEffort: value })),
              h("div", { style: { display: "flex", gap: "8px" } },
                h("button", { type: "button", disabled: busy, onClick: () => void save(), style: primaryButton }, busy ? "保存中…" : "保存"),
                h("button", { type: "button", disabled: busy, onClick: () => setDraft(null), style: smallButton }, "取消")
              )
            )
      );
    }

    /**
     * Opt-in replacement for the composer model seat.
     *
     * Only registered when `modelSelector: replace` is configured. For
     * Capability sessions it lists layers; for other modes it falls back to the
     * live native catalog so replacing the seat never removes model choice.
     * @param {{useProjection: Function, available: boolean, directory: object, load: Function, select: Function}} props - slot props.
     * @returns {object | null} react element or null for addressed subagents.
     */
    function ModelSeat(props) {
      const preset = props.useProjection("agentPreset");
      const subscribe = react.useCallback(
        (callback) => (props.directory ? props.directory.subscribe(callback) : () => {}),
        [props.directory]
      );
      const getSnapshot = react.useCallback(
        () => (props.directory ? props.directory.getSnapshot() : null),
        [props.directory]
      );
      const snapshot = react.useSyncExternalStore(subscribe, getSnapshot);
      const [layers, setLayers] = react.useState([]);
      const [defaultLayerId, setDefaultLayerId] = react.useState(null);
      const [selectedLayerId, setSelectedLayerId] = react.useState(null);
      const [open, setOpen] = react.useState(false);
      const [busy, setBusy] = react.useState(false);
      const [active, setActive] = react.useState(0);
      const [pos, setPos] = react.useState(null);
      const triggerRef = react.useRef(null);
      const menuRef = react.useRef(null);
      const idRef = react.useRef(null);
      const restoreFocus = react.useRef(false);

      if (idRef.current === null) {
        pickerSeq += 1;
        idRef.current = "capability-model-menu-" + pickerSeq;
      }

      const isCapability = preset === "hnflow";
      const current = snapshot && snapshot.current ? snapshot.current : null;
      const groups = snapshot && Array.isArray(snapshot.groups) ? snapshot.groups : [];
      const storageKey = typeof props.sessionId === "string" && props.sessionId.length > 0
        ? `capability:selected-layer:${props.sessionId}`
        : null;
      const remembered = layers.find((entry) => entry.id === selectedLayerId && entry.bound !== false);
      const rememberedMatches = remembered !== undefined &&
        current !== null &&
        remembered.provider === current.provider &&
        remembered.model === current.model &&
        (remembered.reasoningEffort ?? "") === (current.reasoningEffort ?? "");
      const layer = isCapability
        ? (rememberedMatches ? remembered : activeLayer(layers, current, defaultLayerId))
        : undefined;

      const remember = react.useCallback((id) => {
        setSelectedLayerId(id);
        if (storageKey === null) return;
        try {
          if (id === null) window.sessionStorage.removeItem(storageKey);
          else window.sessionStorage.setItem(storageKey, id);
        } catch {
          // Storage can be unavailable in hardened browser contexts.
        }
      }, [storageKey]);

      react.useEffect(() => {
        if (!isCapability || storageKey === null) {
          setSelectedLayerId(null);
          return;
        }
        try {
          setSelectedLayerId(window.sessionStorage.getItem(storageKey));
        } catch {
          setSelectedLayerId(null);
        }
      }, [isCapability, storageKey]);

      react.useEffect(() => {
        if (!props.available) return;
        props.load?.();
        if (!isCapability) return;
        let alive = true;
        readLayerConfig()
          .then((payload) => {
            if (!alive) return;
            setLayers(Array.isArray(payload.layers) ? payload.layers : []);
            setDefaultLayerId(typeof payload.default === "string" ? payload.default : null);
          })
          .catch(() => {
            if (alive) setLayers([]);
          });
        return () => {
          alive = false;
        };
      }, [props.available, isCapability, props.load]);

      const measure = react.useCallback(() => {
        if (triggerRef.current) setPos(placeMenu(triggerRef.current));
      }, []);

      react.useEffect(() => {
        if (!open) {
          setPos(null);
          return undefined;
        }
        measure();
        const onViewportChange = () => measure();
        window.addEventListener("resize", onViewportChange);
        window.addEventListener("scroll", onViewportChange, true);
        return () => {
          window.removeEventListener("resize", onViewportChange);
          window.removeEventListener("scroll", onViewportChange, true);
        };
      }, [open, measure]);

      react.useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
          const target = event.target;
          if (!(target instanceof Node)) return;
          if (menuRef.current && menuRef.current.contains(target)) return;
          if (triggerRef.current && triggerRef.current.contains(target)) return;
          setOpen(false);
        };
        const onKey = (event) => {
          if (event.key !== "Escape") return;
          setOpen(false);
          triggerRef.current?.focus?.();
        };
        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("keydown", onKey);
        return () => {
          document.removeEventListener("mousedown", onPointerDown);
          document.removeEventListener("keydown", onKey);
        };
      }, [open]);

      react.useEffect(() => {
        if (busy) {
          setOpen(false);
          return;
        }
        if (!restoreFocus.current) return;
        restoreFocus.current = false;
        triggerRef.current?.focus?.();
      }, [busy]);

      if (!props.available) return null;

      const nativeNames = new Map();
      for (const group of groups) {
        for (const model of group.models ?? []) nativeNames.set(`${group.id}/${model.id}`, model.name);
      }
      const nativeOptions = groups.flatMap((group) =>
        (group.models ?? []).map((model) => ({
          key: `${group.id}/${model.id}`,
          label: model.name,
          detail: isCapability ? `跟随 DSH · ${group.name}` : group.name,
          selected: layer === undefined && current !== null && current.provider === group.id && current.model === model.id,
          selection: { provider: group.id, model: model.id }
        }))
      );
      const layerOptions = layers.map((entry) => ({
        key: entry.id,
        layerId: entry.id,
        label: entry.label,
        detail: entry.bound === false
          ? "未绑定本机模型"
          : `${entry.provider}/${entry.model}${entry.reasoningEffort ? " · " + entry.reasoningEffort : ""}`,
        selected: layer !== undefined && layer.id === entry.id,
        disabled: entry.bound === false,
        selection: entry.bound === false
          ? undefined
          : {
              provider: entry.provider,
              model: entry.model,
              ...(entry.reasoningEffort === undefined ? {} : { reasoningEffort: entry.reasoningEffort })
            }
      }));
      const options = isCapability ? layerOptions.concat(nativeOptions) : nativeOptions;
      const nativeName = current ? nativeNames.get(`${current.provider}/${current.model}`) : undefined;
      const label = isCapability
        ? layer?.label ?? nativeName ?? (current ? "未映射" : "模型层")
        : nativeName ?? current?.model ?? "选择模型";

      const choose = async (option) => {
        if (busy || option.selected || option.disabled) {
          setOpen(false);
          return;
        }
        restoreFocus.current = true;
        setBusy(true);
        try {
          if (option.layerId && typeof props.selectLayer === "function") {
            // Apply by layer id instead of provider/model: the four default
            // layers can share one route, so only the command can tell them
            // apart.
            const result = await props.selectLayer(option.layerId);
            if (result && result.ok === false) {
              throw new Error(`${result.error?.code ?? "layer-unavailable"}: ${result.error?.message ?? ""}`);
            }
            remember(option.layerId);
          } else {
            const result = await props.select(option.selection);
            if (result && result.ok === false) {
              throw new Error(`${result.error?.code ?? "model-unavailable"}: ${result.error?.message ?? ""}`);
            }
            remember(null);
          }
        } catch (failure) {
          console.warn("[capability] model selection failed", failure);
        } finally {
          setBusy(false);
        }
      };

      const onKeyDown = (event) => {
        if (!open || options.length === 0) return;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setActive((index) => (index + 1) % options.length);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          setActive((index) => (index - 1 + options.length) % options.length);
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          const option = options[active];
          if (option !== undefined) void choose(option);
        }
      };

      const trigger = h(
        "button",
        {
          type: "button",
          ref: triggerRef,
          style: open
            ? Object.assign({}, styles.trigger, styles.triggerOpen)
            : busy
              ? Object.assign({}, styles.trigger, styles.triggerDisabled)
              : styles.trigger,
          title: isCapability ? `模型层：${label}` : `模型：${label}`,
          "aria-haspopup": "menu",
          "aria-expanded": open,
          "aria-controls": open ? idRef.current : undefined,
          "aria-label": label,
          "aria-busy": busy,
          disabled: busy,
          onClick: () => {
            if (open) {
              setOpen(false);
              return;
            }
            measure();
            setOpen(true);
          }
        },
        h("span", { style: styles.glyph, "aria-hidden": true }, "◇"),
        h("span", { style: styles.label }, busy ? "切换中…" : label),
        h("span", { style: styles.caret, "aria-hidden": true }, "▾")
      );

      const menu =
        open && pos !== null
          ? reactDom.createPortal(
              h(
                "div",
                {
                  ref: menuRef,
                  id: idRef.current,
                  role: "menu",
                  "aria-label": isCapability ? "模型层" : "模型",
                  style: Object.assign({}, styles.menu, pos)
                },
                h(
                  "div",
                  { style: styles.menuHeader },
                  h("span", { style: styles.menuTitle }, isCapability ? "模型层" : "模型"),
                  h("span", { style: styles.menuHint }, isCapability ? "用户级路由；不改变权限或工具" : "跟随 DSH 模型目录")
                ),
                options.length === 0
                  ? h("span", { style: styles.empty }, isCapability ? "未配置模型层" : "没有可用模型")
                  : options.map((option, index) =>
                      h(
                        "button",
                        {
                          key: option.key,
                          type: "button",
                          role: "menuitemradio",
                          "aria-checked": option.selected,
                          "aria-disabled": option.disabled === true,
                          tabIndex: -1,
                          style: Object.assign(
                            {},
                            styles.item,
                            option.disabled ? { opacity: 0.5, cursor: "default" } : {},
                            index === active ? styles.itemActive : {}
                          ),
                          onMouseEnter: () => setActive(index),
                          onClick: () => void choose(option)
                        },
                        h("span", { style: styles.check, "aria-hidden": true }, option.selected ? "✓" : ""),
                        h(
                          "span",
                          { style: styles.itemBody },
                          h("span", { style: styles.itemName }, option.label),
                          h("span", { style: styles.itemDesc }, option.detail)
                        )
                      )
                    )
              ),
              document.body
            )
          : null;

      return h(
        react.Fragment,
        null,
        h("div", { style: styles.root, onKeyDown }, trigger),
        menu
      );
    }

    const smallButton = {
      flex: "none",
      padding: "5px 9px",
      borderRadius: "var(--dsw-radius-sm, 6px)",
      border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))",
      background: "transparent",
      color: "var(--dsw-alias-label-secondary, inherit)",
      fontFamily: "inherit",
      fontSize: "12px",
      cursor: "pointer"
    };
    const primaryButton = Object.assign({}, smallButton, {
      background: "var(--dsw-alias-state-business-primary, #3a6df0)",
      borderColor: "transparent",
      color: "#fff"
    });

    /**
     * Bottom-left agent menu for the HNFlow mode.
     * @param {{useProjection: Function, onSelect: (name: string) => Promise<void>}} props - slot props.
     * @returns {object | null} react element or null outside the mode.
     */
    function AgentPicker(props) {
      const state = props.useProjection("capability");
      const preset = props.useProjection("agentPreset");
      const [fallback, setFallback] = react.useState(null);
      const [open, setOpen] = react.useState(false);
      const [busy, setBusy] = react.useState(false);
      const [active, setActive] = react.useState(0);
      const [pos, setPos] = react.useState(null);
      const [attempt, setAttempt] = react.useState(0);
      const rootRef = react.useRef(null);
      const triggerRef = react.useRef(null);
      const menuRef = react.useRef(null);
      const idRef = react.useRef(null);
      const restoreFocus = react.useRef(false);
      const sessionId = typeof props.sessionId === "string" ? props.sessionId : "";

      if (idRef.current === null) {
        pickerSeq += 1;
        idRef.current = "capability-agent-menu-" + pickerSeq;
      }

      const projectionRoster = state && Array.isArray(state.agents) ? state.agents : [];
      const sessionsSnapshot = useOptionalSnapshot(props.useSessions);
      const workspacesSnapshot = useOptionalSnapshot(props.useWorkspaces);
      const projectedCwd = inventoryCwdHint(sessionsSnapshot, workspacesSnapshot, sessionId);
      const cwdHint = projectedCwd.length > 0
        ? projectedCwd
        : sessionCwdHint(props.sessionsService, sessionId);

      // A blank session has no stored roster yet: the on-disk format forbids
      // any surface event before the first system/message, so the host serves
      // the pre-turn roster through a read-only route instead. A session that
      // was just switched to the mode has no resolved plan either, so the
      // window's workspace is initialised first and the roster read second.
      react.useEffect(() => {
        if (preset !== "hnflow" || sessionId.length === 0 || projectionRoster.length > 0) {
          setFallback(null);
          return undefined;
        }
        let cancelled = false;
        prepareWorkspace(sessionId, cwdHint)
          .catch(() => null)
          .then((report) => (cancelled ? null : readRoster(sessionId, cwdHint)))
          .then((next) => {
            if (!cancelled) setFallback(next);
          })
          .catch(() => {
            if (!cancelled) setFallback(null);
          });
        return () => {
          cancelled = true;
        };
      }, [preset, sessionId, projectionRoster.length, cwdHint, attempt]);

      const roster = projectionRoster.length > 0
        ? projectionRoster
        : fallback && Array.isArray(fallback.agents)
          ? fallback.agents
          : [];
      // subagent-only definitions stay in the roster but not in the persona menu.
      const agents = roster.filter((agent) => agent && agent.mode !== "subagent");
      const canonical = (name) => {
        if (typeof name !== "string" || name.length === 0) return null;
        const found = agents.find((agent) => agent.name.toLowerCase() === name.toLowerCase());
        return found === undefined ? null : found.name;
      };
      const selected =
        canonical(state && state.selected) ??
        canonical(fallback && fallback.defaultSelected);
      // The picker is part of the mode, not of the roster: a workspace whose
      // plan is still missing must show the control (with a retry) instead of
      // silently deleting it from the composer.
      const visible = preset === HNFLOW_PRESET;
      const empty = agents.length === 0;

      const measure = react.useCallback(() => {
        const trigger = triggerRef.current;
        if (!trigger) return;
        setPos(placeMenu(trigger));
      }, []);

      // Keep the highlighted row on the current persona whenever the menu opens.
      react.useEffect(() => {
        if (!open) return;
        const index = selected === null ? 0 : agents.findIndex((agent) => agent.name === selected);
        setActive(index < 0 ? 0 : index);
      }, [open, selected, agents.length]);

      // Follow the trigger while the composer or the window changes size.
      react.useLayoutEffect(() => {
        if (!open) {
          setPos(null);
          return undefined;
        }
        measure();
        const onViewportChange = () => measure();
        window.addEventListener("resize", onViewportChange);
        window.addEventListener("scroll", onViewportChange, true);
        return () => {
          window.removeEventListener("resize", onViewportChange);
          window.removeEventListener("scroll", onViewportChange, true);
        };
      }, [open, measure]);

      // Outside click / Escape closes the menu (the portal is outside the root).
      react.useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
          const target = event.target;
          if (!(target instanceof Node)) return;
          const root = rootRef.current;
          const menu = menuRef.current;
          if (root && root.contains(target)) return;
          if (menu && menu.contains(target)) return;
          setOpen(false);
        };
        const onDocumentKeyDown = (event) => {
          if (event.key !== "Escape") return;
          setOpen(false);
          const trigger = triggerRef.current;
          if (trigger && typeof trigger.focus === "function") trigger.focus();
        };
        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("keydown", onDocumentKeyDown);
        return () => {
          document.removeEventListener("mousedown", onPointerDown);
          document.removeEventListener("keydown", onDocumentKeyDown);
        };
      }, [open]);

      // A selection closes the menu; the trigger keeps the pending state until
      // the host acknowledges the command, then takes focus back.
      react.useEffect(() => {
        if (busy) {
          setOpen(false);
          return;
        }
        if (!restoreFocus.current) return;
        restoreFocus.current = false;
        const trigger = triggerRef.current;
        if (trigger && typeof trigger.focus === "function") trigger.focus();
      }, [busy]);

      if (!visible) return null;

      const choose = async (name) => {
        if (busy || name === selected) {
          setOpen(false);
          return;
        }
        restoreFocus.current = true;
        setBusy(true);
        try {
          await props.onSelect(name);
        } catch (error) {
          console.warn("[capability] agent selection failed", error);
        } finally {
          setBusy(false);
        }
      };

      const onKeyDown = (event) => {
        if (!open || agents.length === 0) return;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setActive((index) => (index + 1) % agents.length);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          setActive((index) => (index - 1 + agents.length) % agents.length);
        } else if (event.key === "Home") {
          event.preventDefault();
          setActive(0);
        } else if (event.key === "End") {
          event.preventDefault();
          setActive(agents.length - 1);
        } else if (event.key === "Enter" || event.key === " ") {
          const agent = agents[active];
          if (agent === undefined) return;
          event.preventDefault();
          void choose(agent.name);
        }
      };

      const label = selected === null ? "选择 Agent" : selected;

      const trigger = h(
        "button",
        {
          type: "button",
          ref: triggerRef,
          style: open
            ? Object.assign({}, styles.trigger, styles.triggerOpen)
            : busy
              ? Object.assign({}, styles.trigger, styles.triggerDisabled)
              : styles.trigger,
          title:
            empty
              ? "HNFlow Agent：工作区计划尚未就绪，点击重试"
              : selected === null
                ? "HNFlow Agent：未选择人设，点击选择"
                : `HNFlow Agent：${selected}（本会话人设）`,
          "aria-haspopup": "menu",
          "aria-expanded": open,
          "aria-controls": open ? idRef.current : undefined,
          "aria-label": `HNFlow Agent：${label}`,
          "aria-busy": busy,
          disabled: busy,
          onClick: () => {
            if (open) {
              setOpen(false);
              return;
            }
            if (empty) {
              // No roster yet: re-run the prepare/roster pair instead of
              // opening an empty menu.
              setAttempt((count) => count + 1);
              return;
            }
            measure();
            setOpen(true);
          }
        },
        h("span", { style: styles.glyph, "aria-hidden": true }, "◆"),
        h(
          "span",
          { style: selected === null ? Object.assign({}, styles.label, styles.placeholder) : styles.label },
          busy ? "切换中…" : label
        ),
        h("span", { style: styles.caret, "aria-hidden": true }, "▾")
      );

      const menu =
        open && pos !== null && agents.length > 0
          ? reactDom.createPortal(
              h(
                "div",
                {
                  ref: menuRef,
                  id: idRef.current,
                  role: "menu",
                  "aria-label": "HNFlow Agent",
                  style: Object.assign({}, styles.menu, pos)
                },
                h(
                  "div",
                  { style: styles.menuHeader },
                  h("span", { style: styles.menuTitle }, "Agent"),
                  h("span", { style: styles.menuHint }, "Core + 当前工作区能力组的并集；切换只影响本会话人设")
                ),
                agents.map((agent, index) =>
                  h(
                    "button",
                    {
                      key: agent.name,
                      type: "button",
                      role: "menuitemradio",
                      "aria-checked": agent.name === selected,
                      tabIndex: -1,
                      style: index === active ? Object.assign({}, styles.item, styles.itemActive) : styles.item,
                      onMouseEnter: () => setActive(index),
                      onClick: () => void choose(agent.name)
                    },
                    h("span", { style: styles.check, "aria-hidden": true }, agent.name === selected ? "✓" : ""),
                    h(
                      "span",
                      { style: styles.itemBody },
                      h(
                        "span",
                        { style: styles.itemName },
                        agent.name,
                        agent.group ? h("span", { style: styles.itemGroup }, agent.group) : null
                      ),
                      agent.description ? h("span", { style: styles.itemDesc }, agent.description) : null
                    )
                  )
                )
              ),
              document.body
            )
          : null;

      return h(
        react.Fragment,
        null,
        h(
          "div",
          {
            ref: rootRef,
            style: styles.root,
            "data-capability-agent-picker": selected === null ? "" : selected,
            onKeyDown
          },
          trigger
        ),
        menu
      );
    }

/** Fetch route that lists what the current session loads. */
const INVENTORY_PATH = "/api/capability/inventory";
/** Fetch route that returns one inventory entry's full text. */
const INVENTORY_TEXT_PATH = "/api/capability/inventory/text";

/** Status glyphs shared with `hnflow-stack preview`. */
const INVENTORY_STATUS = {
  injected: { mark: "+", label: "已注入" },
  indexed: { mark: "~", label: "仅索引" },
  omitted: { mark: "!", label: "超预算" },
  skipped: { mark: "-", label: "未加载" },
  active: { mark: "*", label: "生效" }
};

/**
 * Read a slot snapshot hook without letting an absent hook break the panel.
 *
 * The composer slot always hands us `useSessions` and `useWorkspaces`; a plain
 * unit test or an older host may not, so the call is defensive. The hook is
 * called in the same order on every render of this component.
 * @param {Function | undefined} hook - snapshot selector hook.
 * @returns {any} the snapshot, or null.
 */
function useOptionalSnapshot(hook) {
  if (typeof hook !== "function") return null;
  try {
    return hook((snapshot) => snapshot);
  } catch {
    return null;
  }
}

/**
 * Collect the session summaries out of a sessions snapshot.
 *
 * The client keeps the list as `{phase, ids, byId}`; older or plain fixtures
 * hand back an array, `.items` or `.sessions`. All three shapes are accepted.
 * @param {any} snapshot - sessions snapshot.
 * @returns {Array<object>} summaries.
 */
function sessionSummaries(snapshot) {
  if (snapshot === null || typeof snapshot !== "object") return [];
  if (Array.isArray(snapshot)) return snapshot;
  const items = snapshot.items ?? snapshot.sessions;
  if (Array.isArray(items)) return items;
  if (Array.isArray(snapshot.ids) && snapshot.byId !== null && typeof snapshot.byId === "object") {
    return snapshot.ids.map((id) => snapshot.byId[id]).filter((entry) => entry !== undefined);
  }
  const table = snapshot.byId;
  return table !== null && typeof table === "object" ? Object.values(table) : [];
}

/**
 * Collect the workspace records out of a workspaces snapshot.
 *
 * The client exposes `{phase, items, archivedSessionIds}`; each item carries
 * `workspaceId`, `path` and `sessionIds`. Array, `.workspaces` and `.byId`
 * fixtures are accepted too.
 * @param {any} snapshot - workspaces snapshot.
 * @returns {Array<object>} workspaces.
 */
function workspaceRecords(snapshot) {
  if (snapshot === null || typeof snapshot !== "object") return [];
  if (Array.isArray(snapshot)) return snapshot;
  const items = snapshot.items ?? snapshot.workspaces;
  if (Array.isArray(items)) return items;
  const table = snapshot.byId;
  return table !== null && typeof table === "object" ? Object.values(table) : [];
}

/**
 * Pick the directory a brand-new window belongs to.
 *
 * A window that has not sent a prompt yet has no host session, so the server
 * cannot know its workspace. The client does: a blank session summary carries
 * `cwd`, and the workspace record lists the path of every workspace that owns
 * the session. Only values the client can actually observe are used; when none
 * exists the server keeps its own fallbacks.
 * @param {any} sessions - sessions snapshot.
 * @param {any} workspaces - workspaces snapshot.
 * @param {string} sessionId - window session id.
 * @returns {string} absolute directory, or an empty string.
 */
function inventoryCwdHint(sessions, workspaces, sessionId) {
  if (typeof sessionId !== "string" || sessionId.length === 0) return "";
  for (const entry of sessionSummaries(sessions)) {
    if (entry === null || typeof entry !== "object") continue;
    const id = typeof entry.sessionId === "string" ? entry.sessionId : entry.id;
    if (id !== sessionId) continue;
    if (typeof entry.cwd === "string" && entry.cwd.length > 0) return entry.cwd;
    const projected = entry.projectionValues?.workingDirectory;
    if (typeof projected === "string" && projected.length > 0) return projected;
  }
  const records = workspaceRecords(workspaces);
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    const owned = Array.isArray(record.sessionIds) && record.sessionIds.includes(sessionId);
    if (owned && typeof record.path === "string" && record.path.length > 0) return record.path;
  }
  return "";
}

/**
 * Workspace directory of one session, read from the live session service.
 *
 * The composer slot hands only `sessionId` to a left-strip control, so the
 * snapshot hooks the panel accepts are not always available. The sessions
 * service the plugin already injects carries the same summaries, which keeps
 * the workspace hint alive for a brand-new window.
 * @param {any} sessions - injectable client sessions service.
 * @param {string} sessionId - window session id.
 * @returns {string} absolute directory, or an empty string.
 */
function sessionCwdHint(sessions, sessionId) {
  if (typeof sessionId !== "string" || sessionId.length === 0) return "";
  try {
    const list = sessions && sessions.list;
    const snapshot = list && typeof list.getSnapshot === "function" ? list.getSnapshot() : null;
    return inventoryCwdHint(snapshot, null, sessionId);
  } catch {
    return "";
  }
}

/**
 * Workspace the composer strip writes capability-group switches to.
 *
 * The window used to open from a workspace row, so the directory came from the
 * clicked row. A session owns exactly one workspace: the workspace record lists
 * its `sessionIds`, and that path, not the session's own `cwd`, is where
 * `.hnflow/stack.json` lives. The session snapshot is only a fallback for a
 * host that does not publish workspace records yet.
 * @param {any} sessions - sessions snapshot.
 * @param {any} workspaces - workspaces snapshot.
 * @param {string} sessionId - window session id.
 * @param {any} sessionsService - injectable client sessions service.
 * @returns {string} absolute directory, or an empty string.
 */
function sessionWorkspace(sessions, workspaces, sessionId, sessionsService) {
  if (typeof sessionId !== "string" || sessionId.length === 0) return "";
  for (const record of workspaceRecords(workspaces)) {
    if (record === null || typeof record !== "object") continue;
    const owned = Array.isArray(record.sessionIds) && record.sessionIds.includes(sessionId);
    if (owned && typeof record.path === "string" && record.path.length > 0) return record.path;
  }
  const projected = inventoryCwdHint(sessions, workspaces, sessionId);
  if (projected.length > 0) return projected;
  return sessionCwdHint(sessionsService, sessionId);
}

/**
 * Last path segment of a directory, for the window title.
 *
 * Both separators are accepted because the client reports Windows paths with
 * either one depending on where the value came from.
 * @param {string} directory - absolute directory.
 * @returns {string} bare name, or an empty string.
 */
function workspaceBaseName(directory) {
  const text = typeof directory === "string" ? directory.trim().replace(/[\\/]+$/u, "") : "";
  if (text.length === 0) return "";
  const cut = Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\"));
  return cut >= 0 ? text.slice(cut + 1) : text;
}

/**
 * Read the session inventory.
 * @param {string} sessionId - live session id.
 * @param {string} agent - selected persona name, or an empty string.
 * @param {string} [hint] - workspace directory the window belongs to.
 * @returns {Promise<object>} inventory payload.
 */
async function readInventory(sessionId, agent, hint) {
  const query = new URLSearchParams({ sessionId });
  if (typeof agent === "string" && agent.length > 0) query.set("agent", agent);
  if (typeof hint === "string" && hint.length > 0) query.set("cwd", hint);
  const response = await fetch(`${INVENTORY_PATH}?${query.toString()}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
  }
  return payload.inventory ?? null;
}

/**
 * Read one inventory entry's full text.
 * @param {string} sessionId - live session id.
 * @param {string} kind - entry kind.
 * @param {string} id - entry id.
 * @param {string} [hint] - workspace directory the window belongs to.
 * @returns {Promise<{text: string, truncated: boolean, path: string}>} preview payload.
 */
async function readInventoryText(sessionId, kind, id, hint) {
  const query = new URLSearchParams({ sessionId, kind, id });
  if (typeof hint === "string" && hint.length > 0) query.set("cwd", hint);
  const response = await fetch(`${INVENTORY_TEXT_PATH}?${query.toString()}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
  }
  return {
    text: typeof payload.text === "string" ? payload.text : "",
    truncated: payload.truncated === true,
    path: typeof payload.path === "string" ? payload.path : ""
  };
}

/**
 * Copy text to the clipboard, tolerating a denied clipboard permission.
 * @param {string} text - text to copy.
 * @returns {Promise<boolean>} whether the copy succeeded.
 */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Styles for the inventory button, dialog and hover card. */
const inventoryStyles = {
  button: {
    flex: "none",
    width: "28px",
    height: "28px",
    padding: "0",
    borderRadius: "var(--dsw-radius-sm, 6px)",
    border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))",
    background: "transparent",
    color: "var(--dsw-alias-label-secondary, inherit)",
    fontFamily: "inherit",
    fontSize: "13px",
    lineHeight: "1",
    cursor: "pointer"
  },
  overlay: {
    position: "fixed",
    inset: "0",
    zIndex: 70,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
    background: "var(--dsw-alias-bg-mask-1, rgba(0,0,0,0.42))",
    backdropFilter: "var(--dsw-mask-blur, blur(4px))",
    WebkitBackdropFilter: "var(--dsw-mask-blur, blur(4px))"
  },
  dialog: {
    display: "flex",
    flexDirection: "column",
    width: "min(940px, 92vw)",
    maxHeight: "86vh",
    borderRadius: "var(--dsw-radius-lg, 12px)",
    border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))",
    background: "var(--dsw-specific-menu, var(--dsw-alias-bg-layer-2, #1f1f1f))",
    backdropFilter: "var(--dsw-menu-backdrop-filter, blur(40px) saturate(150%))",
    WebkitBackdropFilter: "var(--dsw-menu-backdrop-filter, blur(40px) saturate(150%))",
    color: "var(--dsw-alias-label-primary, inherit)",
    boxShadow: "var(--dsw-elevation-panel, 0 18px 48px rgba(0,0,0,0.28))",
    overflow: "hidden"
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    padding: "12px 14px",
    borderBottom: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.18))"
  },
  title: { fontSize: "14px", fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)" },
  subtitle: { fontSize: "12px", color: "var(--dsw-alias-label-tertiary, inherit)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  spacer: { flex: "1 1 auto" },
  body: { flex: "1 1 auto", overflow: "auto", padding: "6px 10px 14px" },
  section: { marginTop: "10px" },
  sectionHead: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    width: "100%",
    padding: "6px 4px",
    border: "none",
    background: "transparent",
    color: "var(--dsw-alias-label-secondary, inherit)",
    fontFamily: "inherit",
    fontSize: "12px",
    fontWeight: 600,
    textAlign: "left",
    cursor: "pointer"
  },
  count: { fontWeight: 400, color: "var(--dsw-alias-label-tertiary, inherit)" },
  row: {
    display: "flex",
    alignItems: "flex-start",
    gap: "8px",
    padding: "6px 4px",
    borderTop: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.1))"
  },
  mark: { flex: "none", width: "14px", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "12px", color: "var(--dsw-alias-label-tertiary, inherit)" },
  rowBody: { flex: "1 1 auto", minWidth: "0" },
  rowName: { display: "flex", alignItems: "center", gap: "6px", fontSize: "12.5px", fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)" },
  rowMeta: { marginTop: "2px", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "11px", color: "var(--dsw-alias-label-tertiary, inherit)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  rowSummary: { marginTop: "2px", fontSize: "12px", color: "var(--dsw-alias-label-secondary, inherit)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
  previewButton: {
    flex: "none",
    width: "24px",
    height: "24px",
    padding: "0",
    borderRadius: "var(--dsw-radius-sm, 6px)",
    border: "1px solid transparent",
    background: "transparent",
    color: "var(--dsw-alias-label-secondary, inherit)",
    fontFamily: "inherit",
    fontSize: "12px",
    cursor: "pointer"
  },
  muted: { padding: "14px 6px", fontSize: "12px", color: "var(--dsw-alias-label-tertiary, inherit)" },
  error: { padding: "14px 6px", fontSize: "12px", color: "var(--dsw-alias-state-error-primary, #c0392b)" },
  warning: {
    padding: "10px 12px",
    margin: "0 0 10px",
    borderRadius: "var(--dsw-radius-sm, 6px)",
    border: "1px solid var(--dsw-alias-state-warning-border, rgba(214,158,46,0.42))",
    background: "var(--dsw-alias-state-warning-bg, rgba(214,158,46,0.12))",
    fontSize: "12px",
    lineHeight: "1.5",
    color: "var(--dsw-alias-label-primary, inherit)"
  },
  card: {
    position: "fixed",
    zIndex: 71,
    display: "flex",
    flexDirection: "column",
    width: "min(560px, 92vw)",
    maxHeight: "70vh",
    borderRadius: "var(--dsw-radius-lg, 10px)",
    border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.3))",
    background: "var(--dsw-specific-menu, var(--dsw-alias-bg-layer-2, #1f1f1f))",
    backdropFilter: "var(--dsw-menu-backdrop-filter, blur(40px) saturate(150%))",
    WebkitBackdropFilter: "var(--dsw-menu-backdrop-filter, blur(40px) saturate(150%))",
    color: "var(--dsw-alias-label-primary, inherit)",
    boxShadow: "var(--dsw-elevation-panel, 0 14px 36px rgba(0,0,0,0.24))",
    overflow: "hidden"
  },
  cardHead: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "8px 10px",
    borderBottom: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.16))"
  },
  cardTitle: { flex: "1 1 auto", minWidth: "0", fontSize: "12px", fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  cardBody: { flex: "1 1 auto", overflow: "auto", padding: "10px 12px" },
  pre: {
    margin: "0",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    fontSize: "12px",
    lineHeight: "1.55",
    color: "var(--dsw-alias-label-primary, inherit)",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word"
  },
  cardFoot: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "8px 10px",
    borderTop: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.16))",
    fontSize: "11px",
    color: "var(--dsw-alias-label-tertiary, inherit)"
  }
};

/**
 * Position the hover card beside an icon without leaving the viewport.
 * @param {DOMRect} rect - preview icon rect.
 * @returns {{left: string, top: string}} fixed offsets.
 */
function placeInventoryCard(rect) {
  const margin = 10;
  const width = Math.min(560, window.innerWidth * 0.92);
  const height = Math.min(window.innerHeight * 0.7, 420);
  let left = rect.right + margin;
  if (left + width > window.innerWidth - margin) left = rect.left - width - margin;
  if (left < margin) left = margin;
  let top = rect.top;
  if (top + height > window.innerHeight - margin) top = window.innerHeight - height - margin;
  if (top < margin) top = margin;
  return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` };
}

/**
 * Error boundary: a broken panel must never take the composer down.
 */
class InventoryBoundary extends react.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.warn("[capability] inventory panel failed", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Small button next to the Agent picker that opens the session inventory.
 * @param {{useProjection: Function, sessionId?: string}} props - slot props.
 * @returns {object | null} react element, or null outside the mode.
 */
function InventoryPanel(props) {
  const preset = props.useProjection("agentPreset");
  const sessionState = props.useProjection("capability");
  const sessionsSnapshot = useOptionalSnapshot(props.useSessions);
  const workspacesSnapshot = useOptionalSnapshot(props.useWorkspaces);
  const sessionId = typeof props.sessionId === "string" ? props.sessionId : "";
  const projectedCwd = inventoryCwdHint(sessionsSnapshot, workspacesSnapshot, sessionId);
  const cwdHint = projectedCwd.length > 0
    ? projectedCwd
    : sessionCwdHint(props.sessionsService, sessionId);
  const [open, setOpen] = react.useState(false);
  const [data, setData] = react.useState(null);
  const [error, setError] = react.useState("");
  const [loading, setLoading] = react.useState(false);
  const [collapsed, setCollapsed] = react.useState({});
  const [hover, setHover] = react.useState(null);
  const [preview, setPreview] = react.useState(null);
  const [copied, setCopied] = react.useState("");
  const [readiness, setReadiness] = react.useState(null);
  const cacheRef = react.useRef(new Map());
  const showTimer = react.useRef(null);
  const hideTimer = react.useRef(null);
  const dialogRef = react.useRef(null);
  const selected = sessionState && typeof sessionState.selected === "string" ? sessionState.selected : "";

  const load = react.useCallback(async () => {
    if (sessionId.length === 0) {
      setData(null);
      setError("当前会话尚未就绪。");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const next = await readInventory(sessionId, selected, cwdHint);
      setData(next);
      setCollapsed({});
    } catch (failure) {
      setData(null);
      setError(String(failure?.message ?? failure));
    } finally {
      setLoading(false);
    }
  }, [sessionId, selected, cwdHint]);

  // Switching a window to the mode initialises its workspace at once: the
  // preview, the Agent roster and the model layers all read the same plan, so
  // none of them should have to wait for the first message to create it.
  react.useEffect(() => {
    if (preset !== "hnflow" || sessionId.length === 0) {
      setReadiness(null);
      return undefined;
    }
    let cancelled = false;
    prepareWorkspace(sessionId, cwdHint)
      .then((report) => {
        if (!cancelled) setReadiness(report);
      })
      .catch((failure) => {
        if (!cancelled) setReadiness({ ready: false, reason: String(failure?.message ?? failure), warnings: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [preset, sessionId, cwdHint]);

  react.useEffect(() => {
    if (!open) return undefined;
    void load();
    dialogRef.current?.focus?.();
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, load]);

  react.useEffect(
    () => () => {
      clearTimeout(showTimer.current);
      clearTimeout(hideTimer.current);
    },
    []
  );

  // Fetch the hovered entry once and keep it in a per-panel cache.
  react.useEffect(() => {
    if (hover === null) {
      setPreview(null);
      return undefined;
    }
    const entry = hover.item;
    const key = `${entry.kind}\u0000${entry.id}`;
    const cached = cacheRef.current.get(key);
    if (cached !== undefined) {
      setPreview({ loading: false, error: "", path: entry.path, truncated: false, text: cached });
      return undefined;
    }
    let cancelled = false;
    setPreview({ loading: true, error: "", path: entry.path, truncated: false, text: "" });
    readInventoryText(sessionId, entry.kind, entry.id, cwdHint)
      .then((result) => {
        cacheRef.current.set(key, result.text);
        if (!cancelled) setPreview({ loading: false, error: "", ...result });
      })
      .catch((failure) => {
        if (!cancelled) {
          setPreview({ loading: false, error: String(failure?.message ?? failure), path: entry.path, truncated: false, text: "" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hover, sessionId, cwdHint]);

  if (preset !== "hnflow") return null;

  const openPreview = (item, event) => {
    clearTimeout(showTimer.current);
    clearTimeout(hideTimer.current);
    const rect = event.currentTarget.getBoundingClientRect();
    showTimer.current = setTimeout(() => setHover({ item, rect }), 120);
  };

  const closePreview = () => {
    clearTimeout(showTimer.current);
    hideTimer.current = setTimeout(() => setHover(null), 180);
  };

  const keepPreview = () => {
    clearTimeout(hideTimer.current);
  };

  const markCopy = (label) => {
    setCopied(label);
    setTimeout(() => setCopied(""), 1200);
  };

  const button = h(
    "button",
    {
      type: "button",
      style: inventoryStyles.button,
      title: "会话内容预览：查看本会话与该工作区加载的规则、技能、命令、MCP 与人设",
      "aria-label": "会话内容预览",
      "aria-haspopup": "dialog",
      "aria-expanded": open,
      onClick: () => setOpen((value) => !value)
    },
    "▤"
  );

  if (!open) return button;

  const sections = data && Array.isArray(data.sections) ? data.sections : [];

  const modal = reactDom.createPortal(
    h(
      "div",
      {
        style: inventoryStyles.overlay,
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }
      },
      h(
        "div",
        {
          ref: dialogRef,
          role: "dialog",
          "aria-modal": "true",
          "aria-label": "会话内容预览",
          tabIndex: -1,
          style: inventoryStyles.dialog,
          onMouseDown: (event) => event.stopPropagation()
        },
        h(
          "div",
          { style: inventoryStyles.header },
          h("span", { style: inventoryStyles.title }, "会话内容预览"),
          h(
            "span",
            { style: inventoryStyles.subtitle },
            data
              ? `${data.agent?.name ?? "无 Agent"} · ${data.cwd === "" ? "/" : data.cwd} · ${data.project}`
              : sessionId
          ),
          h("span", { style: inventoryStyles.spacer }),
          h(
            "button",
            {
              type: "button",
              style: smallButton,
              disabled: loading,
              onClick: () => void load()
            },
            loading ? "刷新中…" : "刷新"
          ),
          h(
            "button",
            {
              type: "button",
              style: smallButton,
              onClick: () => setOpen(false)
            },
            "关闭"
          )
        ),
        h(
          "div",
          { style: inventoryStyles.body },
          readiness !== null && readiness.ready === false
            ? h(
                "div",
                { style: inventoryStyles.warning },
                `工作区未就绪：${readiness.reason}${Array.isArray(readiness.warnings) && readiness.warnings.length > 0 ? `（${readiness.warnings.join("；")}）` : ""}`
              )
            : null,
          error.length > 0
            ? h("div", { style: inventoryStyles.error }, error)
            : loading && data === null
              ? h("div", { style: inventoryStyles.muted }, "加载中…")
              : data === null
                ? h("div", { style: inventoryStyles.muted }, "没有可显示的内容。")
                : sections.map((section) => {
                    const isCollapsed =
                      collapsed[section.kind] === undefined ? section.collapsed === true : collapsed[section.kind];
                    return h(
                      "div",
                      { key: section.kind, style: inventoryStyles.section },
                      h(
                        "button",
                        {
                          type: "button",
                          style: inventoryStyles.sectionHead,
                          "aria-expanded": !isCollapsed,
                          onClick: () =>
                            setCollapsed((current) => ({
                              ...current,
                              [section.kind]: !isCollapsed
                            }))
                        },
                        h("span", { "aria-hidden": true }, isCollapsed ? "▸" : "▾"),
                        h("span", null, section.title ?? section.kind),
                        h("span", { style: inventoryStyles.count }, `(${section.items.length})`)
                      ),
                      isCollapsed
                        ? null
                        : section.items.map((item) =>
                            h(
                              "div",
                              { key: `${section.kind}:${item.id}`, style: inventoryStyles.row },
                              h(
                                "span",
                                { style: inventoryStyles.mark, title: INVENTORY_STATUS[item.status]?.label ?? item.status },
                                INVENTORY_STATUS[item.status]?.mark ?? "·"
                              ),
                              h(
                                "div",
                                { style: inventoryStyles.rowBody },
                                h(
                                  "div",
                                  { style: inventoryStyles.rowName },
                                  h("span", null, item.name || item.id),
                                  item.host_name
                                    ? h("span", { style: inventoryStyles.rowMeta }, item.host_name)
                                    : null
                                ),
                                h(
                                  "div",
                                  { style: inventoryStyles.rowMeta },
                                  [
                                    item.id,
                                    item.group ? `group: ${item.group}` : "",
                                    item.scope ? `scope: ${item.scope}` : "",
                                    item.bytes > 0 ? `${item.bytes} B` : "",
                                    item.status
                                  ]
                                    .filter((part) => part.length > 0)
                                    .join(" · ")
                                ),
                                item.summary
                                  ? h("div", { style: inventoryStyles.rowSummary }, item.summary)
                                  : null
                              ),
                              h(
                                "button",
                                {
                                  type: "button",
                                  style: inventoryStyles.previewButton,
                                  title: "悬停预览全文",
                                  "aria-label": `预览 ${item.name || item.id}`,
                                  onMouseEnter: (event) => openPreview(item, event),
                                  onMouseLeave: closePreview,
                                  onFocus: (event) => openPreview(item, event),
                                  onBlur: closePreview
                                },
                                "◉"
                              )
                            )
                          )
                    );
                  })
        ),
        data
          ? h(
              "div",
              { style: inventoryStyles.cardFoot },
              h("span", null, `预算 ${data.budget.used} / ${data.budget.limit} B`),
              h("span", null, `省略 ${data.budget.omitted}`),
              data.warnings.length > 0 ? h("span", null, `警告 ${data.warnings.length}`) : null,
              h("span", { style: inventoryStyles.spacer }),
              h("span", null, inlineCounts(sections))
            )
          : null
      )
    ),
    document.body
  );

  const card =
    hover !== null && preview !== null
      ? reactDom.createPortal(
          h(
            "div",
            {
              style: Object.assign({}, inventoryStyles.card, placeInventoryCard(hover.rect)),
              onMouseEnter: keepPreview,
              onMouseLeave: closePreview
            },
            h(
              "div",
              { style: inventoryStyles.cardHead },
              h(
                "span",
                { style: inventoryStyles.cardTitle },
                `${INVENTORY_STATUS[hover.item.status]?.label ?? ""} ${hover.item.name || hover.item.id}`
              ),
              h(
                "button",
                {
                  type: "button",
                  style: smallButton,
                  onClick: async () => {
                    const ok = await copyText(hover.item.path ?? "");
                    if (ok) markCopy("path");
                  }
                },
                copied === "path" ? "已复制" : "复制路径"
              ),
              h(
                "button",
                {
                  type: "button",
                  style: smallButton,
                  onClick: async () => {
                    const ok = await copyText(preview.text ?? "");
                    if (ok) markCopy("text");
                  }
                },
                copied === "text" ? "已复制" : "复制全文"
              )
            ),
            h(
              "div",
              { style: inventoryStyles.cardBody },
              preview.loading
                ? h("div", { style: inventoryStyles.muted }, "加载中…")
                : preview.error.length > 0
                  ? h("div", { style: inventoryStyles.error }, preview.error)
                  : preview.text.length === 0
                    ? h("div", { style: inventoryStyles.muted }, "该条目没有正文。")
                    : h("pre", { style: inventoryStyles.pre }, preview.text),
              preview.truncated ? h("div", { style: inventoryStyles.muted }, "内容过长，已截断。") : null
            ),
            h(
              "div",
              { style: inventoryStyles.cardFoot },
              h(
                "span",
                { style: Object.assign({}, inventoryStyles.rowMeta, { flex: "1 1 auto" }) },
                preview.path || hover.item.id
              )
            )
          ),
          document.body
        )
      : null;

  return h(react.Fragment, null, button, modal, card);
}

/**
 * One-line section counts for the dialog footer.
 * @param {object[]} sections - inventory sections.
 * @returns {string} text such as `规则 4 · 技能 12`.
 */
function inlineCounts(sections) {
  return sections
    .filter((section) => section.items.length > 0)
    .map((section) => `${section.title ?? section.kind} ${section.items.length}`)
    .join(" · ");
}


    /**
     * Client plugin body.
     * @param {Record<string, unknown>} ctx - client context.
     * @returns {void}
     */
const GROUPS_PATH = "/api/capability/groups";
const GROUPS_SELECT_PATH = "/api/capability/groups/select";
const GROUPS_TEXT_PATH = "/api/capability/groups/text";

/** Group rows in the window, in display order, with their Chinese labels. */
const GROUP_KINDS = [
  { kind: "rules", label: "规则" },
  { kind: "agents", label: "Agent" },
  { kind: "commands", label: "命令" },
  { kind: "skills", label: "技能" },
  { kind: "references", label: "参考" },
  { kind: "flows", label: "流程" }
];

/**
 * Read one workspace's capability group catalog.
 * @param {string} workspace - absolute workspace directory.
 * @returns {Promise<object>} catalog document.
 */
async function readWorkspaceGroups(workspace) {
  const query = new URLSearchParams({ workspace });
  const response = await fetch(`${GROUPS_PATH}?${query.toString()}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
  }
  return payload.catalog ?? null;
}

/**
 * Turn one capability group on or off for a workspace.
 * @param {string} workspace - absolute workspace directory.
 * @param {string} group - group name.
 * @param {boolean} active - desired state.
 * @returns {Promise<object>} refreshed catalog.
 */
async function selectWorkspaceGroup(workspace, group, active) {
  const response = await fetch(GROUPS_SELECT_PATH, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workspace, group, active })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
  }
  return payload.catalog ?? null;
}

/**
 * Read one capability content file for preview.
 * @param {string} workspace - absolute workspace directory.
 * @param {string} file - absolute content path from the catalog.
 * @returns {Promise<{text: string, truncated: boolean, path: string}>} preview payload.
 */
async function readWorkspaceGroupText(workspace, file) {
  const query = new URLSearchParams({ workspace, path: file });
  const response = await fetch(`${GROUPS_TEXT_PATH}?${query.toString()}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
  }
  return {
    text: typeof payload.text === "string" ? payload.text : "",
    truncated: payload.truncated === true,
    path: typeof payload.path === "string" ? payload.path : file
  };
}

/**
 * Open/close state of the workspace window.
 *
 * The composer-strip button and the overlay component live in the same module,
 * but React cannot read the button's click handler, so the state sits here and
 * both sides share it.
 */
const groupsWindow = {
  state: { open: false, workspace: "", title: "" },
  listeners: new Set(),
  subscribe(listener) {
    groupsWindow.listeners.add(listener);
    return () => groupsWindow.listeners.delete(listener);
  },
  snapshot() {
    return groupsWindow.state;
  },
  show(patch) {
    groupsWindow.state = {
      open: true,
      workspace: typeof patch?.workspace === "string" ? patch.workspace : "",
      title: typeof patch?.title === "string" ? patch.title : ""
    };
    for (const listener of groupsWindow.listeners) listener();
  },
  hide() {
    groupsWindow.state = { ...groupsWindow.state, open: false };
    for (const listener of groupsWindow.listeners) listener();
  }
};

/**
 * Composer-strip button that opens the workspace capability-group window.
 *
 * The entry belongs to the HNFlow mode only: the strip of any other mode keeps
 * the controls that mode owns, so a session that has not switched to HNFlow
 * never sees a group switch it cannot act on. The directory the window opens is
 * the workspace that owns this session, so a switch lands in that workspace's
 * `.hnflow/stack.json` rather than in whatever row was last clicked elsewhere.
 * @param {{sessionId?: string, sessionsService?: any, useSessions?: Function, useWorkspaces?: Function, useProjection?: Function}} props - slot props.
 * @returns {object|null} react element, or null outside the HNFlow mode.
 */
function WorkspaceGroupsButton(props) {
  // `useProjection` is a standard prop of this slot and a stable hook seat, so
  // the conditional call cannot change the hook order between renders.
  const preset = typeof props.useProjection === "function" ? props.useProjection("agentPreset") : null;
  const sessionsSnapshot = useOptionalSnapshot(props.useSessions);
  const workspacesSnapshot = useOptionalSnapshot(props.useWorkspaces);
  const sessionId = typeof props.sessionId === "string" ? props.sessionId : "";
  const workspace = sessionWorkspace(sessionsSnapshot, workspacesSnapshot, sessionId, props.sessionsService);
  const label = workspace.length > 0 ? workspace : "工作区尚未确定";
  if (preset !== HNFLOW_PRESET) return null;
  return h(
    "button",
    {
      type: "button",
      style: inventoryStyles.button,
      title: `工作区能力组：${label}`,
      "aria-label": `工作区能力组：${label}`,
      onClick: () => groupsWindow.show({ workspace, title: workspaceBaseName(workspace) })
    },
    "⚙"
  );
}

/** Styles for the capability-group window; the preview card reuses the inventory ones. */
const groupsStyles = {
  dialog: {
    ...inventoryStyles.dialog,
    width: "min(1040px, 94vw)",
    maxHeight: "88vh"
  },
  group: {
    border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.18))",
    borderRadius: "var(--dsw-radius-sm, 8px)",
    marginBottom: "8px",
    background: "var(--dsw-alias-bg-l1, transparent)"
  },
  groupHead: {
    display: "flex",
    alignItems: "flex-start",
    gap: "8px",
    padding: "8px 10px"
  },
  checkbox: {
    flex: "none",
    width: "15px",
    height: "15px",
    margin: "3px 0 0",
    cursor: "pointer",
    accentColor: "var(--dsw-alias-brand-primary, #4a8cff)"
  },
  expand: {
    flex: "none",
    width: "22px",
    height: "22px",
    padding: "0",
    border: "0",
    background: "transparent",
    color: "var(--dsw-alias-label-secondary, inherit)",
    fontFamily: "inherit",
    fontSize: "12px",
    cursor: "pointer"
  },
  groupBody: { flex: "1 1 auto", minWidth: "0" },
  groupName: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "13px",
    fontWeight: 600,
    color: "var(--dsw-alias-label-primary, inherit)"
  },
  badge: {
    fontSize: "10px",
    fontWeight: 500,
    padding: "1px 5px",
    borderRadius: "999px",
    border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))",
    color: "var(--dsw-alias-label-tertiary, inherit)"
  },
  groupDescription: {
    marginTop: "2px",
    fontSize: "12px",
    lineHeight: "1.5",
    color: "var(--dsw-alias-label-secondary, inherit)"
  },
  contents: { padding: "0 10px 10px 40px" },
  kindHead: {
    marginTop: "6px",
    fontSize: "11px",
    fontWeight: 600,
    letterSpacing: "0.02em",
    color: "var(--dsw-alias-label-tertiary, inherit)"
  },
  contentRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: "8px",
    padding: "3px 0"
  },
  contentBody: { flex: "1 1 auto", minWidth: "0" },
  contentName: {
    fontSize: "12px",
    color: "var(--dsw-alias-label-primary, inherit)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap"
  }
};

/**
 * Hover preview for one content entry.
 * @param {{item: object, rect: DOMRect, text: string, loading: boolean, error: string, truncated: boolean, onEnter: Function, onLeave: Function}} props - card props.
 * @returns {object} portal element.
 */
function GroupPreviewCard(props) {
  const place = placeInventoryCard(props.rect);
  return reactDom.createPortal(
    h(
      "div",
      {
        style: { ...inventoryStyles.card, ...place },
        role: "tooltip",
        onMouseEnter: props.onEnter,
        onMouseLeave: props.onLeave
      },
      h(
        "div",
        { style: inventoryStyles.cardHead },
        h("span", { style: inventoryStyles.cardTitle }, props.item.name || props.item.id),
        h("span", { style: inventoryStyles.muted }, props.item.kind)
      ),
      h(
        "div",
        { style: inventoryStyles.cardBody },
        props.loading
          ? h("div", { style: inventoryStyles.muted }, "加载中…")
          : props.error.length > 0
            ? h("div", { style: inventoryStyles.error }, props.error)
            : h("pre", { style: inventoryStyles.pre }, props.text)
      ),
      h(
        "div",
        { style: inventoryStyles.cardFoot },
        h("span", { style: { flex: "1 1 auto" } }, props.item.path || ""),
        props.truncated ? h("span", null, "已截断") : null
      )
    ),
    document.body
  );
}

/**
 * The workspace capability-group window.
 *
 * Opened from the workspace row's context menu (`…`), it lists every HNFlow
 * group with a checkbox, expands each group into its content, and previews any
 * file on hover with the same card the session inventory uses.
 * @returns {object | null} react element, or null while closed.
 */
function GroupsWindow() {
  const [state, setState] = react.useState(groupsWindow.snapshot());
  const [catalog, setCatalog] = react.useState(null);
  const [error, setError] = react.useState("");
  const [loading, setLoading] = react.useState(false);
  const [pending, setPending] = react.useState({});
  const [expanded, setExpanded] = react.useState({});
  const [hover, setHover] = react.useState(null);
  const [preview, setPreview] = react.useState(null);
  const cacheRef = react.useRef(new Map());
  const showTimer = react.useRef(null);
  const hideTimer = react.useRef(null);
  const dialogRef = react.useRef(null);

  react.useEffect(() => groupsWindow.subscribe(() => setState(groupsWindow.snapshot())), []);

  const load = react.useCallback(async () => {
    if (state.workspace.length === 0) {
      setCatalog(null);
      setError("无法确定该工作区目录。");
      return;
    }
    setLoading(true);
    setError("");
    try {
      setCatalog(await readWorkspaceGroups(state.workspace));
      setExpanded({});
    } catch (failure) {
      setCatalog(null);
      setError(String(failure?.message ?? failure));
    } finally {
      setLoading(false);
    }
  }, [state.workspace]);

  react.useEffect(() => {
    if (!state.open) return undefined;
    void load();
    const onKeyDown = (event) => {
      if (event.key === "Escape") groupsWindow.hide();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state.open, load]);

  react.useEffect(
    () => () => {
      clearTimeout(showTimer.current);
      clearTimeout(hideTimer.current);
    },
    []
  );

  react.useEffect(() => {
    if (hover === null) {
      setPreview(null);
      return undefined;
    }
    const entry = hover.item;
    const cached = cacheRef.current.get(entry.path);
    if (cached !== undefined) {
      setPreview({ loading: false, error: "", path: entry.path, truncated: false, text: cached });
      return undefined;
    }
    let cancelled = false;
    setPreview({ loading: true, error: "", path: entry.path, truncated: false, text: "" });
    readWorkspaceGroupText(state.workspace, entry.path)
      .then((result) => {
        cacheRef.current.set(entry.path, result.text);
        if (!cancelled) setPreview({ loading: false, error: "", ...result });
      })
      .catch((failure) => {
        if (!cancelled) {
          setPreview({ loading: false, error: String(failure?.message ?? failure), path: entry.path, truncated: false, text: "" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hover, state.workspace]);

  const openPreview = (item, event) => {
    clearTimeout(showTimer.current);
    clearTimeout(hideTimer.current);
    const rect = event.currentTarget.getBoundingClientRect();
    showTimer.current = setTimeout(() => setHover({ item, rect }), 120);
  };

  const closePreview = () => {
    clearTimeout(showTimer.current);
    hideTimer.current = setTimeout(() => setHover(null), 180);
  };

  const toggleGroup = async (group) => {
    if (group.fixed === true || pending[group.name] === true) return;
    const next = group.active !== true;
    setPending((current) => ({ ...current, [group.name]: true }));
    setError("");
    try {
      setCatalog(await selectWorkspaceGroup(state.workspace, group.name, next));
    } catch (failure) {
      setError(String(failure?.message ?? failure));
    } finally {
      setPending((current) => {
        const copy = { ...current };
        delete copy[group.name];
        return copy;
      });
    }
  };

  if (!state.open) return null;

  const groups = catalog && Array.isArray(catalog.groups) ? catalog.groups : [];
  const activeCount = groups.filter((group) => group.active === true).length;

  const childrenByParent = new Map();
  for (const group of groups) {
    const parent = typeof group.parent === "string" ? group.parent : "";
    if (!childrenByParent.has(parent)) childrenByParent.set(parent, []);
    childrenByParent.get(parent).push(group);
  }
  const flatGroups = [];
  const walkTree = (parent, depth) => {
    for (const group of childrenByParent.get(parent) || []) {
      flatGroups.push({ group, depth });
      walkTree(group.name, depth + 1);
    }
  };
  walkTree("", 0);
  const totalOf = (group) => {
    const contents = group.contents && typeof group.contents === "object" ? group.contents : {};
    const own = GROUP_KINDS.reduce(
      (sum, { kind }) => sum + (Array.isArray(contents[kind]) ? contents[kind].length : 0),
      0
    );
    const children = childrenByParent.get(group.name) || [];
    return own + children.reduce((sum, child) => sum + totalOf(child), 0);
  };

  const card = hover !== null && preview !== null
    ? h(GroupPreviewCard, {
        item: hover.item,
        rect: hover.rect,
        text: preview.text,
        loading: preview.loading,
        error: preview.error,
        truncated: preview.truncated,
        onEnter: () => clearTimeout(hideTimer.current),
        onLeave: closePreview
      })
    : null;

  const modal = reactDom.createPortal(
    h(
      "div",
      {
        style: inventoryStyles.overlay,
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) groupsWindow.hide();
        }
      },
      h(
        "div",
        {
          ref: dialogRef,
          role: "dialog",
          "aria-modal": "true",
          "aria-label": "HNFlow 能力组",
          tabIndex: -1,
          style: groupsStyles.dialog,
          onMouseDown: (event) => event.stopPropagation()
        },
        h(
          "div",
          { style: inventoryStyles.header },
          h("span", { style: inventoryStyles.title }, "HNFlow 能力组"),
          h(
            "span",
            { style: inventoryStyles.subtitle },
            `${state.title ? `${state.title} · ` : ""}${state.workspace || "未选择工作区"} · 已激活 ${activeCount}/${groups.length}`
          ),
          h("span", { style: inventoryStyles.spacer }),
          h(
            "button",
            { type: "button", style: smallButton, disabled: loading, onClick: () => void load() },
            loading ? "刷新中…" : "刷新"
          ),
          h("button", { type: "button", style: smallButton, onClick: () => groupsWindow.hide() }, "关闭")
        ),
        h(
          "div",
          { style: inventoryStyles.body },
          state.workspace.length > 0
            ? h(
                "div",
                { style: inventoryStyles.muted },
                `开关直接写入 ${state.workspace}/.hnflow/stack.json，下一次解析按新组合注入。`
              )
            : null,
          error.length > 0 ? h("div", { style: inventoryStyles.error }, error) : null,
          loading && catalog === null
            ? h("div", { style: inventoryStyles.muted }, "加载中…")
            : catalog === null
              ? h("div", { style: inventoryStyles.muted }, "没有可显示的能力组。")
              : flatGroups.map(({ group, depth }) => {
                  const isOpen = expanded[group.name] === true;
                  const contents = group.contents && typeof group.contents === "object" ? group.contents : {};
                  const total = totalOf(group);
                  const children = childrenByParent.get(group.name) || [];
                  const implicit = group.active === true && group.explicit !== true && group.fixed !== true;
                  return h(
                    "div",
                    {
                      key: `${group.name}@${group.version || ""}`,
                      style: depth > 0 ? { ...groupsStyles.group, marginLeft: `${depth * 18}px` } : groupsStyles.group
                    },
                    h(
                      "div",
                      { style: groupsStyles.groupHead },
                      h("input", {
                        type: "checkbox",
                        style: groupsStyles.checkbox,
                        checked: group.active === true || group.fixed === true,
                        disabled: group.fixed === true || implicit || pending[group.name] === true,
                        title: group.fixed === true
                          ? "Core 固定加载，不能关闭"
                          : implicit
                            ? "由子层激活而加载，需先停用所有子层"
                            : "激活/关闭该能力组",
                        "aria-label": `${group.name} 激活`,
                        onChange: () => void toggleGroup(group)
                      }),
                      h(
                        "button",
                        {
                          type: "button",
                          style: groupsStyles.expand,
                          "aria-expanded": isOpen,
                          title: isOpen ? "收起内容" : "展开内容",
                          onClick: () => setExpanded((current) => ({ ...current, [group.name]: !isOpen }))
                        },
                        isOpen ? "▾" : "▸"
                      ),
                      h(
                        "div",
                        { style: groupsStyles.groupBody },
                        h(
                          "div",
                          { style: groupsStyles.groupName },
                          h("span", null, group.version ? `${group.name}@${group.version}` : group.name),
                          group.fixed === true ? h("span", { style: groupsStyles.badge }, "常驻") : null,
                          group.source === "project" ? h("span", { style: groupsStyles.badge }, "项目") : null,
                          depth > 0 ? h("span", { style: groupsStyles.badge }, `层级 ${depth + 1}`) : null,
                          implicit ? h("span", { style: groupsStyles.badge }, "随子层加载") : null,
                          children.length > 0 ? h("span", { style: groupsStyles.badge }, `${children.length} 个子层`) : null,
                          h("span", { style: inventoryStyles.count }, `${total} 项`)
                        ),
                        h("div", { style: groupsStyles.groupDescription }, group.description || "")
                      )
                    ),
                    isOpen
                      ? h(
                          "div",
                          { style: groupsStyles.contents },
                          GROUP_KINDS.map(({ kind, label }) => {
                            const items = Array.isArray(contents[kind]) ? contents[kind] : [];
                            if (items.length === 0) return null;
                            return h(
                              "div",
                              { key: kind },
                              h("div", { style: groupsStyles.kindHead }, `${label} (${items.length})`),
                              items.map((item) =>
                                h(
                                  "div",
                                  { key: `${kind}:${item.id}`, style: groupsStyles.contentRow },
                                  h(
                                    "div",
                                    { style: groupsStyles.contentBody },
                                    h("div", { style: groupsStyles.contentName }, item.name || item.id),
                                    h(
                                      "div",
                                      { style: inventoryStyles.rowMeta },
                                      [
                                        item.kind ? item.kind : kind,
                                        item.scope ? `scope: ${item.scope}` : "",
                                        item.on_demand === true ? "按需加载" : "",
                                        item.mode ? `mode: ${item.mode}` : "",
                                        item.description || ""
                                      ]
                                        .filter((part) => part.length > 0)
                                        .join(" · ")
                                    )
                                  ),
                                  h(
                                    "button",
                                    {
                                      type: "button",
                                      style: inventoryStyles.previewButton,
                                      title: "预览全文",
                                      "aria-label": `预览 ${item.name || item.id}`,
                                      onMouseEnter: (event) => openPreview(item, event),
                                      onFocus: (event) => openPreview(item, event),
                                      onMouseLeave: closePreview,
                                      onBlur: closePreview,
                                      onClick: (event) => openPreview(item, event)
                                    },
                                    "◉"
                                  )
                                )
                              )
                            );
                          })
                        )
                      : null
                  );
                })
        )
      )
    ),
    document.body
  );

  return h(react.Fragment, null, modal, card);
}

    function apply(ctx) {
      if (owner !== null) return;
      owner = ctx;
      ctx.effect(() => () => {
        if (owner === ctx) owner = null;
      }, "capability: release the agent picker");
      // The left-strip controls receive only a session id from the composer, so
      // the sessions service is threaded through as a prop: it carries the
      // workspace each session belongs to, which the host needs to initialise the
      // mode before the first turn.
      const sessionsService = ctx.sessions ?? null;
      ctx.slots.inject("conversation.input.left", () =>
        ctx.slots.register(
          {
            name: "conversation.input.left",
            id: "capability-agent",
            order: 5,
            inject: (sessionId) => ({
              sessionId,
              sessionsService,
              onSelect: async (name) => {
                const result = await ctx.remote.commands.execute(
                  sessionId,
                  "/capability-agent " + name,
                  []
                );
                if (result && result.ok === false) {
                  throw new Error(
                    `capability: ${result.error?.code ?? "command-failed"}: ${result.error?.message ?? ""}`
                  );
                }
              }
            })
          },
          AgentPicker
        )
      );
      // The inventory button sits next to the Agent picker. It reads the plan
      // that the next step injects, so refreshing after an edit is honest.
      ctx.slots.inject("conversation.input.left", () =>
        ctx.slots.register(
          {
            name: "conversation.input.left",
            id: "capability-inventory",
            order: 8,
            inject: (sessionId) => ({ sessionId, sessionsService })
          },
          (props) => h(InventoryBoundary, null, h(InventoryPanel, props))
        )
      );
      // The workspace-group button is the HNFlow mode's own control: it opens
      // the window that switches the groups of the workspace this session
      // belongs to, and the component hides itself in every other mode. The
      // window itself renders once, on the overlay.
      ctx.slots.inject("conversation.input.left", () =>
        ctx.slots.register(
          {
            name: "conversation.input.left",
            id: "capability-workspace-groups",
            order: 9,
            inject: (sessionId) => ({ sessionId, sessionsService })
          },
          WorkspaceGroupsButton
        )
      );
      try {
        ctx.slots.inject("shell.overlay", () =>
          ctx.slots.register({ name: "shell.overlay", id: "capability-groups-window" }, GroupsWindow)
        );
      } catch (failure) {
        console.warn("[capability] group window is unavailable", failure);
      }

      // The model-layer selector lives in the right-hand model seat, not in the
      // left strip: that strip belongs to the session controls.
      ctx.slots.inject("settings.section", () =>
        ctx.slots.register(
          {
            name: "settings.section",
            id: "capability-models",
            order: 40,
            label: () => "模型层"
          },
          LayerSettings
        )
      );
      // Full replacement, always: in the HNFlow mode the layer control owns the
      // right-hand model seat. The left strip belongs to the session controls
      // (Agent, inventory, workspace groups), so the old `additive` layer
      // control is gone rather than competing with them. The component falls
      // back to the live native catalog outside HNFlow sessions, so the model
      // seat never goes blank.
      if (typeof ctx.inject !== "function") return;
      ctx.inject(["slots", "modelDirectories", "sessions"], (scope) => {
        try {
          const models = scope.modelDirectories;
          const sessions = scope.sessions;
          scope.slots.inject("conversation.input.model", () =>
            scope.slots.register(
              {
                name: "conversation.input.model",
                priority: -1,
                inject: (sessionId) => {
                  const directory = models.directoryFor(sessionId);
                  const available = sessions.subagentAddress(sessionId) === undefined;
                  return {
                    available,
                    sessionId,
                    directory: directory.store,
                    load: () => {
                      if (available) directory.load().catch(() => {});
                    },
                    select: (selection) =>
                      available ? directory.select(selection) : Promise.resolve(undefined),
                    selectLayer: async (id) => {
                      const result = await ctx.remote.commands.execute(
                        sessionId,
                        "/capability-layer " + id,
                        []
                      );
                      if (result && result.ok === false) {
                        throw new Error(
                          `capability: ${result.error?.code ?? "command-failed"}: ${result.error?.message ?? ""}`
                        );
                      }
                      return result;
                    }
                  };
                }
              },
              ModelSeat
            )
          );
        } catch (failure) {
          console.warn("[capability] model seat replacement failed", failure);
        }
      });
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.internals = { groupsWindow };
    return module.exports;
}

// HNFlow browser half for DeepSeek Harness.
//
// Shipped as a prebuilt client bundle: a factory registered on the module
// loader. Only React and react-dom (platform-seeded modules) are required, so no
// build step is involved.
//
// Surfaces (ARCHITECTURE.md):
//
// - a left-sidebar page (`sidebar.panellist` + the keyed `main` slot) with three
//   tabs: 流程 / 运行 / 收件箱;
// - a session tab (`conversation.view`) showing this session's runs and a
//   read-only canvas;
// - a right-sidebar page (`sidebarRightTabs`) with the same inbox;
// - a bottom-right notice for the first sighting of a new inbox item.
//
// Every read goes through the host's Fetch routes (`/api/hnflow/*`), never
// through a slash command: a command would append `command/run` + `command/done`
// to whichever session it named, and the page belongs to no session. Every
// write is an explicit POST with the pending item's revision.
function createHnflowModule(require) {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const react = require("react");
    const reactDom = require("react-dom");
    const h = react.createElement;

    /** Services this client plugin consumes directly. */
    const inject = ["slots"];

    /** Sidebar entry id; also the `main` panel key (the layout pairs them). */
    const PANEL_ID = "hnflow";

    /** Agent preset that owns the session tab. */
    const PRESET_ID = "hnflow";

    /** Read-only canvas geometry. */
    const CANVAS = { columns: 4, stepX: 240, stepY: 140, width: 176, height: 64, padding: 18 };

    const TABS = [
      { id: "flows", label: "流程" },
      { id: "runs", label: "运行" },
      { id: "inbox", label: "收件箱" },
    ];

    const NODE_COLORS = {
      done: "rgba(64,160,110,0.85)",
      running: "rgba(240,170,60,0.9)",
      waiting: "rgba(90,140,240,0.9)",
      failed: "rgba(220,90,90,0.9)",
      blocked: "rgba(150,90,90,0.9)",
      skipped: "rgba(120,120,120,0.6)",
      pending: "rgba(127,127,127,0.55)",
    };

    const styles = {
      page: { height: "100%", minHeight: "320px", boxSizing: "border-box", display: "flex", flexDirection: "column", fontFamily: "var(--dsw-font-sans, inherit)", color: "var(--dsw-alias-label-primary, inherit)" },
      tabbar: { display: "flex", alignItems: "center", gap: "14px", padding: "10px 14px", borderBottom: "1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.18))" },
      tab: { all: "unset", padding: "2px 0", background: "transparent", color: "inherit", opacity: 0.72, fontFamily: "inherit", fontSize: "13px", fontWeight: 400, lineHeight: "20px", borderBottom: "2px solid transparent", cursor: "pointer" },
      tabActive: { opacity: 1, fontWeight: 600, borderBottomColor: "rgba(110,150,255,0.95)", color: "var(--dsw-alias-label-primary, inherit)" },
      body: { flex: "1 1 auto", minHeight: 0, display: "flex" },
      tree: { flex: "0 0 clamp(190px, 40%, 290px)", minWidth: 0, minHeight: 0, overflow: "auto", padding: "8px", borderRight: "1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.18))", boxSizing: "border-box" },
      group: { margin: "0 0 8px" },
      groupTitle: { display: "flex", alignItems: "center", gap: "6px", width: "100%", padding: "4px 6px", color: "var(--dsw-alias-label-secondary, inherit)", fontFamily: "inherit", fontSize: "12px", textAlign: "left" },
      headerButton: { display: "flex", alignItems: "center", gap: "6px", width: "100%", boxSizing: "border-box", padding: "4px 6px", border: "none", background: "transparent", color: "var(--dsw-alias-label-secondary, inherit)", fontFamily: "inherit", fontSize: "12px", textAlign: "left", cursor: "pointer" },
      item: { display: "flex", flexDirection: "column", gap: "1px", width: "100%", padding: "5px 8px", borderRadius: "var(--dsw-radius-sm, 6px)", border: "none", background: "transparent", backgroundImage: "none", boxShadow: "none", outline: "none", appearance: "none", WebkitAppearance: "none", color: "var(--dsw-alias-label-primary, inherit)", fontFamily: "inherit", fontSize: "12px", textAlign: "left", cursor: "pointer" },
      itemActive: { background: "var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.16))" },
      meta: { fontSize: "11px", color: "var(--dsw-alias-label-tertiary, inherit)" },
      pane: { flex: "1 1 auto", minWidth: 0, minHeight: 0, overflow: "auto", padding: "14px", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: "10px" },
      canvas: { width: "100%", minHeight: "220px", display: "block", borderRadius: "var(--dsw-radius-sm, 6px)", background: "rgba(127,127,127,0.06)" },
      edge: { stroke: "rgba(127,127,127,0.55)", strokeWidth: 1.2, fill: "none" },
      nodeLabel: { fontSize: "9px", fill: "currentColor", pointerEvents: "none" },
      nodeType: { fontSize: "8px", fill: "currentColor", opacity: 0.7, pointerEvents: "none" },
      empty: { display: "flex", alignItems: "center", justifyContent: "center", height: "100%", minHeight: "180px", color: "var(--dsw-alias-label-tertiary, inherit)", fontSize: "12px" },
      errorBox: { margin: "8px 14px", padding: "8px 10px", borderRadius: "var(--dsw-radius-sm, 6px)", border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))", color: "var(--dsw-alias-label-danger, #e5534b)", fontSize: "12px", whiteSpace: "pre-wrap" },
      okBox: { padding: "8px 10px", borderRadius: "var(--dsw-radius-sm, 6px)", border: "1px solid rgba(64,160,110,0.5)", color: "rgba(64,160,110,1)", fontSize: "12px", whiteSpace: "pre-wrap" },
      warnBox: { padding: "8px 10px", borderRadius: "var(--dsw-radius-sm, 6px)", border: "1px solid rgba(240,170,60,0.55)", color: "rgba(200,140,30,1)", fontSize: "12px", whiteSpace: "pre-wrap" },
      pre: { margin: 0, padding: "8px", borderRadius: "var(--dsw-radius-sm, 6px)", background: "rgba(127,127,127,0.10)", fontFamily: "var(--dsw-font-mono, ui-monospace, monospace)", fontSize: "11px", whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: "320px", overflow: "auto" },
      linkButton: { padding: 0, border: "none", background: "transparent", boxShadow: "none", outline: "none", appearance: "none", WebkitAppearance: "none", color: "var(--dsw-alias-label-secondary, inherit)", fontFamily: "inherit", fontSize: "12px", textDecoration: "underline", cursor: "pointer" },
      button: { all: "unset", padding: "4px 10px", borderRadius: "999px", border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.3))", fontSize: "12px", cursor: "pointer", color: "inherit", fontFamily: "inherit", boxSizing: "border-box" },
      buttonPrimary: { borderColor: "rgba(110,150,255,0.9)", color: "rgba(110,150,255,1)" },
      row: { display: "flex", alignItems: "baseline", gap: "10px", padding: "5px 6px", borderRadius: "var(--dsw-radius-sm, 6px)", fontSize: "12px", cursor: "pointer" },
      rowActive: { background: "var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.16))" },
      cell: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
      card: { border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))", borderRadius: "10px", padding: "10px 12px", display: "flex", flexDirection: "column", gap: "6px" },
      cardTitle: { fontSize: "12px", fontWeight: 600 },
      input: { width: "100%", boxSizing: "border-box", minHeight: "54px", borderRadius: "var(--dsw-radius-sm, 6px)", border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.3))", background: "transparent", color: "inherit", fontFamily: "var(--dsw-font-mono, ui-monospace, monospace)", fontSize: "11px", padding: "6px 8px" },
      field: { width: "100%", boxSizing: "border-box", borderRadius: "var(--dsw-radius-sm, 6px)", border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.3))", background: "transparent", color: "inherit", fontFamily: "inherit", fontSize: "12px", padding: "5px 8px" },
      toast: { position: "fixed", right: "16px", bottom: "16px", zIndex: 2000, maxWidth: "320px", padding: "10px 12px", borderRadius: "12px", border: "1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.3))", background: "var(--dsw-specific-menu, #1f1f1f)", boxShadow: "0 8px 24px rgba(0,0,0,0.3)", fontSize: "12px", lineHeight: "18px", color: "var(--dsw-alias-label-primary, inherit)" },
    };

    /**
     * Fetch JSON from a route.
     * @param {string} url - route URL.
     * @param {Record<string, any>} [options] - fetch options.
     * @returns {Promise<Record<string, any>>} parsed body.
     */
    async function requestJson(url, options) {
      const response = await fetch(url, { credentials: "same-origin", cache: "no-store", ...(options ?? {}) });
      const text = await response.text();
      let payload = null;
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
      if (payload === null) throw new Error(`hnflow: ${response.status} ${text.slice(0, 120)} (${url})`);
      if (response.ok === false || payload.ok === false) {
        const error = new Error(String(payload.message ?? `hnflow: ${response.status}`));
        error.code = payload.code;
        error.data = payload.data;
        throw error;
      }
      return payload;
    }

    /**
     * Read the page snapshot for a set of workspaces.
     * @param {{path: string}[]} workspaces - workspaces.
     * @returns {Promise<Record<string, any>>} snapshot.
     */
    function fetchState(workspaces) {
      const params = new URLSearchParams();
      for (const workspace of Array.isArray(workspaces) ? workspaces : []) params.append("workspace", workspace.path);
      return requestJson(`/api/hnflow/state?${params.toString()}`);
    }

    /**
     * Read the inbox (the notice uses this).
     * @returns {Promise<Record<string, any>>} inbox payload.
     */
    function fetchInbox() {
      return requestJson("/api/hnflow/inbox");
    }

    /**
     * Read one resolved flow.
     * @param {string} workspace - workspace root.
     * @param {string} key - flow alias or id.
     * @returns {Promise<Record<string, any>>} resolved flow.
     */
    function fetchFlow(workspace, key) {
      return requestJson(`/api/hnflow/flow?workspace=${encodeURIComponent(workspace)}&flow=${encodeURIComponent(key)}`);
    }

    /**
     * Read one full run.
     * @param {string} runId - run identity.
     * @returns {Promise<Record<string, any>>} run payload.
     */
    function fetchRun(runId) {
      return requestJson(`/api/hnflow/run?runId=${encodeURIComponent(runId)}`);
    }

    /**
     * Read one artifact and its value.
     * @param {string} artifactId - artifact id.
     * @returns {Promise<Record<string, any>>} artifact payload.
     */
    function fetchArtifact(artifactId) {
      return requestJson(`/api/hnflow/artifact?artifactId=${encodeURIComponent(artifactId)}`);
    }

    /**
     * POST a JSON body to a route.
     * @param {string} path - route.
     * @param {Record<string, any>} body - body.
     * @returns {Promise<Record<string, any>>} response.
     */
    function postJson(path, body) {
      return requestJson(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    }

    /**
     * Place a flow's nodes on a canvas.
     * @param {Record<string, any>} definition - flow definition.
     * @returns {{nodes: Record<string, any>[], edges: Record<string, any>[], width: number, height: number}} layout.
     */
    function layoutFlow(definition) {
      const nodes = Array.isArray(definition?.nodes) ? definition.nodes : [];
      const edges = Array.isArray(definition?.edges) ? definition.edges : [];
      /** @type {Map<string, Record<string, any>>} */
      const placed = new Map();
      nodes.forEach((node, index) => {
        const x = (index % CANVAS.columns) * CANVAS.stepX + CANVAS.padding;
        const y = Math.floor(index / CANVAS.columns) * CANVAS.stepY + CANVAS.padding;
        placed.set(node.id, { id: String(node.id), type: String(node.type ?? ""), x, y, width: CANVAS.width, height: CANVAS.height });
      });
      const laid = [...placed.values()];
      const width = Math.max(...laid.map((node) => node.x + node.width), CANVAS.width) + CANVAS.padding;
      const height = Math.max(...laid.map((node) => node.y + node.height), CANVAS.height) + CANVAS.padding;
      const drawn = edges
        .filter((edge) => placed.has(edge.from) && placed.has(edge.to))
        .map((edge, index) => ({
          id: String(edge.id ?? `${edge.from}:${edge.to}:${index}`),
          from: edge.from,
          to: edge.to,
          path: edgePath(placed.get(edge.from), placed.get(edge.to)),
        }));
      return { nodes: laid, edges: drawn, width, height };
    }

    /**
     * Draw a left-to-right curve between two node boxes.
     * @param {Record<string, any>} from - source box.
     * @param {Record<string, any>} to - target box.
     * @returns {string} SVG path data.
     */
    function edgePath(from, to) {
      const x1 = from.x + from.width;
      const y1 = from.y + from.height / 2;
      const x2 = to.x;
      const y2 = to.y + to.height / 2;
      const bend = Math.max(24, Math.abs(x2 - x1) / 2);
      return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
    }

    /**
     * Node state by id for a run summary.
     * @param {Record<string, any> | null} run - run summary.
     * @returns {Map<string, string>} node id → status.
     */
    function nodeStatuses(run) {
      /** @type {Map<string, string>} */
      const map = new Map();
      for (const node of Array.isArray(run?.nodes) ? run.nodes : []) {
        if (typeof node?.id === "string") map.set(node.id, String(node.status ?? "pending"));
      }
      return map;
    }

    /**
     * Last two path segments, for a compact workspace label.
     * @param {string | null} value - absolute path.
     * @returns {string} short label.
     */
    function shortPath(value) {
      if (typeof value !== "string" || value.length === 0) return "—";
      const parts = value.split(/[\\/]+/u).filter((part) => part.length > 0);
      return parts.slice(-2).join("/");
    }

    /**
     * Compact run label.
     * @param {Record<string, any>} run - run summary.
     * @returns {string} label.
     */
    function runLabel(run) {
      return `${run.flowName ?? run.key ?? run.flowId} · ${run.status}`;
    }

    function runOrigin(run) {
      if (run.group) return `能力组 ${run.group}`;
      return run.source === "capability" ? "能力组" : String(run.source ?? "能力组");
    }

    /**
     * Left tree: one section per active capability group.
     * @param {{groups: Record<string, any>[], selected: string, onPick: Function}} props - selection.
     * @returns {unknown} element.
     */
    function FlowTree(props) {
      const groups = Array.isArray(props?.groups) ? props.groups : [];
      const onPick = typeof props?.onPick === "function" ? props.onPick : () => {};
      if (groups.length === 0) return h("div", { style: styles.empty }, "这个工作区没有激活的能力组");
      return h(
        "div",
        { style: styles.tree },
        ...groups.map((group) =>
          h(
            "div",
            { key: group.path, style: styles.group },
            h("div", { style: { ...styles.meta, padding: "4px 8px" } }, `${group.name || shortPath(group.path)} · ${(group.flows ?? []).length} 个流程`),
            group.error ? h("div", { style: { ...styles.meta, paddingLeft: "10px" } }, `读取失败：${group.error}`) : null,
            ...(group.flows ?? []).map((entry) => {
              const key = `${group.path}:${entry.id}`;
              return h(
                "button",
                { type: "button", key, style: props.selected === key ? { ...styles.item, ...styles.itemActive } : styles.item, onClick: () => onPick(group.path, entry) },
                h("span", null, String(entry.name || entry.flowId)),
                h("span", { style: styles.meta }, `${entry.group} · ${entry.flowId}`),
              );
            }),
          ),
        ),
      );
    }

    /**
     * The flow pane: canvas, capability-group metadata and run controls.
     * @param {{flow: Record<string, any> | null, busy: boolean, message: string, onRun: Function}} props - pane.
     * @returns {unknown} element.
     */
    function FlowPane(props) {
      const flow = props?.flow;
      const [input, setInput] = react.useState("{}");
      if (flow === null || flow === undefined) return h("div", { style: styles.empty }, "选择左侧的流程查看画布");
      const owner = `${flow.group || "?"}`;
      return h(
        "div",
        { style: styles.pane },
        h("div", { style: styles.meta }, `${flow.flowName || flow.name || flow.flowId} · 能力组 ${owner} · ${flow.path || ""}`),
        Array.isArray(flow.requires) && flow.requires.length > 0 ? h("div", { style: styles.meta }, `依赖能力组：${flow.requires.join(", ")}`) : null,
        h(FlowCanvas, { definition: flow.definition, run: null }),
        h("div", { style: styles.meta }, "流程属于能力组；节点子会话可使用本组及依赖组的全部规则、技能、Agent、命令与工具。"),
        h("div", { style: styles.cardTitle }, "启动输入（JSON）"),
        h("textarea", { style: styles.input, value: input, onChange: (event) => setInput(event.target.value), spellCheck: false }),
        h("div", null, h("button", { type: "button", style: styles.button, disabled: props.busy, onClick: () => props.onRun(flow, input) }, "用这份输入运行")),
        props.message.length > 0 ? h("div", { style: styles.okBox }, props.message) : null,
      );
    }

    /**
     * The runs board.
     * @param {{runs: Record<string, any>[], selected: string, onPick: Function}} props - board.
     * @returns {unknown} element.
     */
    function RunsBoard(props) {
      const runs = Array.isArray(props?.runs) ? props.runs : [];
      if (runs.length === 0) return h("div", { style: styles.empty }, "还没有运行记录");
      return h(
        "div",
        { style: styles.tree },
        ...runs.map((run) =>
          h(
            "button",
            { type: "button", key: run.runId, style: props.selected === run.runId ? { ...styles.item, ...styles.itemActive } : styles.item, onClick: () => props.onPick(run) },
            h("span", null, `${runLabel(run)}${run.pending > 0 ? ` · 待人工 ${run.pending}` : ""}`),
            h("span", { style: styles.meta }, `${run.runId} · ${shortPath(run.workspace)} · ${runOrigin(run)}`),
            run.health && run.health.message ? h("span", { style: { ...styles.meta, flex: "1 1 100%", whiteSpace: "normal" } }, run.health.message) : null,
          ),
        ),
      );
    }

    /**
     * One run's node timeline, artifacts, usage and controls.
     * @param {{run: Record<string, any> | null, definition: Record<string, any> | null, onCancel?: Function, onResume?: Function, busy?: boolean}} props - run.
     * @returns {unknown} element.
     */
    function RunPane(props) {
      const run = props?.run;
      const [artifact, setArtifact] = react.useState(null);
      const [error, setError] = react.useState("");
      react.useEffect(() => {
        setArtifact(null);
        setError("");
      }, [run === null || run === undefined ? "" : run.runId]);
      if (run === null) return h("div", { style: styles.empty }, "选择左侧的运行查看节点状态");
      /**
       * Load one artifact on demand.
       * @param {string} artifactId - artifact id.
       * @returns {Promise<void>} resolves once shown.
       */
      const viewArtifact = async (artifactId) => {
        try {
          const payload = await fetchArtifact(artifactId);
          setArtifact(payload.artifact);
        } catch (failure) {
          setError(`${failure.code ?? "artifact-failed"}: ${failure.message}`);
        }
      };
      const artifacts = Array.isArray(run.artifacts) ? run.artifacts : Object.values(run.artifacts ?? {});
      const nodes = Array.isArray(run.nodes) ? run.nodes : Object.entries(run.nodes ?? {}).map(([id, state]) => ({ id, ...state }));
      const cancellable = run.status === "running" || run.status === "waiting_human" || run.status === "interrupted";
      return h(
        "div",
        { style: styles.pane },
        h("div", { style: styles.meta }, `${run.runId} · ${run.status} · ${runOrigin(run)} · ${shortPath(run.workspace)}`),
        run.health && run.health.message
          ? h("div", { style: { ...styles.meta, color: run.health.code === "ok" ? undefined : "var(--dsw-alias-label-warning, #d29922)" } }, `状态说明：${run.health.message}`)
          : null,
        run.trigger ? h("div", { style: styles.meta }, `由触发器启动：${run.trigger.source} · ${run.trigger.triggerId ?? ""}`) : null,
        run.recovery ? h("div", { style: styles.meta }, `恢复说明：${run.recovery.reason === "host-restarted" ? "宿主重启后自动续跑" : String(run.recovery.reason ?? "")}`) : null,
        run.error !== null && run.error !== undefined ? h("div", { style: styles.errorBox }, `${run.error.code}: ${run.error.message}`) : null,
        error.length > 0 ? h("div", { style: styles.errorBox }, error) : null,
        cancellable && typeof props.onCancel === "function"
          ? h("div", { style: { display: "flex", gap: "8px" } }, [
              h("button", { key: "cancel", type: "button", style: styles.button, disabled: props.busy, onClick: () => props.onCancel(run) }, "取消运行"),
              run.status === "interrupted"
                ? h("button", { key: "resume", type: "button", style: { ...styles.button, ...styles.buttonPrimary }, disabled: props.busy, onClick: () => props.onResume(run) }, "继续运行")
                : null,
            ])
          : null,
        props.definition !== null ? h(FlowCanvas, { definition: props.definition, run }) : null,
        run.usage !== null && run.usage !== undefined
          ? h("div", { style: styles.meta }, `累计 token：${run.usage.totalTokens}（输入 ${run.usage.inputTokens} / 输出 ${run.usage.outputTokens}，${run.usage.calls} 次模型调用）`)
          : h("div", { style: styles.meta }, "累计 token：未采集（子会话已结束）"),
        (run.degradations ?? []).length > 0
          ? h("div", { style: styles.warnBox }, `降级：${run.degradations.map((entry) => `${entry.nodeId}→${(entry.fallbackNodeIds ?? []).join("|")}（${entry.code}）`).join("；")}`)
          : null,
        h("div", { style: styles.cardTitle }, "节点"),
        ...nodes.map((node) =>
          h("div", { key: node.id, style: styles.row }, [
            h("span", { key: "id", style: { ...styles.cell, flex: "0 0 130px" } }, node.id),
            h("span", { key: "st", style: { ...styles.cell, flex: "0 0 90px" } }, node.status),
            h("span", { key: "at", style: { ...styles.cell, flex: "0 0 60px" } }, node.attempts > 1 ? `×${node.attempts}` : ""),
            h("span", { key: "dg", style: { ...styles.cell, flex: "1 1 auto" } }, node.diagnostic ? `${node.diagnostic.code}: ${node.diagnostic.message}` : ""),
            node.usage !== null && node.usage !== undefined ? h("span", { key: "tok", style: styles.meta }, `${node.usage.totalTokens} tok`) : null,
            typeof node.artifactId === "string" ? h("button", { key: "art", type: "button", style: styles.linkButton, onClick: () => void viewArtifact(node.artifactId) }, "产物") : null,
          ]),
        ),
        artifacts.length > 0 ? h("div", { style: styles.cardTitle }, "产物") : null,
        artifacts.length > 0
          ? h(
              "div",
              { style: styles.card },
              ...artifacts.map((entry) =>
                h("div", { key: entry.artifactId, style: { ...styles.row, cursor: "default" } }, [
                  h("span", { key: "n", style: { ...styles.cell, flex: "0 0 130px" } }, entry.nodeId),
                  h("span", { key: "k", style: styles.meta }, `${entry.kind}${entry.degraded ? " · 降级" : ""}${entry.accepted === true ? " · 已接受" : ""}`),
                  h("button", { key: "v", type: "button", style: styles.linkButton, onClick: () => void viewArtifact(entry.artifactId) }, "查看"),
                ]),
              ),
            )
          : null,
        artifact === null
          ? null
          : h(
              "div",
              { style: styles.card },
              h("div", { style: styles.cardTitle }, `产物 ${artifact.artifactId} · ${artifact.nodeId}`),
              h("div", { style: styles.meta }, `${artifact.kind} · ${artifact.source}${artifact.degraded ? " · 降级" : ""}${artifact.accepted === true ? " · 已接受" : ""}`),
              h("pre", { style: styles.pre }, JSON.stringify(artifact.value ?? null, null, 2)),
            ),
      );
    }

    /**
     * The inbox: gates and deliveries.
     * @param {{items: Record<string, any>[], busy: boolean, onGate: Function, onDeliver: Function}} props - inbox.
     * @returns {unknown} element.
     */
    function InboxView(props) {
      const items = Array.isArray(props?.items) ? props.items : [];
      const [drafts, setDrafts] = react.useState({});
      if (items.length === 0) return h("div", { style: styles.empty }, "收件箱是空的");
      return h(
        "div",
        { style: styles.pane },
        ...items.map((item) => {
          const draft = drafts[item.id] ?? "";
          return h(
            "div",
            { key: item.id, style: styles.card },
            h("div", { style: styles.cardTitle }, `${item.stageLabel ?? (item.kind === "gate" ? "门禁" : "人工交付")} · ${item.flowName ?? ""} · ${item.nodeId}`),
            item.summary ? h("div", { style: { ...styles.meta, whiteSpace: "normal" } }, item.summary) : null,
            h("div", { style: styles.meta }, `run ${item.runId} · ${item.id}${item.attempts > 0 ? ` · 已退回 ${item.attempts} 次` : ""}${item.expired === true ? " · 已过期（仍可处理）" : ""}`),
            h("div", { style: styles.meta }, `流程 r${item.flowRevision ?? "?"}（${item.flowSource ?? "latest"}）· 提问通道 ${item.askedVia ?? "inbox"} · 下游节点 ${(item.consumerNodeIds ?? []).join(", ") || "无"}`),
            item.lastDiagnostic
              ? h("div", { style: { ...styles.meta, whiteSpace: "pre-wrap" } }, `上次未通过：${item.lastDiagnostic.code}: ${item.lastDiagnostic.message}${(item.lastViolations ?? []).length > 0 ? `（${item.lastViolations.length} 处不满足契约）` : ""}`)
              : null,
            item.kind === "gate"
              ? h(
                  "div",
                  { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
                  h("button", { type: "button", style: { ...styles.button, ...styles.buttonPrimary }, disabled: props.busy, onClick: () => props.onGate(item, { decision: "approved", reason: draft }) }, "批准"),
                  h("button", { type: "button", style: styles.button, disabled: props.busy, onClick: () => props.onGate(item, { decision: "modified", reason: draft || "修改后批准" }) }, "修改后批准"),
                  h("button", { type: "button", style: styles.button, disabled: props.busy, onClick: () => props.onGate(item, { decision: "rejected", reason: draft }) }, "拒绝"),
                )
              : null,
            item.whyHuman ? h("div", { style: styles.meta }, `为什么必须由人完成：${item.whyHuman}`) : null,
            item.kind === "gate" ? null : h("div", { style: styles.cardTitle }, "交付物（JSON）"),
            item.kind === "gate" ? null : h("textarea", { style: styles.input, value: draft, spellCheck: false, onChange: (event) => setDrafts({ ...drafts, [item.id]: event.target.value }) }),
            item.kind === "gate"
              ? h("input", { style: styles.field, placeholder: "理由（拒绝时必填）", value: draft, onChange: (event) => setDrafts({ ...drafts, [item.id]: event.target.value }) })
              : h("div", null, h("button", { type: "button", style: styles.button, disabled: props.busy, onClick: () => props.onDeliver(item, draft) }, "提交交付")),
            item.deliverable ? h("div", { style: styles.meta }, `契约：${JSON.stringify(item.deliverable).slice(0, 320)}`) : null,
          );
        }),
      );
    }

    /**
     * Read-only automation panel: triggers, durable effects, last pass.
     *
     * The owner writes triggers as a file (`<workspace>/.hnflow/triggers.json`);
     * this panel only explains what the plugin saw, including parse errors, so
     * a typo is visible without reading logs.
     * @param {{triggers?: Record<string, any>[], automation?: Record<string, any> | null, facts?: Record<string, any> | null}} props - snapshot slices.
     * @returns {unknown} element.
     */
    function AutomationPanel(props) {
      const triggers = Array.isArray(props?.triggers) ? props.triggers : [];
      const automation = props?.automation ?? null;
      const facts = props?.facts ?? null;
      const effects = automation?.effects ?? null;
      const pass = automation?.pass ?? null;
      const errors = Array.isArray(automation?.errors) ? automation.errors : [];
      const channels = Array.isArray(facts?.channels) ? facts.channels : [];
      /**
       * Human-readable trigger condition.
       * @param {Record<string, any>} trigger - trigger row.
       * @returns {string} condition.
       */
      const condition = (trigger) => {
        if (trigger.source === "cron") return `cron ${trigger.cron}`;
        if (trigger.source === "file") return `文件 ${(trigger.watch ?? []).join(", ")}`;
        return `流程完成后 · ${trigger.after}`;
      };
      return h(
        "div",
        { style: styles.card },
        h("div", { style: styles.cardTitle }, "自动化"),
        h(
          "div",
          { style: styles.meta },
          `触发器 ${facts?.triggersEnabled === false ? "已关闭" : "已启用"} · 扫描间隔 ${facts?.passIntervalMs ?? "?"} ms · 运行预算 ${Math.round(Number(facts?.runBudgetMs ?? 0) / 60000)} 分钟`,
        ),
        triggers.length === 0
          ? h("div", { style: styles.meta }, "没有触发器。在 <工作区>/.hnflow/triggers.json 里声明 cron、file 或 run-completed。")
          : h(
              "div",
              null,
              ...triggers.map((trigger) =>
                h("div", { key: `${trigger.workspace}:${trigger.id}`, style: styles.row }, [
                  h("span", { key: "id", style: { ...styles.cell, flex: "0 0 150px" } }, trigger.id),
                  h("span", { key: "src", style: { ...styles.cell, flex: "0 0 90px" } }, trigger.source),
                  h("span", { key: "when", style: { ...styles.cell, flex: "1 1 auto" } }, `${condition(trigger)} → ${trigger.flow}`),
                  h("span", { key: "last", style: styles.meta }, trigger.lastFiredAt ? `上次 ${trigger.lastFiredAt}` : "尚未触发"),
                ]),
              ),
            ),
        errors.length > 0 ? h("div", { style: styles.warnBox }, `触发器问题：${errors.join("；")}`) : null,
        effects === null
          ? null
          : h(
              "div",
              { style: styles.meta },
              `副作用队列：待处理 ${effects.pending} · 已完成 ${effects.done} · 放弃 ${effects.dead}${Array.isArray(effects.recent) && effects.recent.length > 0 ? ` · 最近 ${effects.recent.slice(0, 3).map((entry) => `${entry.kind}/${entry.status}`).join("，")}` : ""}`,
            ),
        pass === null || pass === undefined
          ? null
          : h(
              "div",
              { style: styles.meta },
              `上次扫描：${pass.at ?? "尚未"}${pass.error ? `（失败：${pass.error}）` : ` · 过期 ${pass.expired} · 副作用 ${pass.effects} · 触发 ${pass.triggers} · 续推 ${pass.advanced}`}`,
            ),
        channels.length > 0 ? h("div", { style: styles.meta }, `通知通道：${channels.map((channel) => `${channel.title ?? channel.id}${channel.enabled === false ? "（关）" : ""}`).join("，")}`) : null,
      );
    }

    /**
     * Catch a render failure inside a surface and show it instead of a blank
     * panel. Built lazily because the contract tests use a React stub without
     * class components.
     * @returns {unknown} a boundary component, or null when unavailable.
     */
    const RenderBoundary = (() => {
      const Component = react.Component;
      if (typeof Component !== "function") return null;
      return class RenderBoundary extends Component {
        constructor(props) {
          super(props);
          this.state = { message: "" };
        }
        static getDerivedStateFromError(error) {
          return { message: String(error && error.message ? error.message : error) };
        }
        render() {
          if (this.state.message.length > 0) {
            return h("div", { style: { padding: "16px", fontFamily: "var(--dsw-font-mono, ui-monospace, monospace)", fontSize: "12px", color: "var(--dsw-alias-label-danger, #e5534b)", whiteSpace: "pre-wrap" } }, `HNFlow 页面渲染失败：${this.state.message}`);
          }
          return this.props.children;
        }
      };
    })();

    /**
     * Wrap a page so a render failure is visible rather than blank.
     * @param {unknown} node - page element.
     * @returns {unknown} wrapped element.
     */
    function withBoundary(node) {
      return RenderBoundary === null ? node : h(RenderBoundary, null, node);
    }

    /**
     * List workspaces from the client store.
     * @param {Record<string, any>} ctx - client context.
     * @returns {Promise<{id: string, name: string, path: string}[]>} workspaces.
     */
    function workspaceList(ctx) {
      return new Promise((resolve) => {
        let settled = false;
        const done = (value) => {
          if (settled) return;
          settled = true;
          resolve(Array.isArray(value) ? value : []);
        };
        try {
          ctx.inject(["workspaces"], (scope) => {
            try {
              const items = Array.isArray(scope.workspaces?.list?.getSnapshot?.()?.items) ? scope.workspaces.list.getSnapshot().items : [];
              done(items.filter((item) => typeof item?.path === "string" && item.path.length > 0).map((item) => ({ id: item.workspaceId ?? item.id ?? item.path, name: item.title ?? shortPath(item.path), path: item.path })));
            } catch {
              done([]);
            }
          });
        } catch {
          done([]);
        }
        setTimeout(() => done([]), 2000);
      });
    }

    /**
     * The main page: three tabs over the Fetch routes.
     * @param {{ctx: Record<string, any>}} props - injected context.
     * @returns {unknown} element.
     */
    function HnflowPage(props) {
      const ctx = props.ctx;
      const [tab, setTab] = react.useState("flows");
      const [state, setState] = react.useState(null);
      const [error, setError] = react.useState("");
      const [message, setMessage] = react.useState("");
      const [busy, setBusy] = react.useState(false);
      const [selectedFlow, setSelectedFlow] = react.useState(null);
      const [selectedRun, setSelectedRun] = react.useState(null);

      /**
       * Reload the snapshot.
       * @returns {Promise<void>} resolves once rendered.
       */
      const reload = async () => {
        setBusy(true);
        try {
          const workspaces = await workspaceList(ctx);
          const payload = await fetchState(workspaces);
          setState(payload);
          setError("");
        } catch (failure) {
          setError(String(failure?.message ?? failure));
        } finally {
          setBusy(false);
        }
      };

      react.useEffect(() => {
        void reload();
      }, []);

      /**
       * Start a run with the pane's JSON input.
       * @param {Record<string, any>} flow - selected flow.
       * @param {string} text - JSON input.
       * @returns {Promise<void>} resolves once started.
       */
      const startRun = async (flow, text) => {
        setBusy(true);
        try {
          let input = {};
          try {
            input = text.trim().length === 0 ? {} : JSON.parse(text);
          } catch (failure) {
            throw Object.assign(new Error(`输入不是合法 JSON：${String(failure.message ?? failure)}`), { code: "input-invalid" });
          }
          const started = await postJson("/api/hnflow/start", { workspace: flow.workspace, flow: flow.id || flow.flowId || flow.name, input });
          setMessage(`已启动 ${started.runId}`);
          await reload();
        } catch (failure) {
          setError(`${failure.code ?? "run-failed"}: ${failure.message}`);
        } finally {
          setBusy(false);
        }
      };

      /**
       * Cancel or resume a run, then refresh its detail.
       * @param {'cancel'|'resume'} action - route.
       * @param {Record<string, any>} run - run summary.
       * @returns {Promise<void>} resolves once done.
       */
      const controlRun = async (action, run) => {
        setBusy(true);
        try {
          await postJson(`/api/hnflow/${action}`, { runId: run.runId });
          setMessage(action === "cancel" ? `已请求取消 ${run.runId}` : `已继续 ${run.runId}`);
          await reload();
          const full = await fetchRun(run.runId);
          setSelectedRun(full.run);
        } catch (failure) {
          setError(`${failure.code ?? `${action}-failed`}: ${failure.message}`);
        } finally {
          setBusy(false);
        }
      };

      /**
       * Submit a gate decision.
       * @param {Record<string, any>} item - inbox item.
       * @param {{decision: string, reason: string}} decision - decision.
       * @returns {Promise<void>} resolves once submitted.
       */
      const decide = async (item, decision) => {
        setBusy(true);
        try {
          await postJson("/api/hnflow/gate", { runId: item.runId, gateId: item.id, decision: decision.decision, reason: decision.reason, revision: item.revision });
          setMessage(`已提交 ${item.id}`);
          await reload();
          if (selectedRun !== null && selectedRun.runId === item.runId) {
            try {
              const full = await fetchRun(item.runId);
              setSelectedRun(full.run);
            } catch {
              // the list still reflects the new status
            }
          }
        } catch (failure) {
          setError(`${failure.code ?? "gate-failed"}: ${failure.message}`);
        } finally {
          setBusy(false);
        }
      };

      /**
       * Submit a delivery.
       * @param {Record<string, any>} item - inbox item.
       * @param {string} text - JSON payload.
       * @returns {Promise<void>} resolves once submitted.
       */
      const deliver = async (item, text) => {
        setBusy(true);
        try {
          let payload;
          try {
            payload = JSON.parse(text);
          } catch (failure) {
            throw Object.assign(new Error(`交付物不是合法 JSON：${String(failure.message ?? failure)}`), { code: "payload-invalid" });
          }
          await postJson("/api/hnflow/deliverable", { runId: item.runId, requestId: item.id, payload, revision: item.revision });
          setMessage(`已提交 ${item.id}`);
          await reload();
          if (selectedRun !== null && selectedRun.runId === item.runId) {
            try {
              const full = await fetchRun(item.runId);
              setSelectedRun(full.run);
            } catch {
              // the list still reflects the new status
            }
          }
        } catch (failure) {
          setError(`${failure.code ?? "deliver-failed"}: ${failure.message}`);
        } finally {
          setBusy(false);
        }
      };

      const groups = Array.isArray(state?.workspaces) ? state.workspaces : [];
      const runs = Array.isArray(state?.runs) ? state.runs : [];
      const inbox = Array.isArray(state?.inbox) ? state.inbox : [];
      const triggers = Array.isArray(state?.triggers) ? state.triggers : [];
      const automation = state?.automation ?? null;
      const facts = state?.facts ?? null;

      const pickFlow = async (workspace, entry) => {
        setSelectedFlow({ ...entry, workspace, definition: null });
        try {
          const resolved = await fetchFlow(workspace, entry.id || entry.flowId || entry.name);
          setSelectedFlow({ ...entry, ...resolved.flow, workspace, definition: resolved.flow.definition });
        } catch {
          // the tree entry is still shown; the canvas stays empty
        }
      };

      const pickRun = async (run) => {
        setSelectedRun({ ...run, nodes: run.nodes ?? [] });
        try {
          const full = await fetchRun(run.runId);
          setSelectedRun(full.run);
          const resolved = await fetchFlow(run.workspace, run.flowId);
          setSelectedFlow({ ...resolved.flow, workspace: run.workspace });
        } catch {
          // the summary is enough for the timeline
        }
      };

      const left = tab === "flows" ? h(FlowTree, { groups, selected: selectedFlow === null ? "" : `${selectedFlow.workspace}:${selectedFlow.id || selectedFlow.flowId}`, onPick: (workspace, entry) => void pickFlow(workspace, entry) }) : tab === "runs" ? h(RunsBoard, { runs, selected: selectedRun?.runId ?? "", onPick: (run) => void pickRun(run) }) : null;

      const right =
        tab === "flows"
          ? h(FlowPane, { flow: selectedFlow, busy, message, onRun: (flow, text) => void startRun(flow, text) })
          : tab === "runs"
            ? h(RunPane, { run: selectedRun, definition: selectedFlow?.definition ?? null, busy, onCancel: (run) => void controlRun("cancel", run), onResume: (run) => void controlRun("resume", run) })
            : h("div", { style: styles.pane }, h(InboxView, { items: inbox, busy, onGate: (item, decision) => void decide(item, decision), onDeliver: (item, text) => void deliver(item, text) }), h(AutomationPanel, { triggers, automation, facts }));

      return h(
        "div",
        { style: styles.page },
        h(
          "div",
          { style: styles.tabbar },
          ...TABS.map((entry) =>
            h(
              "button",
              { type: "button", key: entry.id, style: entry.id === tab ? { ...styles.tab, ...styles.tabActive } : styles.tab, onClick: () => setTab(entry.id) },
              `${entry.label}${entry.id === "inbox" && inbox.length > 0 ? ` (${inbox.length})` : ""}`,
            ),
          ),
          h("span", { style: { flex: "1 1 auto" } }),
          h("button", { type: "button", style: styles.linkButton, disabled: busy, onClick: () => void reload() }, "刷新"),
        ),
        state?.degraded === true ? h("div", { style: styles.errorBox }, "能力组未就绪：可以查看流程与运行，但启动会被拒绝。") : null,
        error.length > 0 ? h("div", { style: styles.errorBox }, error) : null,
        message.length > 0 ? h("div", { style: { ...styles.okBox, margin: "8px 14px" } }, message) : null,
        withBoundary(h("div", { style: styles.body }, tab === "inbox" ? null : left, right)),
      );
    }

    /**
     * The session tab: this session's runs.
     * @param {{sessionId: string, ctx: Record<string, any>}} props - session.
     * @returns {unknown} element.
     */
    function SessionView(props) {
      const [state, setState] = react.useState(null);
      const [selected, setSelected] = react.useState(null);
      const [error, setError] = react.useState("");
      react.useEffect(() => {
        void (async () => {
          try {
            const workspaces = await workspaceList(props.ctx);
            const payload = await fetchState(workspaces);
            setState(payload);
            const mine = (payload.runs ?? []).filter((run) => run.hostSessionId === props.sessionId);
            if (mine.length > 0) setSelected(mine[0]);
          } catch (failure) {
            setError(String(failure?.message ?? failure));
          }
        })();
      }, []);
      const runs = Array.isArray(state?.runs) ? state.runs.filter((run) => run.hostSessionId === props.sessionId) : [];
      return h(
        "div",
        { style: styles.page },
        h("div", { style: styles.tabbar }, h("span", { style: styles.meta }, runs.length === 0 ? "这个会话还没有运行" : `${runs.length} 次运行`)),
        error.length > 0 ? h("div", { style: styles.errorBox }, error) : null,
        runs.length === 0
          ? h("div", { style: styles.empty }, "用 `hnflow` 工具的 run 动作在这个会话里启动流程")
          : h(
              "div",
              { style: styles.body },
              h(RunsBoard, { runs, selected: selected?.runId ?? "", onPick: (run) => setSelected(run) }),
              h(RunPane, { run: selected, definition: null }),
            ),
      );
    }

    /** Inbox item ids already announced; module-level so a remount cannot repeat. */
    const announced = new Set();

    /**
     * Bottom-right notice for the first sighting of an inbox item.
     * @returns {unknown} element.
     */
    function Notifier() {
      const [notice, setNotice] = react.useState(null);
      react.useEffect(() => {
        let live = true;
        let timer = null;
        let failures = 0;
        const poll = async () => {
          try {
            const payload = await fetchInbox();
            if (!live) return;
            failures = 0;
            const fresh = [];
            for (const item of Array.isArray(payload.items) ? payload.items : []) {
              if (typeof item?.id !== "string" || announced.has(item.id)) continue;
              announced.add(item.id);
              fresh.push(item);
            }
            if (fresh.length > 0) setNotice({ item: fresh[0], extra: fresh.length - 1 });
          } catch {
            failures += 1;
          }
          if (!live) return;
          timer = setTimeout(() => void poll(), failures === 0 ? 15000 : 60000);
        };
        void poll();
        return () => {
          live = false;
          if (timer !== null) clearTimeout(timer);
        };
      }, []);
      if (notice === null) return null;
      return h(
        "div",
        { style: styles.toast, role: "status" },
        h("div", { style: { fontWeight: 600, marginBottom: "4px" } }, "HNFlow 有一项待处理"),
        h("div", { style: styles.meta }, `${notice.item.kind === "gate" ? "门禁" : "交付"} · ${notice.item.flowName ?? ""} · ${notice.item.nodeId}${notice.extra > 0 ? ` 等 ${notice.extra + 1} 条` : ""}`),
        h("div", { style: { display: "flex", gap: "6px", marginTop: "8px" } }, h("button", { type: "button", style: styles.linkButton, onClick: () => setNotice(null) }, "关闭")),
      );
    }

    /**
     * Register one slot, tolerating a host that does not declare it.
     * @param {Record<string, any>} ctx - client context.
     * @param {string} name - slot name.
     * @param {function(Record<string, any>): unknown} build - registration body.
     * @returns {boolean} whether the registration was accepted.
     */
    function registerSlot(ctx, name, build) {
      try {
        ctx.slots.inject(name, () => build(ctx.slots));
        return true;
      } catch {
        return false;
      }
    }

    /** Contexts already wired; a repeated apply must not register a second panel. */
    const wired = new WeakSet();

    /** Session-tab view id. */
    const VIEW_ID = "hnflow";

    /** Right-sidebar page type. */
    const RIGHT_KIND = "hnflow.inbox";

    /** Resident task page type. */
    const RESIDENT_KIND = "resident.tasks";

    /** Sidebar Zeus entry id. */
    const ZEUS_ENTRY_ID = "dsh-hnflow/sidebar/zeus";

    /** Resident history tab id. */
    const RESIDENT_HISTORY_VIEW = "resident.history";

    /** Resident ledger routes. */
    const RESIDENT_TASKS_PATH = "/api/resident/tasks";
    const RESIDENT_REPLY_PATH = "/api/resident/reply";
    const RESIDENT_CONFIG_PATH = "/api/resident/config";
    const RESIDENT_EPOCHS_PATH = "/api/resident/epochs";
    const RESIDENT_EPOCH_PATH = "/api/resident/epoch";
    const RESIDENT_ARCHIVE_PATH = "/api/resident/archive";
    const RESIDENT_SEGMENT_PATH = "/api/resident/segment";
    const RESIDENT_SESSION_PATH = "/api/resident/session";

    /** Overlay notice id. */
    const NOTICE_ID = "hnflow.notice";

    /**
     * Read the resident settings document.
     * @returns {Promise<Record<string, any>>} config payload.
     */
    async function readResidentConfig() {
      const response = await fetch(RESIDENT_CONFIG_PATH, { credentials: "same-origin", cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
      }
      return payload.config;
    }

    /**
     * Write the resident settings document.
     * @param {{memoryDir: string, allowInRepo: boolean}} patch - changes.
     * @returns {Promise<Record<string, any>>} config payload.
     */
    async function writeResidentConfig(patch) {
      const response = await fetch(RESIDENT_CONFIG_PATH, {
        method: "PUT",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
      }
      return payload.config;
    }

    /**
     * Fetch one resident JSON endpoint.
     * @param {string} path - URL.
     * @param {RequestInit} [init] - fetch options.
     * @returns {Promise<Record<string, any>>} payload.
     */
    async function requestResident(path, init) {
      const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...init });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.message ?? payload.code ?? `HTTP ${response.status}`);
      }
      return payload;
    }

    /**
     * Display rows for the resident settings page.
     * @param {Record<string, any>} config - settings payload.
     * @returns {{label: string, value: string}[]} rows.
     */
    function residentSettingsSummary(config) {
      const value = config ?? {};
      const source = value.envOverride === true
        ? "环境变量 DSH_RESIDENT_MEMORY_DIR 优先"
        : (value.memoryDirSource === "settings" ? "设置页" : "默认");
      return [
        { label: "生效记忆目录", value: `${value.memoryDirEffective ?? "unknown"}（${source}）` },
        { label: "常驻目录（只读）", value: value.residentDir ?? "unknown" }
      ];
    }

    /**
     * Settings page for the resident: memory location and repository opt-in.
     * @returns {unknown} React element.
     */
    function ResidentSettings() {
      const [config, setConfig] = react.useState(null);
      const [memoryDir, setMemoryDir] = react.useState("");
      const [allowInRepo, setAllowInRepo] = react.useState(false);
      const [busy, setBusy] = react.useState(false);
      const [message, setMessage] = react.useState("");

      /**
       * Load the current settings.
       * @returns {Promise<void>} resolves once rendered.
       */
      const load = async () => {
        try {
          const next = await readResidentConfig();
          setConfig(next);
          setMemoryDir(typeof next.memoryDir === "string" ? next.memoryDir : "");
          setAllowInRepo(next.allowInRepo === true);
          setMessage("");
        } catch (failure) {
          setMessage(String(failure?.message ?? failure));
        }
      };

      react.useEffect(() => { void load(); }, []);

      /**
       * Save the draft and show the effective result.
       * @returns {Promise<void>} resolves once saved.
       */
      const save = async () => {
        setBusy(true);
        try {
          const next = await writeResidentConfig({ memoryDir, allowInRepo });
          setConfig(next);
          setMemoryDir(typeof next.memoryDir === "string" ? next.memoryDir : "");
          setMessage(next.envOverride === true ? "已保存；环境变量仍覆盖生效目录" : "已保存");
        } catch (failure) {
          setMessage(String(failure?.message ?? failure));
        } finally {
          setBusy(false);
        }
      };

      if (config === null) {
        return h("div", { className: "hnflow-resident-settings" }, [
          h("h3", { key: "title" }, "常驻 Agent"),
          h("p", { key: "message" }, message.length > 0 ? message : "读取设置…")
        ]);
      }

      return h("div", { className: "hnflow-resident-settings" }, [
        h("h3", { key: "title" }, "常驻 Agent"),
        h("p", { key: "hint" }, "记忆目录留空则用默认位置。切换后新记忆写入新目录，旧文件不迁移。"),
        h("label", { key: "path", style: { display: "block", marginTop: "8px" } }, [
          h("span", { key: "label" }, "记忆目录（绝对路径）"),
          h("input", {
            key: "input",
            type: "text",
            value: memoryDir,
            placeholder: config.memoryDirEffective ?? "",
            onChange: (event) => setMemoryDir(event.target.value),
            style: { width: "100%", marginTop: "4px" }
          })
        ]),
        h("label", { key: "repo", style: { display: "flex", gap: "6px", marginTop: "8px", alignItems: "center" } }, [
          h("input", {
            key: "check",
            type: "checkbox",
            checked: allowInRepo,
            onChange: (event) => setAllowInRepo(event.target.checked)
          }),
          h("span", { key: "text" }, "允许把记忆放在代码仓库内")
        ]),
        ...residentSettingsSummary(config).map((row) => h("p", {
          key: row.label,
          style: { margin: "4px 0", fontSize: "12px", opacity: 0.8 }
        }, `${row.label}：${row.value}`)),
        h("div", { key: "actions", style: { marginTop: "8px" } }, [
          h("button", { key: "save", type: "button", disabled: busy, onClick: () => { void save(); } }, busy ? "保存中…" : "保存"),
          h("span", { key: "message", style: { marginLeft: "8px" } }, message)
        ])
      ]);
    }

    /**
     * Archived-segment list and reader for the resident conversation.
     * @param {Record<string, any>} props - `sessionId` of the displayed resident.
     * @returns {unknown} React element.
     */
    function ResidentHistory(props) {
      const sessionId = typeof props.sessionId === "string" ? props.sessionId : "";
      const [epochs, setEpochs] = react.useState([]);
      const [selected, setSelected] = react.useState(0);
      const [epoch, setEpoch] = react.useState(null);
      const [busy, setBusy] = react.useState(false);
      const [message, setMessage] = react.useState("");

      /**
       * Refresh the segment list.
       * @returns {Promise<void>} resolves once rendered.
       */
      const load = async () => {
        try {
          const payload = await requestResident(`${RESIDENT_EPOCHS_PATH}?limit=50`);
          setEpochs(Array.isArray(payload.epochs) ? payload.epochs : []);
          setMessage("");
          return true;
        } catch (failure) {
          setMessage(String(failure?.message ?? failure));
          return false;
        }
      };

      react.useEffect(() => {
        setSelected(0);
        setEpoch(null);
        setMessage("");
        void load();
      }, [sessionId]);

      /**
       * Read one page of a segment.
       * @param {number} id - epoch id.
       * @param {number} offset - item offset.
       * @returns {Promise<void>} resolves once rendered.
       */
      const open = async (id, offset = 0) => {
        if (busy) return;
        setBusy(true);
        try {
          const payload = await requestResident(`${RESIDENT_EPOCH_PATH}?id=${id}&offset=${offset}&limit=20`);
          setSelected(id);
          setEpoch(payload.epoch ?? null);
          setMessage("");
        } catch (failure) {
          setMessage(String(failure?.message ?? failure));
        } finally {
          setBusy(false);
        }
      };

      /**
       * Archive the displayed segment, then refresh.
       * @returns {Promise<void>} resolves once archived.
       */
      const archive = async () => {
        if (sessionId.length === 0 || busy) return;
        setBusy(true);
        try {
          await requestResident(RESIDENT_ARCHIVE_PATH, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId })
          });
          const refreshed = await load();
          if (refreshed) setMessage("已归档");
        } catch (failure) {
          setMessage(String(failure?.message ?? failure));
        } finally {
          setBusy(false);
        }
      };

      const segment = async () => {
        if (sessionId.length === 0 || busy) return;
        setBusy(true);
        try {
          const payload = await requestResident(RESIDENT_SEGMENT_PATH, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId })
          });
          const next = typeof payload.sessionId === "string" ? payload.sessionId : "";
          let opened = false;
          try {
            const workspace = typeof props.ctx?.get === "function"
              ? (props.ctx.get("uiWorkspace") ?? props.ctx.uiWorkspace)
              : props.ctx?.uiWorkspace;
            if (typeof workspace?.openSession === "function" && next.length > 0) {
              workspace.openSession(next);
              opened = true;
            }
          } catch {
            // the history page still reports the new session id below
          }
          if (opened) return;
          const refreshed = await load();
          if (refreshed) {
            setMessage(payload.seeded === false ? `已归档，新段 ${next}；种子未注入` : `已归档，新段 ${next}`);
          }
        } catch (failure) {
          setMessage(String(failure?.message ?? failure));
        } finally {
          setBusy(false);
        }
      };

      const rows = epochs.map((item) => h("button", {
        key: item.id,
        type: "button",
        onClick: () => { void open(item.id); },
        style: {
          display: "block",
          width: "100%",
          textAlign: "left",
          marginTop: "4px",
          padding: "6px",
          border: item.id === selected ? "1px solid currentColor" : "1px solid transparent",
          background: "transparent",
          cursor: "pointer"
        }
      }, [
        h("strong", { key: "time" }, item.createdAt),
        h("span", { key: "count", style: { opacity: 0.7, marginLeft: "8px" } }, `${item.messages} 条`),
        h("div", { key: "summary", style: { fontSize: "12px", opacity: 0.8 } }, item.summary)
      ]));

      const items = Array.isArray(epoch?.items) ? epoch.items : [];
      const messages = items.map((item, index) => h("div", {
        key: `${index}-${item.role}`,
        style: { marginTop: "8px" }
      }, [
        h("strong", { key: "role" }, item.role === "user" ? "你" : "常驻"),
        h("div", { key: "text", style: { whiteSpace: "pre-wrap", marginTop: "2px" } }, item.text)
      ]));

      return h("div", { className: "hnflow-resident-history", style: { padding: "12px" } }, [
        h("div", { key: "head", style: { display: "flex", gap: "8px", alignItems: "center" } }, [
          h("h3", { key: "title", style: { margin: 0 } }, "历史"),
          h("button", { key: "archive", type: "button", disabled: busy || sessionId.length === 0, onClick: () => { void archive(); } }, busy ? "归档中…" : "归档当前段"),
          h("button", { key: "segment", type: "button", disabled: busy || sessionId.length === 0, onClick: () => { void segment(); } }, "归档并开新段")
        ]),
        h("p", { key: "hint", style: { fontSize: "12px", opacity: 0.7 } }, "归档是当前段的快照；开新段会新建 resident 会话并切过去。"),
        message.length > 0 ? h("p", { key: "message" }, message) : null,
        rows.length === 0 ? h("p", { key: "empty" }, "还没有归档段。") : h("div", { key: "rows" }, rows),
        epoch === null ? null : h("div", { key: "reader", style: { marginTop: "12px", borderTop: "1px solid rgba(127,127,127,0.3)", paddingTop: "8px" } }, [
          h("div", { key: "meta", style: { fontSize: "12px", opacity: 0.7 } }, `${epoch.createdAt} · ${epoch.messages} 条`),
          ...messages,
          epoch.nextOffset === null ? null : h("button", {
            key: "more",
            type: "button",
            style: { marginTop: "8px" },
            onClick: () => { void open(epoch.id, epoch.nextOffset); }
          }, "下一批")
        ])
      ]);
    }

    /**
     * Render the resident task ledger as cards.
     *
     * The page is read/reply only: dispatch, approvals and worker transcripts
     * stay in their own surfaces. It polls the ledger instead of holding a
     * model turn open.
     * @param {Record<string, any>} props - slot props.
     * @returns {unknown} React element.
     */
    function ResidentPage(props) {
      const ctx = props.ctx;
      const scope = residentSessionScope(ctx);
      const sessionId = typeof props.sessionId === "string" && props.sessionId.length > 0
        ? props.sessionId
        : (mainSessionId(scope) ?? "");
      const preset = typeof props.useProjection === "function"
        ? props.useProjection("agentPreset")
        : (sessionId.length > 0 ? sessionPreset(scope, sessionId) : null);
      const [tasks, setTasks] = react.useState([]);
      const [error, setError] = react.useState("");
      const [note, setNote] = react.useState("");
      const [selected, setSelected] = react.useState("");
      const [draft, setDraft] = react.useState("");
      const [busy, setBusy] = react.useState(false);

      /**
       * Reload the ledger.
       * @returns {Promise<void>} resolves once rendered.
       */
      const reload = async () => {
        if (preset !== null && preset !== "resident") return;
        try {
          const payload = await requestJson(RESIDENT_TASKS_PATH);
          setTasks(Array.isArray(payload.tasks) ? payload.tasks : []);
          setError("");
        } catch (failure) {
          setError(String(failure?.message ?? failure));
        }
      };

      react.useEffect(() => {
        if (preset !== null && preset !== "resident") return undefined;
        void reload();
        const timer = window.setInterval(() => { void reload(); }, 4000);
        return () => { window.clearInterval(timer); };
      }, [preset]);

      /**
       * Send the human reply to one card.
       * @param {Record<string, any>} task - selected task.
       * @returns {Promise<void>} resolves once sent.
       */
      const sendReply = async (task) => {
        const text = draft.trim();
        if (text.length === 0) return;
        setBusy(true);
        try {
          const result = await requestJson(RESIDENT_REPLY_PATH, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ taskId: task.id, text, ...(sessionId.length > 0 ? { sessionId } : {}) }),
          });
          setDraft("");
          setNote(result.woke === true ? "已回复并唤醒常驻会话" : `已回复（未唤醒：${result.wakeReason ?? "unknown"}）`);
          await reload();
        } catch (failure) {
          setError(`${failure.code ?? "reply-failed"}: ${failure.message}`);
        } finally {
          setBusy(false);
        }
      };

      const opener = residentWorkspace(ctx);

      /**
       * Switch the main view to a worker session when the host exposes it.
       * @param {string} worker - worker session id.
       * @returns {void}
       */
      const openWorker = (worker) => {
        if (typeof opener?.openSession === "function") {
          try {
            opener.openSession(worker);
          } catch (failure) {
            setError(`打开会话失败：${String(failure?.message ?? failure)}`);
          }
          return;
        }
        setError("宿主没有打开会话的接口；请到会话列表打开该 worker。");
      };

      if (preset !== null && preset !== "resident") {
        return h("div", { style: styles.empty }, "只在常驻（resident）会话显示任务。");
      }

      return h("div", { style: styles.page },
        h("div", { style: styles.tabbar },
          h("span", { style: { fontSize: "13px", fontWeight: 600 } }, "任务"),
          h("button", { style: styles.linkButton, onClick: () => { void reload(); } }, busy ? "刷新中…" : "刷新"),
        ),
        note.length > 0 ? h("div", { style: styles.okBox }, note) : null,
        error.length > 0 ? h("div", { style: styles.errorBox }, error) : null,
        h("div", { style: styles.pane },
          tasks.length === 0
            ? h("div", { style: styles.empty }, "还没有任务。常驻会话用 resident_task 建一条。")
            : tasks.map((task) => h("div", { key: task.id, style: styles.card },
              h("div", { style: styles.cardTitle }, `${task.id} ${task.title}`),
              h("div", { style: styles.meta }, residentCardLines(task).join(" · ")),
              typeof task.brief === "string" && task.brief.length > 0 ? h("div", { style: styles.meta }, task.brief) : null,
              h("div", { style: { display: "flex", gap: "8px", alignItems: "center" } },
                residentWorkerId(task) !== ""
                  ? h("button", {
                    style: { ...styles.button, opacity: typeof opener?.openSession === "function" ? 1 : 0.5 },
                    disabled: typeof opener?.openSession !== "function",
                    title: typeof opener?.openSession === "function" ? "在主机视图中打开该 worker" : "宿主没有打开会话的接口",
                    onClick: () => { openWorker(residentWorkerId(task)); },
                  }, "打开 worker")
                  : null,
                h("button", { style: styles.button, onClick: () => { setSelected(selected === task.id ? "" : task.id); setNote(""); } }, selected === task.id ? "收起" : "回复"),
              ),
              selected === task.id
                ? h("div", { style: { display: "flex", flexDirection: "column", gap: "6px" } },
                  h("textarea", { style: styles.input, value: draft, placeholder: "回复这条任务…", onChange: (event) => { setDraft(event.target.value); } }),
                  h("button", { style: styles.buttonPrimary, disabled: busy || draft.trim().length === 0, onClick: () => { void sendReply(task); } }, busy ? "发送中…" : "发送回复"),
                )
                : null,
            )),
        ),
      );
    }

    /**
     * Read the session services the right-pane tab does not inject directly.
     * @param {Record<string, any>} ctx - client context.
     * @returns {{sessions?: any, uiSession?: any}} available services.
     */
    function residentSessionScope(ctx) {
      /**
       * Read one service defensively.
       * @param {string} name - service name.
       * @returns {any} service or undefined.
       */
      const read = (name) => {
        try {
          const viaGet = typeof ctx.get === "function" ? ctx.get(name) : undefined;
          if (viaGet !== undefined) return viaGet;
        } catch {
          // fall through to the injected property
        }
        try {
          return ctx[name];
        } catch {
          return undefined;
        }
      };
      return { sessions: read("sessions"), uiSession: read("uiSession") };
    }

    /**
     * Read the host workspace opener without tripping Cordis' uninjected-access
     * guard.
     * @param {Record<string, any>} ctx - client context.
     * @returns {Record<string, any> | undefined} service when present.
     */
    function residentWorkspace(ctx) {
      try {
        const viaGet = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : undefined;
        if (viaGet !== undefined) return viaGet;
      } catch {
        // fall through to the injected property
      }
      try {
        return ctx.uiWorkspace;
      } catch {
        return undefined;
      }
    }

    /**
     * One card's status flags.
     * @param {Record<string, any>} task - ledger task.
     * @returns {string[]} pieces.
     */
    function residentCardLines(task) {
      const pieces = [String(task.status ?? "queued")];
      const worker = residentWorkerId(task);
      if (worker.length > 0) pieces.push(`worker ${worker}`);
      if (task.unread === true) pieces.push("未读");
      if (task.pendingApproval === true) pieces.push("待批");
      if (task.lastEvent && typeof task.lastEvent.text === "string") pieces.push(task.lastEvent.text);
      return pieces;
    }

    /**
     * Read a worker session id from the P0 string or P1 object shape.
     * @param {Record<string, any>} task - ledger task.
     * @returns {string} session id or ''.
     */
    function residentWorkerId(task) {
      if (typeof task?.worker === "string") return task.worker;
      if (typeof task?.worker?.sessionId === "string") return task.worker.sessionId;
      return "";
    }

    /**
     * Latest resident session in a session-list snapshot.
     *
     * The sidebar row offers one entry, so the most recently updated resident
     * session wins; equal timestamps fall back to the id so a refresh cannot
     * reorder the choice.
     * @param {Record<string, any>} snapshot - `sessions.list` snapshot.
     * @returns {Record<string, any> | undefined} resident session.
     */
    function latestResidentSession(snapshot) {
      const sessions = Object.values(snapshot?.byId ?? {});
      return sessions
        .filter((session) => session && typeof session.id === "string" && session.projectionValues?.agentPreset === "resident")
        .sort((left, right) => Number(right.updatedAt ?? 0) - Number(left.updatedAt ?? 0) || String(left.id).localeCompare(String(right.id)))[0];
    }

    /**
     * Resolve the Zeus entry's target and availability.
     *
     * The entry can create a resident session without any workspace, so only
     * the session navigator is required; the route decides where the session's
     * cwd comes from.
     * @param {Record<string, any>} ctx - client context.
     * @returns {{latestId: string | null, canOpen: boolean, disabled: boolean, reason: string}} entry state.
     */
    function zeusEntryState(ctx) {
      const workspace = residentWorkspace(ctx);
      let snapshot;
      let sessionError = false;
      try {
        snapshot = residentSessionScope(ctx).sessions?.list?.getSnapshot?.();
      } catch {
        sessionError = true;
        snapshot = undefined;
      }
      const latest = latestResidentSession(snapshot);
      const canOpen = typeof workspace?.openSession === "function";
      const disabled = workspace === undefined || sessionError || !canOpen;
      let reason = "";
      if (workspace === undefined) reason = "宿主未提供会话导航";
      else if (sessionError) reason = "会话列表不可用";
      else if (!canOpen) reason = "宿主不支持打开会话";
      return { latestId: latest?.id ?? null, canOpen, disabled, reason };
    }

    /**
     * Refresh the client session catalog before opening a host-created session.
     *
     * `openSession` retains a session through the client catalog; a session
     * created by the Host is not in it until the list is refreshed.
     * @param {Record<string, any>} ctx - client context.
     * @returns {Promise<void>} refresh finished or failed.
     */
    async function refreshResidentSessions(ctx) {
      try {
        await residentSessionScope(ctx).sessions?.refresh?.();
      } catch {
        // A stale catalog is better than blocking the open attempt.
      }
    }

    /**
     * Whether a session already belongs to any workspace in the client snapshot.
     * A session created before Zeus learned to attach sessions is missing here,
     * so the entry asks the route to fill the membership before opening.
     * @param {Record<string, any>} ctx - client context.
     * @param {string} sessionId - session to check.
     * @returns {boolean} true when a workspace already lists it.
     */
    function residentWorkspaceMember(ctx, sessionId) {
      try {
        const items = ctx.get?.("workspaces")?.list?.getSnapshot?.()?.items;
        return Array.isArray(items)
          && items.some((item) => Array.isArray(item?.sessionIds) && item.sessionIds.includes(sessionId));
      } catch {
        return false;
      }
    }

    /**
     * Refresh the client workspace snapshot after the host registers or attaches
     * a workspace. The unary create is idempotent and merges the authoritative
     * membership row before the conversation view decides it has no workspace.
     * @param {Record<string, any>} ctx - client context.
     * @param {string} cwd - workspace path.
     * @returns {Promise<void>} refresh finished.
     */
    async function refreshResidentWorkspace(ctx, cwd) {
      const workspaces = ctx.get?.("workspaces");
      if (typeof cwd !== "string" || cwd.length === 0 || typeof workspaces?.create !== "function") return;
      try {
        await workspaces.create({ path: cwd });
      } catch {
        // The session is already attached on the host; a stale row is not fatal.
      }
    }

    /**
     * Read a resident session's last durable cwd from the client catalog.
     * The host keeps sessions across restarts, but their agent may not be live;
     * the session row still carries the cwd needed to rebuild workspace membership.
     * @param {Record<string, any>} ctx - client context.
     * @param {string} sessionId - session to inspect.
     * @returns {string | undefined} absolute cwd when known.
     */
    function residentSessionCwd(ctx, sessionId) {
      try {
        const cwd = residentSessionScope(ctx).sessions?.list?.getSnapshot?.()?.byId?.[sessionId]?.cwd;
        return typeof cwd === "string" && cwd.length > 0 ? cwd : undefined;
      } catch {
        return undefined;
      }
    }

    /**
     * Open a resident session, refreshing the catalog once if the id is not
     * known yet. A created session reaches the client catalog only after a
     * refresh, and a stale row may need one retry after it was deleted.
     * @param {Record<string, any>} ctx - client context.
     * @param {string} sessionId - session to open.
     * @returns {Promise<void>} open finished.
     */
    async function openResidentSession(ctx, sessionId) {
      const workspace = residentWorkspace(ctx);
      try {
        await workspace.openSession(sessionId);
      } catch (first) {
        await refreshResidentSessions(ctx);
        try {
          await workspace.openSession(sessionId);
        } catch {
          throw first;
        }
      }
    }

    /**
     * Enter the latest resident session, or create and open one when none exists.
     * @param {Record<string, any>} ctx - client context.
     * @returns {Promise<{sessionId: string, created: boolean} | undefined>} opened session.
     */
    async function openZeus(ctx) {
      let state = zeusEntryState(ctx);
      if (state.disabled) return undefined;
      if (state.latestId === null) {
        await refreshResidentSessions(ctx);
        state = zeusEntryState(ctx);
        if (state.disabled) return undefined;
      }
      const member = state.latestId !== null && residentWorkspaceMember(ctx, state.latestId);
      if (state.latestId !== null && member) {
        await openResidentSession(ctx, state.latestId);
        return { sessionId: state.latestId, created: false };
      }
      const cwd = state.latestId === null ? undefined : residentSessionCwd(ctx, state.latestId);
      const request = state.latestId === null
        ? {}
        : { sessionId: state.latestId, ...(cwd === undefined ? {} : { cwd }) };
      const result = await postJson(RESIDENT_SESSION_PATH, request);
      await refreshResidentWorkspace(ctx, result.cwd);
      await refreshResidentSessions(ctx);
      await openResidentSession(ctx, result.sessionId);
      return { sessionId: result.sessionId, created: result.created === true };
    }

    /**
     * The resident entry that shares the New Session row.
     *
     * The slot owner hands the row's `wide` flag and the original button as
     * `children`; a `display: contents` layer keeps both as direct flex items
     * so the host row's wide/collapsed layout still applies.
     * @param {Record<string, any>} props - slot props (`ctx`, `wide`, `children`).
     * @returns {any} entry node.
     */
    function ZeusEntry(props) {
      const ctx = props.ctx ?? {};
      const state = zeusEntryState(ctx);
      const wide = props.wide === true;
      const [creating, setCreating] = react.useState(false);
      const [error, setError] = react.useState("");
      const busy = react.useRef(false);
      const disabled = state.disabled || creating;
      const title = error
        || (creating
          ? "正在打开 Zeus 常驻会话"
          : state.disabled
            ? state.reason
            : state.latestId === null
              ? "新建 Zeus 常驻会话"
              : "打开 Zeus 常驻会话");
      const enter = async () => {
        if (state.disabled || busy.current) return;
        busy.current = true;
        setCreating(true);
        setError("");
        try {
          await openZeus(ctx);
        } catch (failure) {
          setError(String(failure?.message ?? failure));
        } finally {
          busy.current = false;
          setCreating(false);
        }
      };
      const button = h(
        "button",
        {
          type: "button",
          disabled,
          title,
          "aria-label": "Zeus",
          onClick: enter,
          style: {
            alignItems: "center",
            background: "var(--dsw-alias-button-elevated-fill, transparent)",
            border: "0.5px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.24))",
            borderRadius: "var(--dsw-radius-md, 8px)",
            color: "var(--dsw-alias-label-primary)",
            cursor: disabled ? "not-allowed" : "pointer",
            display: "flex",
            flex: "0 0 auto",
            gap: "6px",
            height: "38px",
            justifyContent: "center",
            opacity: disabled ? 0.5 : 1,
            padding: wide ? "0 10px" : "0",
            width: wide ? "auto" : "38px",
          },
        },
        h(
          "span",
          {
            "aria-hidden": "true",
            style: {
              alignItems: "center",
              background: "linear-gradient(135deg, #6d5efc, #16a3a3)",
              borderRadius: "50%",
              color: "#fff",
              display: "inline-flex",
              fontSize: "12px",
              fontWeight: 700,
              height: "20px",
              justifyContent: "center",
              width: "20px",
            },
          },
          "Z",
        ),
        wide ? h("span", { style: { fontSize: "13px", whiteSpace: "nowrap" } }, "Zeus") : null,
      );
      return h(
        "div",
        { style: { display: "contents" } },
        button,
        props.children ?? null,
      );
    }

    /**
     * The resident task tab type registration.
     * @returns {Record<string, any>} definition.
     */
    function residentTabDefinition() {
      return {
        id: RESIDENT_KIND,
        kind: RESIDENT_KIND,
        priority: "extension",
        title: () => "任务",
        guide: [{ id: "resident-tasks", order: 60, title: () => "常驻任务", description: () => "任务卡片、回复与 worker 入口" }],
      };
    }

    /**
     * The right-sidebar tab type registration.
     * @returns {Record<string, any>} definition.
     */
    function rightTabDefinition() {
      return {
        id: RIGHT_KIND,
        kind: RIGHT_KIND,
        priority: "extension",
        title: () => "HNFlow",
        guide: [{ id: "inbox", kind: RIGHT_KIND, title: () => "HNFlow 收件箱", description: () => "门禁与人工交付" }],
      };
    }

    /**
     * Read the agent-preset projection of one session.
     *
     * The session's own projection face is the source the standard
     * `useProjection` hook reads, and it is live: switching the mode of the
     * displayed session publishes here. The list row only carries a summary
     * value once that session has been opened, so it is the fallback, never the
     * source.
     * @param {any} scope - injected `sessions` and `uiSession` services.
     * @param {string|null} sessionId - displayed session.
     * @returns {string|null} preset id, or null while unknown.
     */
    function sessionPreset(scope, sessionId) {
      if (typeof sessionId !== "string" || sessionId.length === 0) return null;
      try {
        const face = scope.sessions?.binding?.(sessionId)?.session?.projections?.faceOf?.("agentPreset");
        const live = face && typeof face.getSnapshot === "function" ? face.getSnapshot() : undefined;
        if (typeof live === "string" || live === null) return live;
      } catch {
        // the binding is not materialized yet: read the list row below
      }
      const snapshot = scope.sessions?.list?.getSnapshot?.() ?? null;
      const value = snapshot?.byId?.[sessionId]?.projectionValues?.agentPreset;
      return typeof value === "string" || value === null ? value : null;
    }

    /**
     * Session the main view displays.
     *
     * `uiSession` follows the retained main view; its own fallback picks the row
     * the main view retains, which keeps the tab tied to what the user sees.
     * @param {any} scope - injected `sessions` and `uiSession` services.
     * @returns {string|null} session id, or null when no session is open.
     */
    function mainSessionId(scope) {
      const current = scope.uiSession?.adapter?.current?.getSnapshot?.();
      if (current && typeof current.key === "string" && current.key.length > 0) return current.key;
      const snapshot = scope.sessions?.list?.getSnapshot?.() ?? null;
      const ids = Array.isArray(snapshot?.ids) ? snapshot.ids : [];
      const held = ids.find((id) => (snapshot?.byId?.[id]?.retainedBy?.mainView ?? 0) > 0);
      return typeof held === "string" ? held : null;
    }

    /** Session-scoped slot that decorates one Markdown code fence. */
    const MERMAID_FENCE_NAME = "conversation.chat.markdown.fence";
    /** Stable id for this language layer. */
    const MERMAID_FENCE_ID = "dsh-hnflow/fence/mermaid";
    /** Chunk filename; the host only loads names matching client.<name>.js. */
    const MERMAID_CHUNK = "./client.mermaid.js";

    /** The chunk loader bound by `apply`, or null in hosts without one. */
    let mermaidChunkRequire = null;
    /** One in-flight chunk load shared by every fence. */
    let mermaidLoad = null;
    /** Theme the mermaid instance was initialized with. */
    let mermaidTheme = null;
    /** Monotonic render id, kept outside React so two fences never collide. */
    let mermaidSeq = 0;

    /**
     * Registration for the language-keyed fence slot.
     * @returns {Record<string, string>} slot entry.
     */
    function mermaidFenceDefinition() {
      return { name: MERMAID_FENCE_NAME, key: "mermaid", id: MERMAID_FENCE_ID };
    }

    /**
     * Load the mermaid chunk once and return its namespace.
     * @returns {Promise<Record<string, any>>} mermaid api.
     */
    function loadMermaid() {
      if (mermaidLoad !== null) return mermaidLoad;
      mermaidLoad = Promise.resolve()
        .then(() => {
          if (mermaidChunkRequire === null) throw new Error("chunk loader unavailable");
          return mermaidChunkRequire(MERMAID_CHUNK);
        })
        .then((loaded) => {
          const api = loaded?.default ?? loaded?.mermaid ?? globalThis.mermaid ?? loaded;
          if (!api || typeof api.initialize !== "function" || typeof api.render !== "function") {
            throw new Error("mermaid chunk has no renderer");
          }
          return api;
        })
        .catch((error) => {
          mermaidLoad = null;
          throw error;
        });
      return mermaidLoad;
    }

    /**
     * Reject content that mermaid must not execute or fetch.
     * @param {unknown} source - fence body.
     * @returns {{code: string, reason: string|null}} cleaned code and refusal reason.
     */
    function sanitizeMermaid(source) {
      const original = typeof source === "string" ? source : "";
      const code = original.replace(/^\s*%%\{.*?\}%%\s*$/gmu, "").trim();
      if (code.length === 0) return { code, reason: "空图" };
      if (code.length > 20000) return { code, reason: "图过大" };
      if (/\b(?:image|img)\b/iu.test(code)) return { code, reason: "不支持外部图片" };
      if (/\bclick\b/iu.test(code)) return { code, reason: "不支持 click 指令" };
      return { code, reason: null };
    }

    /**
     * Pick the mermaid theme from the document's current mode.
     * @returns {"dark"|"default"} mermaid theme name.
     */
    function mermaidThemeName() {
      try {
        const root = document?.documentElement;
        const explicit = root?.dataset?.theme ?? root?.dataset?.colorMode;
        if (explicit === "dark") return "dark";
        if (explicit === "light") return "default";
        if (root?.classList?.contains("dark")) return "dark";
        if (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
      } catch {
        // no document (SSR or a partial host): keep the light theme
      }
      return "default";
    }

    /** Remove the temporary nodes mermaid leaves when `render` throws. */
    function clearMermaidRender(renderId) {
      if (typeof document === "undefined") return;
      for (const prefix of ["d", "i"]) {
        try {
          document.getElementById(prefix + renderId)?.remove();
        } catch {
          // the render host may already be gone
        }
      }
    }

    /** Fence layer: source while streaming, SVG after settle, controls when drawn. */
    const mermaidFenceStyles = {
      root: { display: "flex", flexDirection: "column", gap: "6px", minWidth: 0 },
      toolbar: { display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" },
      button: {
        height: "24px",
        padding: "0 8px",
        borderRadius: "var(--dsw-radius-sm, 6px)",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.28))",
        background: "transparent",
        color: "var(--dsw-alias-label-secondary, inherit)",
        fontFamily: "inherit",
        fontSize: "12px",
        lineHeight: "20px",
        cursor: "pointer"
      },
      active: { background: "var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.18))" },
      viewport: {
        position: "relative",
        overflow: "hidden",
        minHeight: "120px",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.28))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        cursor: "grab",
        touchAction: "none"
      },
      canvas: { transformOrigin: "0 0", width: "max-content", padding: "12px" },
      source: { minWidth: 0 },
      note: { color: "var(--dsw-alias-label-tertiary, inherit)", fontSize: "12px" }
    };

    /**
     * Decorate `mermaid` fences in the Chat flow.
     * @param {Record<string, any>} props - `code`, `streaming` and the plain code block.
     * @returns {any} React element.
     */
    function MermaidFenceLayer(props) {
      const code = typeof props.code === "string" ? props.code : "";
      const streaming = props.streaming === true;
      const [view, setView] = react.useState("source");
      const [svg, setSvg] = react.useState("");
      const [failure, setFailure] = react.useState(null);
      const [scale, setScale] = react.useState(1);
      const [offset, setOffset] = react.useState({ x: 0, y: 0 });
      const drag = react.useRef({ active: false, x: 0, y: 0, ox: 0, oy: 0 });
      const viewportRef = react.useRef(null);
      const drawn = !streaming && failure === null && svg.length > 0;

      react.useEffect(() => {
        const node = viewportRef.current;
        if (node === null || !drawn || view !== "diagram") return undefined;
        const onWheel = (event) => {
          event.preventDefault();
          setScale((current) => Math.min(4, Math.max(0.4, current * (event.deltaY < 0 ? 1.1 : 0.9))));
        };
        node.addEventListener("wheel", onWheel, { passive: false });
        return () => node.removeEventListener("wheel", onWheel);
      }, [drawn, view]);

      react.useEffect(() => {
        if (streaming) {
          setSvg("");
          setFailure(null);
          setView("source");
          return undefined;
        }
        const cleaned = sanitizeMermaid(code);
        if (cleaned.reason !== null) {
          setSvg("");
          setFailure(cleaned.reason);
          setView("source");
          return undefined;
        }
        let cancelled = false;
        const renderId = `dsh-mermaid-${++mermaidSeq}`;
        setFailure(null);
        setSvg("");
        setScale(1);
        setOffset({ x: 0, y: 0 });
        loadMermaid()
          .then(async (api) => {
            const theme = mermaidThemeName();
            if (mermaidTheme !== theme) {
              api.initialize({
                startOnLoad: false,
                securityLevel: "strict",
                maxTextSize: 20000,
                maxEdges: 500,
                theme
              });
              mermaidTheme = theme;
            }
            const rendered = await api.render(renderId, cleaned.code);
            if (!cancelled) {
              setSvg(rendered.svg);
              setView("diagram");
            }
          })
          .catch((error) => {
            clearMermaidRender(renderId);
            if (!cancelled) {
              setSvg("");
              setFailure(error instanceof Error ? error.message : String(error));
              setView("source");
            }
          });
        return () => {
          cancelled = true;
          clearMermaidRender(renderId);
        };
      }, [code, streaming]);

      const zoom = (factor) => {
        setScale((current) => Math.min(4, Math.max(0.4, current * factor)));
      };
      const onPointerDown = (event) => {
        if (!drawn) return;
        drag.current = { active: true, x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        event.currentTarget.style.cursor = "grabbing";
      };
      const onPointerMove = (event) => {
        if (!drag.current.active) return;
        setOffset({
          x: drag.current.ox + event.clientX - drag.current.x,
          y: drag.current.oy + event.clientY - drag.current.y
        });
      };
      const onPointerUp = (event) => {
        if (!drag.current.active) return;
        drag.current.active = false;
        event.currentTarget.releasePointerCapture?.(event.pointerId);
        event.currentTarget.style.cursor = "grab";
      };

      return h(
        "div",
        { style: mermaidFenceStyles.root },
        h(
          "div",
          { style: mermaidFenceStyles.toolbar },
          h(
            "button",
            {
              type: "button",
              style: { ...mermaidFenceStyles.button, ...(view === "diagram" && drawn ? mermaidFenceStyles.active : {}) },
              "aria-pressed": view === "diagram" && drawn,
              disabled: !drawn,
              onClick: () => setView("diagram")
            },
            "图"
          ),
          h(
            "button",
            {
              type: "button",
              style: { ...mermaidFenceStyles.button, ...(view === "source" || !drawn ? mermaidFenceStyles.active : {}) },
              "aria-pressed": view === "source" || !drawn,
              onClick: () => setView("source")
            },
            "源码"
          ),
          drawn
            ? h(
                "span",
                { style: { display: "inline-flex", gap: "4px" } },
                h("button", { type: "button", style: mermaidFenceStyles.button, onClick: () => zoom(1.2), title: "放大" }, "+"),
                h("button", { type: "button", style: mermaidFenceStyles.button, onClick: () => zoom(1 / 1.2), title: "缩小" }, "−"),
                h(
                  "button",
                  {
                    type: "button",
                    style: mermaidFenceStyles.button,
                    onClick: () => {
                      setScale(1);
                      setOffset({ x: 0, y: 0 });
                    },
                    title: "复位"
                  },
                  "复位"
                )
              )
            : null
        ),
        failure !== null ? h("div", { style: mermaidFenceStyles.note }, `mermaid 未渲染：${failure}`) : null,
        drawn && view === "diagram"
          ? h(
              "div",
              {
                style: mermaidFenceStyles.viewport,
                ref: viewportRef,
                role: "group",
                "aria-label": "mermaid 图",
                onPointerDown,
                onPointerMove,
                onPointerUp,
                onPointerCancel: onPointerUp
              },
              h("div", {
                style: {
                  ...mermaidFenceStyles.canvas,
                  transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`
                },
                role: "img",
                "aria-label": "mermaid 图",
                dangerouslySetInnerHTML: { __html: svg }
              })
            )
          : h("div", { style: mermaidFenceStyles.source }, props.children ?? h("pre", null, code))
      );
    }

    /**
     * Client plugin body.
     * @param {Record<string, any>} ctx - client context.
     * @returns {void}
     */
    function apply(ctx) {
      if (wired.has(ctx)) return;
      wired.add(ctx);

      mermaidChunkRequire = typeof require?.async === "function" ? (name) => require.async(name) : null;
      try {
        ctx.slots.inject(MERMAID_FENCE_NAME, () => ctx.slots.register(mermaidFenceDefinition(), MermaidFenceLayer));
      } catch {
        // profiles without the Chat flow keep the rest of the surface
      }

      registerSlot(ctx, "sidebar.panellist", (slots) => slots.register({ name: "sidebar.panellist", id: PANEL_ID, order: 15, label: () => "HNFlow" }));
      registerSlot(ctx, "main", (slots) => slots.register({ name: "main", key: PANEL_ID, inject: () => ({ ctx }) }, HnflowPage));

      let disposeView = null;
      let disposeHistory = null;
      try {
        ctx.inject(["sessions", "uiSession"], (scope) => {
          /** Session whose mode decides whether the tab exists. */
          let watched = null;
          /** Unsubscribe from that session's agent-preset projection. */
          let stopPreset = null;
          /** The tab exists exactly while the displayed session is HNFlow's. */
          const syncView = () => {
            const wanted = watched !== null && sessionPreset(scope, watched) === PRESET_ID;
            if (wanted && disposeView === null) {
              const dispose = ctx.slots.inject("conversation.view", () =>
                ctx.slots.register({ name: "conversation.view", id: VIEW_ID, order: 20, label: () => "HNFlow", inject: (sessionId) => ({ ctx, sessionId }) }, SessionView),
              );
              disposeView = typeof dispose === "function" ? dispose : () => {};
            } else if (!wanted && disposeView !== null) {
              disposeView();
              disposeView = null;
            }
            const history = watched !== null && sessionPreset(scope, watched) === "resident";
            if (history && disposeHistory === null) {
              const dispose = ctx.slots.inject("conversation.view", () =>
                ctx.slots.register({ name: "conversation.view", id: RESIDENT_HISTORY_VIEW, order: 30, label: () => "历史", inject: (sessionId) => ({ ctx, sessionId }) }, ResidentHistory),
              );
              disposeHistory = typeof dispose === "function" ? dispose : () => {};
            } else if (!history && disposeHistory !== null) {
              disposeHistory();
              disposeHistory = null;
            }
          };
          /** Follow the displayed session and the projection that names its mode. */
          const sync = () => {
            const next = mainSessionId(scope);
            if (next === watched) {
              syncView();
              return;
            }
            watched = next;
            if (stopPreset !== null) {
              stopPreset();
              stopPreset = null;
            }
            try {
              const face = scope.sessions?.binding?.(next)?.session?.projections?.faceOf?.("agentPreset");
              if (face && typeof face.subscribe === "function") stopPreset = face.subscribe(syncView);
            } catch {
              // the binding is not materialized yet; the list read still syncs
            }
            syncView();
          };
          sync();
          const stops = [];
          for (const store of [scope.sessions?.list, scope.uiSession?.adapter?.current]) {
            if (store && typeof store.subscribe === "function") {
              const stop = store.subscribe(sync);
              if (typeof stop === "function") stops.push(stop);
            }
          }
          if (typeof scope.effect === "function") {
            scope.effect(() => () => {
              while (stops.length > 0) stops.pop()();
              if (stopPreset !== null) {
                stopPreset();
                stopPreset = null;
              }
              if (disposeView !== null) {
                disposeView();
                disposeView = null;
              }
              if (disposeHistory !== null) {
                disposeHistory();
                disposeHistory = null;
              }
            }, "hnflow: session view");
          }
        });
      } catch {
        // no session services: the tab stays off
      }

      try {
        ctx.inject(["sidebarRightTabs", "sidebarRight"], (scope) => {
          const tabs = scope.sidebarRightTabs;
          if (!tabs || typeof tabs.register !== "function") return;
          if (typeof scope.effect === "function") {
            scope.effect(() => tabs.register(rightTabDefinition()), "hnflow: right tab type");
            scope.effect(() => tabs.register(residentTabDefinition()), "resident: task tab type");
          } else {
            tabs.register(rightTabDefinition());
            tabs.register(residentTabDefinition());
          }
          registerSlot(ctx, "sidebar.right.pane.tab", (slots) => slots.register({ name: "sidebar.right.pane.tab", key: RIGHT_KIND, inject: () => ({ ctx }) }, HnflowPage));
          registerSlot(ctx, "sidebar.right.pane.tab.title", (slots) => slots.register({ name: "sidebar.right.pane.tab.title", key: RIGHT_KIND }, () => h("span", null, "HNFlow")));
          registerSlot(ctx, "sidebar.right.pane.tab", (slots) => slots.register({ name: "sidebar.right.pane.tab", key: RESIDENT_KIND, inject: () => ({ ctx }) }, ResidentPage));
          registerSlot(ctx, "sidebar.right.pane.tab.title", (slots) => slots.register({ name: "sidebar.right.pane.tab.title", key: RESIDENT_KIND }, () => h("span", null, "任务")));
        });
      } catch {
        // this profile has no right sidebar; the page still shows the inbox
      }

      // The settings section is independent of the right sidebar: a profile can
      // expose settings without the task tab, and vice versa.
      try {
        ctx.slots.inject("settings.section", () =>
          ctx.slots.register(
            {
              name: "settings.section",
              id: "resident",
              order: 45,
              label: () => "常驻 Agent"
            },
            ResidentSettings
          )
        );
      } catch {
        // profiles without a settings page still keep the task tab
      }

      registerSlot(ctx, "sidebar.session.action", (slots) => slots.register(
        { name: "sidebar.session.action", id: ZEUS_ENTRY_ID, inject: () => ({ ctx }) },
        ZeusEntry,
      ));

      registerSlot(ctx, "shell.overlay", (slots) => slots.register({ name: "shell.overlay", id: NOTICE_ID }, Notifier));
    }

    exports.apply = apply;
    exports.inject = inject;
    /** Pure helpers, exported for the contract tests. */
    exports.internals = { layoutFlow, edgePath, shortPath, nodeStatuses, rightTabDefinition, residentTabDefinition, residentCardLines, residentWorkerId, residentSettingsSummary, latestResidentSession, zeusEntryState, ZeusEntry, openZeus, runLabel, mermaidFenceDefinition, sanitizeMermaid };
    return module.exports;
}

// One registration for the whole package: the Loader imports the module named
// after the package, materializes this factory once, and mounts the exported
// plugin for every Loader entry that references the package (the `hnflow-ui`
// row and the `hnflow` row inside the preset). Each half keeps its own mount
// guard, so the second entry is a no-op for the surfaces the first one owns.
window.__ModuleLoader__.load({
  id: "dsh-hnflow",
  factory: (require) => {
    const capability = createCapabilityModule(require);
    const hnflow = createHnflowModule(require);
    return {
      inject: [...new Set([...capability.inject, ...hnflow.inject])],
      apply(ctx) {
        capability.apply(ctx);
        hnflow.apply(ctx);
      },
      internals: { ...hnflow.internals, ...capability.internals },
    };
  },
});
