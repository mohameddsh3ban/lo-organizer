import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";

/* ============================================================================
   Syllabus LO Organizer
   - Upload a subject JSON (meta / tree / uncovered_los)
   - Persist edits in the browser (window.storage)
   - Reorganize Learning Objectives between nodes (drag-drop OR move picker)
   - Inline-edit LO text, add, delete
   - Export the edited JSON back out (meta counts recomputed)
   ========================================================================== */

const STORAGE_KEY = "lo_organizer_state_v2";
const UNCOVERED_ID = "__uncovered__";

const C = {
  bg: "#0A0F1A",
  panel: "#0F1521",
  panel2: "#131B2A",
  line: "rgba(255,255,255,0.07)",
  lineStrong: "rgba(255,255,255,0.14)",
  text: "#E7ECF3",
  muted: "#8A98AC",
  faint: "#5C6675",
  teal: "#5FAEA3",
  tealBright: "#14B8A6",
  gold: "#FBBF24",
  burgundy: "#C0556A",
  ink: "#070B12",
};

const MONO =
  "ui-monospace, 'SF Mono', 'Cascadia Code', 'JetBrains Mono', Menlo, Consolas, monospace";
const SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/* ---------------------------------- utils --------------------------------- */

let _uid = 0;
const genUid = () => `lo_${Date.now().toString(36)}_${(_uid++).toString(36)}`;

const LO_RE = /^(\d[\d.]*\d)\s+([\s\S]*)$/;
function parseLo(raw) {
  const s = String(raw || "").trim();
  const m = s.match(LO_RE);
  if (m) return { uid: genUid(), code: m[1], text: m[2].trim() };
  return { uid: genUid(), code: "", text: s };
}
const loToString = (lo) => (lo.code ? `${lo.code} ${lo.text}` : lo.text).trim();

function importData(json) {
  const tree = Array.isArray(json.tree) ? json.tree : [];
  const convert = (nodes) =>
    nodes.map((n) => ({
      id: String(n.id),
      title: n.title || "Untitled",
      summary: n.summary || "",
      los: (n.los || []).map(parseLo),
      children: n.children ? convert(n.children) : [],
    }));
  return {
    meta: json.meta || {},
    tree: convert(tree),
    uncovered: (json.uncovered_los || []).map(parseLo),
  };
}

function exportData(state) {
  const strip = (nodes) =>
    nodes.map((n) => ({
      id: n.id,
      title: n.title,
      summary: n.summary,
      los: n.los.map(loToString),
      children: strip(n.children),
    }));
  const placed = countLos(state.tree);
  const nodes = countNodes(state.tree);
  const total =
    state.meta?.total_los_in_syllabus || placed + state.uncovered.length;
  return {
    meta: {
      ...state.meta,
      total_los_in_syllabus: total,
      placed_los: placed,
      uncovered_los_count: state.uncovered.length,
      total_nodes: nodes,
    },
    tree: strip(state.tree),
    uncovered_los: state.uncovered.map(loToString),
  };
}

function countLos(nodes) {
  return nodes.reduce((a, n) => a + n.los.length + countLos(n.children), 0);
}
function countNodes(nodes) {
  return nodes.reduce((a, n) => a + 1 + countNodes(n.children), 0);
}
function totalLosInBranch(node) {
  return node.los.length + node.children.reduce((a, c) => a + totalLosInBranch(c), 0);
}

/* immutable node helpers ---------------------------------------------------- */
function mapNode(nodes, id, fn) {
  return nodes.map((n) => {
    if (n.id === id) return fn(n);
    if (n.children?.length) return { ...n, children: mapNode(n.children, id, fn) };
    return n;
  });
}
const getLos = (state, id) =>
  id === UNCOVERED_ID
    ? state.uncovered
    : findNode(state.tree, id)?.los || [];
function findNode(nodes, id) {
  for (const n of nodes) {
    if (n.id === id) return n;
    const f = findNode(n.children, id);
    if (f) return f;
  }
  return null;
}
function setLos(state, id, los) {
  if (id === UNCOVERED_ID) return { ...state, uncovered: los };
  return { ...state, tree: mapNode(state.tree, id, (n) => ({ ...n, los })) };
}

function applyMove(state, uid, fromId, toId) {
  if (fromId === toId) return state;
  const srcLos = getLos(state, fromId);
  const lo = srcLos.find((l) => l.uid === uid);
  if (!lo) return state;
  let s = setLos(state, fromId, srcLos.filter((l) => l.uid !== uid));
  const dst = getLos(s, toId);
  return setLos(s, toId, [...dst, lo]);
}

function flatten(nodes, prefix = []) {
  let out = [];
  for (const n of nodes) {
    const path = [...prefix, n.title];
    out.push({ id: n.id, title: n.title, path, depth: prefix.length });
    if (n.children?.length) out = out.concat(flatten(n.children, path));
  }
  return out;
}

/* ------------------------------ persistence ------------------------------- */
async function loadPersisted() {
  try {
    if (window.storage) {
      const r = await window.storage.get(STORAGE_KEY);
      if (r && r.value) return rehydrate(JSON.parse(r.value));
    }
  } catch (e) { /* missing key / unavailable */ }
  return null;
}
async function persist(state) {
  try {
    if (window.storage) await window.storage.set(STORAGE_KEY, JSON.stringify(state));
  } catch (e) { /* ignore */ }
}
// uids may be stripped on serialize round-trips; ensure all present
function rehydrate(state) {
  const fix = (nodes) =>
    nodes.map((n) => ({
      ...n,
      los: (n.los || []).map((l) => (l.uid ? l : { ...l, uid: genUid() })),
      children: fix(n.children || []),
    }));
  return {
    meta: state.meta || {},
    tree: fix(state.tree || []),
    uncovered: (state.uncovered || []).map((l) =>
      l.uid ? l : { ...l, uid: genUid() }
    ),
  };
}

/* ================================= APP ==================================== */
export default function App() {
  const [state, setState] = useState(null);
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());
  const [movePicker, setMovePicker] = useState(null); // {uid, fromId, code}
  const [dragUid, setDragUid] = useState(null);
  const [toast, setToast] = useState(null);
  const skipSave = useRef(true);
  const fileRef = useRef(null);

  // load once
  useEffect(() => {
    (async () => {
      const s = await loadPersisted();
      if (s) {
        setState(s);
        setExpanded(new Set(s.tree.map((n) => n.id)));
      }
      setReady(true);
    })();
  }, []);

  // autosave
  useEffect(() => {
    if (!state) return;
    if (skipSave.current) { skipSave.current = false; return; }
    persist(state);
  }, [state]);

  const flash = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  }, []);

  const ingest = useCallback((json) => {
    try {
      const s = importData(json);
      if (!s.tree.length && !s.uncovered.length)
        throw new Error("No tree or uncovered_los found.");
      skipSave.current = false;
      setState(s);
      setExpanded(new Set(s.tree.map((n) => n.id)));
      flash("Subject loaded — " + countLos(s.tree) + " placed LOs");
    } catch (e) {
      flash("Invalid file: " + e.message);
    }
  }, [flash]);

  const readFile = useCallback((file) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try { ingest(JSON.parse(r.result)); }
      catch (e) { flash("Could not parse JSON."); }
    };
    r.readAsText(file);
  }, [ingest, flash]);

  /* mutations */
  const move = useCallback((uid, fromId, toId) => {
    setState((s) => applyMove(s, uid, fromId, toId));
    setExpanded((e) => new Set(e).add(toId));
  }, []);
  const editLo = useCallback((nodeId, uid, raw) => {
    setState((s) => {
      const los = getLos(s, nodeId).map((l) =>
        l.uid === uid ? { ...l, ...parseLoKeepUid(raw, uid) } : l
      );
      return setLos(s, nodeId, los);
    });
  }, []);
  const deleteLo = useCallback((nodeId, uid) => {
    setState((s) => setLos(s, nodeId, getLos(s, nodeId).filter((l) => l.uid !== uid)));
  }, []);
  const addLo = useCallback((nodeId, raw) => {
    const lo = parseLo(raw);
    setState((s) => setLos(s, nodeId, [...getLos(s, nodeId), lo]));
  }, []);

  const doExport = useCallback(() => {
    if (!state) return;
    const blob = new Blob([JSON.stringify(exportData(state), null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (state.meta?.source || "subject") + ".edited.json";
    a.click();
    URL.revokeObjectURL(url);
    flash("Exported edited JSON");
  }, [state, flash]);

  const reset = useCallback(() => {
    skipSave.current = false;
    setState(null);
    persist(null);
    try { window.storage && window.storage.delete(STORAGE_KEY); } catch (e) {}
    flash("Cleared");
  }, [flash]);

  const flat = useMemo(() => (state ? flatten(state.tree) : []), [state]);
  const stats = useMemo(() => {
    if (!state) return null;
    return {
      placed: countLos(state.tree),
      uncovered: state.uncovered.length,
      nodes: countNodes(state.tree),
    };
  }, [state]);

  const setAllExpanded = (open) => {
    if (!state) return;
    setExpanded(open ? new Set(flat.map((n) => n.id)) : new Set());
  };

  const q = search.trim().toLowerCase();
  const matchLo = (lo) =>
    !q || lo.code.toLowerCase().includes(q) || lo.text.toLowerCase().includes(q);

  return (
    <div style={S.root}>
      <style>{GLOBAL_CSS}</style>

      <Header
        hasData={!!state}
        stats={stats}
        meta={state?.meta}
        onUpload={() => fileRef.current?.click()}
        onExport={doExport}
        onReset={reset}
        onExpand={() => setAllExpanded(true)}
        onCollapse={() => setAllExpanded(false)}
        search={search}
        setSearch={setSearch}
      />
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        style={{ display: "none" }}
        onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }}
      />

      {!ready ? (
        <div style={S.center}><span style={{ color: C.muted, fontFamily: MONO }}>loading…</span></div>
      ) : !state ? (
        <EmptyState onPick={() => fileRef.current?.click()} onDropFile={readFile} />
      ) : (
        <div style={S.main}>
          <UncoveredPanel
            los={state.uncovered.filter(matchLo)}
            total={state.uncovered.length}
            q={q}
            dragUid={dragUid}
            onDropLo={(uid, from) => move(uid, from, UNCOVERED_ID)}
            onDragStart={setDragUid}
            onDragEnd={() => setDragUid(null)}
            onEdit={(uid, raw) => editLo(UNCOVERED_ID, uid, raw)}
            onDelete={(uid) => deleteLo(UNCOVERED_ID, uid)}
            onMove={(uid) => setMovePicker({ uid, fromId: UNCOVERED_ID })}
            onAdd={(raw) => addLo(UNCOVERED_ID, raw)}
          />

          <div style={{ height: 12 }} />

          {state.tree.map((n) => (
            <TreeNode
              key={n.id}
              node={n}
              depth={0}
              expanded={expanded}
              toggle={(id) =>
                setExpanded((e) => {
                  const ne = new Set(e);
                  ne.has(id) ? ne.delete(id) : ne.add(id);
                  return ne;
                })
              }
              q={q}
              matchLo={matchLo}
              dragUid={dragUid}
              onDragStart={setDragUid}
              onDragEnd={() => setDragUid(null)}
              onDropLo={move}
              onEditLo={editLo}
              onDeleteLo={deleteLo}
              onAddLo={addLo}
              onMoveLo={(uid, fromId) => setMovePicker({ uid, fromId })}
            />
          ))}
          <div style={{ height: 60 }} />
        </div>
      )}

      {movePicker && (
        <MovePicker
          targets={[{ id: UNCOVERED_ID, title: "Uncovered LOs", path: ["Uncovered LOs"], depth: 0 }, ...flat]}
          fromId={movePicker.fromId}
          onPick={(toId) => { move(movePicker.uid, movePicker.fromId, toId); setMovePicker(null); }}
          onClose={() => setMovePicker(null)}
        />
      )}

      {toast && <div style={S.toast}>{toast}</div>}
    </div>
  );
}

function parseLoKeepUid(raw, uid) {
  const p = parseLo(raw);
  return { code: p.code, text: p.text, uid };
}

/* -------------------------------- Header ---------------------------------- */
function Header({ hasData, stats, meta, onUpload, onExport, onReset, onExpand, onCollapse, search, setSearch }) {
  return (
    <header style={S.header}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 14, minWidth: 0 }}>
        <div style={S.brandMark}>◳</div>
        <div style={{ minWidth: 0 }}>
          <div style={S.brand}>LO ORGANIZER</div>
          <div style={S.sub}>
            {hasData
              ? (meta?.source || "subject") + " · syllabus reorganizer"
              : "upload a subject to begin"}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {hasData && stats && (
          <div style={S.statRow}>
            <Stat label="PLACED" value={stats.placed} color={C.teal} />
            <Stat label="UNCOVERED" value={stats.uncovered} color={C.gold} />
            <Stat label="NODES" value={stats.nodes} color={C.muted} />
          </div>
        )}
        {hasData && (
          <div style={S.searchWrap}>
            <span style={{ color: C.faint, fontFamily: MONO, fontSize: 13 }}>⌕</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="filter LOs…"
              style={S.search}
            />
            {search && (
              <button onClick={() => setSearch("")} style={S.searchClear}>✕</button>
            )}
          </div>
        )}
        {hasData && <Btn onClick={onExpand} ghost>expand</Btn>}
        {hasData && <Btn onClick={onCollapse} ghost>collapse</Btn>}
        <Btn onClick={onUpload}>{hasData ? "replace" : "upload"}</Btn>
        {hasData && <Btn onClick={onExport} accent>export</Btn>}
        {hasData && <Btn onClick={onReset} danger>reset</Btn>}
      </div>
    </header>
  );
}

function Stat({ label, value, color }) {
  return (
    <div style={S.stat}>
      <span style={{ ...S.statVal, color }}>{value}</span>
      <span style={S.statLbl}>{label}</span>
    </div>
  );
}

function Btn({ children, onClick, accent, danger, ghost, small }) {
  const base = {
    fontFamily: MONO, fontSize: small ? 11 : 12, letterSpacing: ".06em",
    textTransform: "uppercase", padding: small ? "5px 9px" : "8px 13px",
    borderRadius: 7, cursor: "pointer", border: "1px solid " + C.lineStrong,
    background: "transparent", color: C.muted, transition: "all .15s ease",
    whiteSpace: "nowrap",
  };
  let style = base;
  if (accent) style = { ...base, background: C.tealBright, color: C.ink, borderColor: C.tealBright, fontWeight: 600 };
  if (danger) style = { ...base, color: C.burgundy, borderColor: "rgba(192,85,106,.4)" };
  if (ghost) style = { ...base, borderColor: C.line, fontSize: 11 };
  return (
    <button
      onClick={onClick}
      className="btn"
      style={style}
    >{children}</button>
  );
}

/* ------------------------------ Empty state ------------------------------- */
function EmptyState({ onPick, onDropFile }) {
  const [over, setOver] = useState(false);
  return (
    <div style={S.center}>
      <div
        onClick={onPick}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault(); setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onDropFile(f);
        }}
        style={{
          ...S.dropzone,
          borderColor: over ? C.tealBright : C.lineStrong,
          background: over ? "rgba(20,184,166,.06)" : C.panel,
        }}
      >
        <div style={{ fontSize: 42, color: over ? C.tealBright : C.teal, lineHeight: 1 }}>⤓</div>
        <div style={{ fontFamily: MONO, fontSize: 15, color: C.text, marginTop: 16, letterSpacing: ".04em" }}>
          DROP SUBJECT JSON
        </div>
        <div style={{ color: C.muted, fontSize: 13, marginTop: 8, fontFamily: SANS }}>
          or click to browse · expects <code style={S.code}>meta</code> / <code style={S.code}>tree</code> / <code style={S.code}>uncovered_los</code>
        </div>
        <div style={{ color: C.faint, fontSize: 12, marginTop: 18, fontFamily: SANS, maxWidth: 380, lineHeight: 1.5 }}>
          Everything is saved in your browser. Drag LOs between sections, edit text inline, then export the reorganized file.
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Uncovered --------------------------------- */
function UncoveredPanel(props) {
  const { los, total, q, onDropLo, dragUid, onDragStart, onDragEnd, onEdit, onDelete, onMove, onAdd } = props;
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState(false);
  return (
    <section
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault(); setOver(false);
        const d = readDrag(e);
        if (d) onDropLo(d.uid, d.from);
      }}
      style={{
        ...S.uncovered,
        borderColor: over ? C.gold : "rgba(251,191,36,.22)",
        background: over ? "rgba(251,191,36,.05)" : "rgba(251,191,36,.025)",
      }}
    >
      <div style={S.uncoveredHead}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: C.gold }} />
        <span style={{ fontFamily: MONO, fontSize: 12, letterSpacing: ".1em", color: C.gold, fontWeight: 600 }}>
          UNCOVERED LOS
        </span>
        <span style={S.countPill}>{q ? `${los.length}/${total}` : total}</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => setAdding((a) => !a)} style={S.miniBtn} title="Add LO here">＋</button>
      </div>
      {adding && <AddLoRow onAdd={(r) => { onAdd(r); }} onClose={() => setAdding(false)} />}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
        {los.length === 0 && !adding && (
          <div style={S.placeholder}>{q ? "no matches" : "none — drop an LO here to un-place it"}</div>
        )}
        {los.map((lo) => (
          <LoCard
            key={lo.uid} lo={lo} nodeId={UNCOVERED_ID} q={q} dragUid={dragUid}
            onDragStart={onDragStart} onDragEnd={onDragEnd}
            onEdit={(raw) => onEdit(lo.uid, raw)}
            onDelete={() => onDelete(lo.uid)}
            onMove={() => onMove(lo.uid)}
          />
        ))}
      </div>
    </section>
  );
}

/* ------------------------------- TreeNode --------------------------------- */
function TreeNode({ node, depth, expanded, toggle, q, matchLo, dragUid, onDragStart, onDragEnd, onDropLo, onEditLo, onDeleteLo, onAddLo, onMoveLo }) {
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState(false);

  const matchedLos = q ? node.los.filter(matchLo) : node.los;
  const childMatches = q ? node.children.map((c) => branchHasMatch(c, matchLo)) : [];
  const branchMatch = !q || matchedLos.length > 0 || childMatches.some(Boolean);
  if (q && !branchMatch) return null;

  const isOpen = expanded.has(node.id) || (q && branchMatch);
  const direct = node.los.length;
  const branchTotal = totalLosInBranch(node);
  const accent = depthColor(depth);

  return (
    <div style={{ marginLeft: depth ? 18 : 0, marginBottom: 6 }}>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault(); setOver(false);
          const d = readDrag(e);
          if (d) onDropLo(d.uid, d.from, node.id);
        }}
        style={{
          ...S.nodeHead,
          borderLeft: `2px solid ${accent}`,
          background: over ? "rgba(20,184,166,.10)" : C.panel,
          outline: over ? `1px solid ${C.tealBright}` : "none",
        }}
      >
        <button onClick={() => toggle(node.id)} style={S.caret}>
          {node.children.length || direct ? (isOpen ? "▾" : "▸") : "·"}
        </button>
        <span style={S.nodeId}>{node.id}</span>
        <span style={{ ...S.nodeTitle, fontSize: depth === 0 ? 15 : 13.5 }}>{node.title}</span>
        <span style={{ flex: 1 }} />
        {direct > 0 && (
          <span style={{ ...S.countPill, background: "rgba(95,174,163,.14)", color: C.teal }} title="LOs directly in this node">
            {direct}
          </span>
        )}
        {branchTotal !== direct && (
          <span style={{ ...S.countPill, color: C.faint }} title="Total LOs in this branch">
            Σ{branchTotal}
          </span>
        )}
        <button onClick={() => { setAdding((a) => !a); }} style={S.miniBtn} title="Add LO here">＋</button>
      </div>

      {isOpen && (
        <div style={{ marginLeft: 14, marginTop: 6, borderLeft: `1px solid ${C.line}`, paddingLeft: 12 }}>
          {node.summary && depth === 0 && (
            <div style={S.summary}>{node.summary}</div>
          )}

          {adding && <AddLoRow onAdd={(r) => onAddLo(node.id, r)} onClose={() => setAdding(false)} />}

          {matchedLos.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: node.children.length ? 10 : 4 }}>
              {matchedLos.map((lo) => (
                <LoCard
                  key={lo.uid} lo={lo} nodeId={node.id} q={q} dragUid={dragUid}
                  onDragStart={onDragStart} onDragEnd={onDragEnd}
                  onEdit={(raw) => onEditLo(node.id, lo.uid, raw)}
                  onDelete={() => onDeleteLo(node.id, lo.uid)}
                  onMove={() => onMoveLo(lo.uid, node.id)}
                />
              ))}
            </div>
          )}

          {!q && direct === 0 && node.children.length === 0 && !adding && (
            <div style={S.placeholder}>empty — drop LOs onto the title above</div>
          )}

          {node.children.map((c) => (
            <TreeNode
              key={c.id} node={c} depth={depth + 1} expanded={expanded} toggle={toggle}
              q={q} matchLo={matchLo} dragUid={dragUid}
              onDragStart={onDragStart} onDragEnd={onDragEnd} onDropLo={onDropLo}
              onEditLo={onEditLo} onDeleteLo={onDeleteLo} onAddLo={onAddLo} onMoveLo={onMoveLo}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function branchHasMatch(node, matchLo) {
  if (node.los.some(matchLo)) return true;
  return node.children.some((c) => branchHasMatch(c, matchLo));
}

/* -------------------------------- LoCard ---------------------------------- */
function LoCard({ lo, nodeId, q, dragUid, onDragStart, onDragEnd, onEdit, onDelete, onMove }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [confirm, setConfirm] = useState(false);
  const taRef = useRef(null);
  const dragging = dragUid === lo.uid;

  useEffect(() => {
    if (editing && taRef.current) {
      taRef.current.focus();
      taRef.current.select();
    }
  }, [editing]);

  const begin = () => { setDraft(loToString(lo)); setEditing(true); };
  const save = () => {
    const v = draft.trim();
    if (v) onEdit(v);
    setEditing(false);
  };

  return (
    <div
      draggable={!editing}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", JSON.stringify({ uid: lo.uid, from: nodeId }));
        onDragStart(lo.uid);
      }}
      onDragEnd={onDragEnd}
      style={{
        ...S.loCard,
        opacity: dragging ? 0.4 : 1,
        cursor: editing ? "default" : "grab",
      }}
      className="locard"
    >
      <span style={S.grip}>⋮⋮</span>

      {lo.code ? <span style={S.loCode}>{hl(lo.code, q)}</span> : null}

      {editing ? (
        <textarea
          ref={taRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
            if (e.key === "Escape") { setEditing(false); }
          }}
          rows={Math.min(6, Math.max(1, Math.ceil(draft.length / 60)))}
          style={S.loEdit}
        />
      ) : (
        <span style={S.loText} onDoubleClick={begin} title="Double-click to edit">
          {hl(lo.text, q)}
        </span>
      )}

      <span style={{ flex: 1, minWidth: 4 }} />

      {!editing && (
        <div className="loactions" style={S.actions}>
          <IconBtn title="Edit" onClick={begin}>✎</IconBtn>
          <IconBtn title="Move to…" onClick={onMove}>⇄</IconBtn>
          {confirm ? (
            <>
              <IconBtn title="Confirm remove" onClick={onDelete} color={C.burgundy}>✓</IconBtn>
              <IconBtn title="Cancel" onClick={() => setConfirm(false)}>✕</IconBtn>
            </>
          ) : (
            <IconBtn title="Remove" onClick={() => setConfirm(true)} color={C.faint}>🗑</IconBtn>
          )}
        </div>
      )}
      {editing && (
        <div style={S.actions}>
          <span style={{ fontFamily: MONO, fontSize: 10, color: C.faint }}>⌘↵ save · esc cancel</span>
        </div>
      )}
    </div>
  );
}

function IconBtn({ children, onClick, title, color }) {
  return (
    <button
      title={title}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onMouseDown={(e) => e.stopPropagation()}
      style={{ ...S.iconBtn, color: color || C.muted }}
      className="iconbtn"
    >{children}</button>
  );
}

function AddLoRow({ onAdd, onClose }) {
  const [v, setV] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = () => {
    const t = v.trim();
    if (t) { onAdd(t); setV(""); }
  };
  return (
    <div style={{ ...S.loCard, borderStyle: "dashed", margin: "6px 0", cursor: "default" }}>
      <input
        ref={ref}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { submit(); }
          if (e.key === "Escape") onClose();
        }}
        placeholder="081.xx.xx.xx.xx  Description…"
        style={{ ...S.loEdit, fontFamily: MONO, fontSize: 12.5 }}
      />
      <button onClick={submit} style={{ ...S.miniBtn, color: C.teal }}>add</button>
      <button onClick={onClose} style={S.miniBtn}>✕</button>
    </div>
  );
}

/* ------------------------------ MovePicker -------------------------------- */
function MovePicker({ targets, fromId, onPick, onClose }) {
  const [q, setQ] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const ql = q.trim().toLowerCase();
  const list = targets.filter(
    (t) => t.id !== fromId && (!ql || t.title.toLowerCase().includes(ql) || t.id.toLowerCase().includes(ql))
  );
  return (
    <div style={S.overlay} onClick={onClose}>
      <div style={S.modal} onClick={(e) => e.stopPropagation()}>
        <div style={S.modalHead}>
          <span style={{ fontFamily: MONO, letterSpacing: ".08em", color: C.text, fontSize: 13 }}>MOVE LO TO…</span>
          <button onClick={onClose} style={S.miniBtn}>✕</button>
        </div>
        <input
          ref={ref}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="search destination…"
          style={{ ...S.search, width: "100%", padding: "10px 12px", marginBottom: 8, border: "1px solid " + C.line }}
        />
        <div style={{ overflowY: "auto", maxHeight: 360, display: "flex", flexDirection: "column", gap: 2 }}>
          {list.map((t) => (
            <button key={t.id} onClick={() => onPick(t.id)} style={S.targetRow} className="targetrow">
              <span style={{ ...S.nodeId, marginRight: 8 }}>
                {t.id === UNCOVERED_ID ? "—" : t.id}
              </span>
              <span style={{ color: t.id === UNCOVERED_ID ? C.gold : C.text, fontSize: 13, fontFamily: SANS }}>
                {t.id === UNCOVERED_ID ? "Uncovered LOs" : t.title}
              </span>
              {t.path.length > 1 && (
                <span style={{ color: C.faint, fontSize: 11, marginLeft: "auto", fontFamily: SANS, paddingLeft: 12, textAlign: "right" }}>
                  {t.path.slice(0, -1).join(" › ")}
                </span>
              )}
            </button>
          ))}
          {list.length === 0 && <div style={S.placeholder}>no destinations</div>}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- helpers --------------------------------- */
function readDrag(e) {
  try {
    const raw = e.dataTransfer.getData("text/plain");
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (d && d.uid) return d;
  } catch (_) {}
  return null;
}
function depthColor(d) {
  return [C.tealBright, C.teal, "#3F7E78", "#2E5C58"][Math.min(d, 3)];
}
// highlight search matches
function hl(text, q) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q);
  if (i === -1) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark style={{ background: "rgba(251,191,36,.28)", color: C.gold, borderRadius: 2, padding: "0 1px" }}>
        {text.slice(i, i + q.length)}
      </mark>
      {text.slice(i + q.length)}
    </>
  );
}

/* --------------------------------- styles --------------------------------- */
const S = {
  root: {
    minHeight: "100vh",
    background:
      `radial-gradient(1200px 600px at 80% -10%, rgba(20,184,166,.08), transparent 60%),` +
      `radial-gradient(900px 500px at -10% 10%, rgba(122,45,58,.10), transparent 55%),` +
      C.bg,
    color: C.text,
    fontFamily: SANS,
    padding: "0 0 40px",
  },
  header: {
    position: "sticky", top: 0, zIndex: 20,
    display: "flex", alignItems: "center", justifyContent: "space-between",
    gap: 16, flexWrap: "wrap",
    padding: "14px 22px",
    background: "rgba(10,15,26,.82)",
    backdropFilter: "blur(12px)",
    borderBottom: "1px solid " + C.line,
  },
  brandMark: {
    width: 34, height: 34, borderRadius: 9, display: "grid", placeItems: "center",
    background: "linear-gradient(135deg,#14B8A6,#0c6b62)", color: C.ink, fontSize: 18, fontWeight: 700,
    boxShadow: "0 4px 18px rgba(20,184,166,.25)",
  },
  brand: { fontFamily: MONO, fontSize: 15, letterSpacing: ".18em", color: C.text, fontWeight: 600 },
  sub: { fontFamily: MONO, fontSize: 11, color: C.faint, letterSpacing: ".04em", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 320 },
  statRow: { display: "flex", gap: 4, marginRight: 4 },
  stat: { display: "flex", flexDirection: "column", alignItems: "center", padding: "4px 12px", borderRadius: 8, background: C.panel, border: "1px solid " + C.line, minWidth: 64 },
  statVal: { fontFamily: MONO, fontSize: 17, fontWeight: 700, lineHeight: 1.1 },
  statLbl: { fontFamily: MONO, fontSize: 9, letterSpacing: ".12em", color: C.faint, marginTop: 2 },
  searchWrap: { display: "flex", alignItems: "center", gap: 6, background: C.panel, border: "1px solid " + C.line, borderRadius: 8, padding: "0 10px", height: 34 },
  search: { background: "transparent", border: "none", outline: "none", color: C.text, fontFamily: SANS, fontSize: 13, width: 150 },
  searchClear: { background: "none", border: "none", color: C.faint, cursor: "pointer", fontSize: 11 },

  main: { maxWidth: 1080, margin: "0 auto", padding: "20px 22px 0" },
  center: { display: "grid", placeItems: "center", minHeight: "70vh", padding: 24 },
  dropzone: {
    width: "min(540px,92vw)", padding: "56px 32px", borderRadius: 18,
    border: "1.5px dashed", textAlign: "center", cursor: "pointer", transition: "all .2s ease",
  },
  code: { fontFamily: MONO, fontSize: 12, color: C.teal, background: "rgba(95,174,163,.1)", padding: "1px 5px", borderRadius: 4 },

  uncovered: { borderRadius: 12, border: "1px solid", padding: "12px 14px", transition: "all .15s ease" },
  uncoveredHead: { display: "flex", alignItems: "center", gap: 9 },
  countPill: { fontFamily: MONO, fontSize: 11, padding: "2px 8px", borderRadius: 20, background: "rgba(255,255,255,.05)", color: C.muted, border: "1px solid " + C.line },

  nodeHead: {
    display: "flex", alignItems: "center", gap: 9, padding: "9px 12px",
    borderRadius: 9, border: "1px solid " + C.line, transition: "all .12s ease",
  },
  caret: { background: "none", border: "none", color: C.muted, cursor: "pointer", fontSize: 11, width: 16, padding: 0, fontFamily: MONO },
  nodeId: { fontFamily: MONO, fontSize: 11, color: C.faint, letterSpacing: ".02em", flexShrink: 0 },
  nodeTitle: { color: C.text, fontWeight: 500, letterSpacing: ".01em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  summary: { color: C.muted, fontSize: 12.5, lineHeight: 1.55, margin: "2px 0 12px", paddingRight: 8, maxWidth: 760 },
  placeholder: { color: C.faint, fontSize: 12, fontStyle: "italic", padding: "8px 4px", fontFamily: SANS },

  loCard: {
    display: "flex", alignItems: "flex-start", gap: 9, padding: "8px 10px",
    background: C.panel2, border: "1px solid " + C.line, borderRadius: 8,
    transition: "border-color .12s ease, background .12s ease",
  },
  grip: { fontFamily: MONO, color: C.faint, fontSize: 12, userSelect: "none", paddingTop: 2, cursor: "grab" },
  loCode: { fontFamily: MONO, fontSize: 11.5, color: C.gold, background: "rgba(251,191,36,.08)", border: "1px solid rgba(251,191,36,.18)", padding: "2px 7px", borderRadius: 5, whiteSpace: "nowrap", flexShrink: 0, marginTop: 1 },
  loText: { fontFamily: SANS, fontSize: 13, color: C.text, lineHeight: 1.5, cursor: "text" },
  loEdit: { flex: 1, background: C.ink, border: "1px solid " + C.tealBright, borderRadius: 6, color: C.text, fontFamily: SANS, fontSize: 13, padding: "6px 8px", outline: "none", resize: "vertical", lineHeight: 1.5, minWidth: 120 },
  actions: { display: "flex", gap: 3, alignItems: "center", flexShrink: 0 },
  iconBtn: { background: "none", border: "none", cursor: "pointer", fontSize: 13, padding: "3px 5px", borderRadius: 5, lineHeight: 1, transition: "background .12s ease" },
  miniBtn: { background: "none", border: "1px solid " + C.line, color: C.muted, cursor: "pointer", fontFamily: MONO, fontSize: 12, borderRadius: 6, padding: "2px 8px", lineHeight: 1.4 },

  overlay: { position: "fixed", inset: 0, background: "rgba(5,8,15,.66)", backdropFilter: "blur(4px)", display: "grid", placeItems: "center", zIndex: 50, padding: 20 },
  modal: { width: "min(560px,94vw)", background: C.panel, border: "1px solid " + C.lineStrong, borderRadius: 14, padding: 16, boxShadow: "0 24px 60px rgba(0,0,0,.5)" },
  modalHead: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  targetRow: { display: "flex", alignItems: "center", gap: 4, width: "100%", textAlign: "left", background: "transparent", border: "1px solid transparent", borderRadius: 8, padding: "9px 10px", cursor: "pointer", transition: "all .1s ease" },

  toast: { position: "fixed", bottom: 22, left: "50%", transform: "translateX(-50%)", background: C.ink, border: "1px solid " + C.tealBright, color: C.text, fontFamily: MONO, fontSize: 12.5, padding: "10px 18px", borderRadius: 9, zIndex: 60, boxShadow: "0 10px 30px rgba(0,0,0,.4)" },
};

const GLOBAL_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; }
  ::selection { background: rgba(20,184,166,.3); }
  .btn:hover { border-color: ${C.tealBright}; color: ${C.text}; }
  .locard:hover { border-color: ${C.lineStrong}; }
  .locard:hover .loactions { opacity: 1; }
  .loactions { opacity: .35; transition: opacity .15s ease; }
  .iconbtn:hover { background: rgba(255,255,255,.07); }
  .targetrow:hover { background: ${C.panel2}; border-color: ${C.lineStrong} !important; }
  textarea, input { font-family: inherit; }
  ::-webkit-scrollbar { width: 9px; height: 9px; }
  ::-webkit-scrollbar-thumb { background: rgba(255,255,255,.12); border-radius: 6px; }
  ::-webkit-scrollbar-track { background: transparent; }
`;
