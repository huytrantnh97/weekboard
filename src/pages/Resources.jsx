import { useEffect, useMemo, useState } from 'react'
import {
  listResources, createResource, updateResource, deleteResource,
  listResourceTags, listResourceTagLinks, ensureResourceTag, setResourceTags, deleteResourceTag,
} from '../lib/api'
import { PlusIcon, BackIcon } from '../components/Icons'
import ShareBox from '../components/ShareBox'
import { peek, put } from '../lib/cache'

export default function Resources({ onBack, meId }) {
  const [items, setItems] = useState(() => peek('resources')?.items ?? [])
  // Topics = nhãn để lọc resource; mỗi resource gắn được nhiều topic
  const [tags, setTags] = useState(() => peek('resources')?.tags ?? [])
  const [links, setLinks] = useState(() => peek('resources')?.links ?? [])
  const [loaded, setLoaded] = useState(() => !!peek('resources'))
  const [editing, setEditing] = useState(undefined)   // undefined = đóng, null = thêm mới
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState(null)           // id topic đang lọc
  const [manage, setManage] = useState(false)

  const load = async () => {
    const [r, t, l] = await Promise.all([listResources(), listResourceTags(), listResourceTagLinks()])
    setItems(r); setTags(t); setLinks(l); setLoaded(true)
    put('resources', { items: r, tags: t, links: l })
  }
  useEffect(() => { load() }, [])

  const tagsById = useMemo(() => Object.fromEntries(tags.map((t) => [t.id, t])), [tags])
  /** resource id → danh sách topic */
  const tagsOf = useMemo(() => {
    const m = {}
    for (const l of links) if (tagsById[l.tag_id]) (m[l.resource_id] ??= []).push(tagsById[l.tag_id])
    for (const k of Object.keys(m)) m[k].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
    return m
  }, [links, tagsById])
  const countOf = useMemo(() => {
    const c = {}
    for (const l of links) c[l.tag_id] = (c[l.tag_id] ?? 0) + 1
    return c
  }, [links])

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase()
    return items.filter((r) => {
      if (filter && !(tagsOf[r.id] ?? []).some((t) => t.id === filter)) return false
      if (!k) return true
      return [r.title, r.note, r.url, ...(tagsOf[r.id] ?? []).map((t) => t.name)]
        .filter(Boolean).some((v) => v.toLowerCase().includes(k))
    })
  }, [items, q, filter, tagsOf])

  const removeTag = async (t) => {
    if (!confirm(`Xoá topic "${t.name}"? Resource vẫn được giữ, chỉ gỡ nhãn này.`)) return
    await deleteResourceTag(t.id)
    if (filter === t.id) setFilter(null)
    load()
  }

  const remove = async (r) => {
    if (!confirm(`Xoá "${r.title}"?\n\nKhông thể hoàn tác.`)) return false
    await deleteResource(r.id)
    load()
    return true
  }

  return (
    <div className="app">
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1>Resource</h1>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button className="btn icon-btn" onClick={() => setEditing(null)}
                  title="Thêm resource" aria-label="Thêm resource"><PlusIcon /></button>
          <button className="btn ghost icon-btn" onClick={onBack}
                  title="Quay lại" aria-label="Quay lại"><BackIcon /></button>
        </div>
      </header>

      <input className="field" style={{ marginTop: 16 }} placeholder="Tìm…"
             value={q} onChange={(e) => setQ(e.target.value)} />

      <style>{CSS}</style>

      {tags.length > 0 && (
        <div className="rs-filter" role="tablist" aria-label="Lọc theo topic">
          <button type="button" role="tab" aria-selected={!filter}
                  className={`rs-fchip ${!filter ? 'on' : ''}`} onClick={() => setFilter(null)}>
            Tất cả <small>{items.length}</small>
          </button>
          {tags.map((t) => (
            <span key={t.id} className="rs-fwrap">
              <button type="button" role="tab" aria-selected={filter === t.id}
                      className={`rs-fchip ${filter === t.id ? 'on' : ''}`}
                      onClick={() => setFilter(filter === t.id ? null : t.id)}>
                {t.name} <small>{countOf[t.id] ?? 0}</small>
              </button>
              {manage && (
                <button type="button" className="rs-fdel" aria-label={`Xoá topic ${t.name}`}
                        onClick={() => removeTag(t)}>×</button>
              )}
            </span>
          ))}
          <button type="button" className="rs-fmanage" onClick={() => setManage((v) => !v)}>
            {manage ? 'Xong' : 'Quản lý'}
          </button>
        </div>
      )}

      {!loaded && (
        <div className="rs-gallery">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 120, borderRadius: 12 }} />)}
        </div>
      )}

      {loaded && shown.length === 0 && (
        <div className="empty" style={{ marginTop: 16 }}>
          {items.length === 0 ? 'Chưa có resource nào.' : 'Không tìm thấy.'}
        </div>
      )}

      <div className="rs-gallery">
        {shown.map((r) => {
          // meId chưa truyền xuống thì coi như của mình, tránh khoá nhầm nút
          const isOwner = !meId || r.user_id === meId
          const rt = tagsOf[r.id] ?? []
          return (
            <div key={r.id} className="rs-card" role="button" tabIndex={0}
                 title={r.title}
                 onClick={() => setEditing(r)}
                 onKeyDown={(e) => { if (e.key === 'Enter') setEditing(r) }}>
              <div className="rs-top">
                <Thumb url={r.url} title={r.title} />
                {r.url && (
                  <a className="rs-open" href={r.url} target="_blank" rel="noopener noreferrer"
                     title={`Mở ${hostOf(r.url)}`} aria-label={`Mở link của ${r.title}`}
                     onClick={(e) => e.stopPropagation()}>↗</a>
                )}
              </div>
              <div className="rs-title">{r.title}</div>
              {r.note && <div className="rs-note">{r.note}</div>}
              {(rt.length > 0 || !isOwner) && (
                <div className="rs-tags">
                  {rt.map((t) => <span key={t.id} className="rs-tag"># {t.name}</span>)}
                  {!isOwner && <span className="rs-tag">👥 được chia sẻ</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {editing !== undefined && (
        <ResourceForm item={editing} tags={tags} initialTags={editing ? (tagsOf[editing.id] ?? []) : []}
                      meId={meId}
                      onClose={() => setEditing(undefined)}
                      onSaved={() => { setEditing(undefined); load() }}
                      onDelete={async (r) => { if (await remove(r)) setEditing(undefined) }} />
      )}
    </div>
  )
}

function ResourceForm({ item, tags, initialTags, meId, onClose, onSaved, onDelete }) {
  const [f, setF] = useState(() => ({
    title: item?.title ?? '',
    url: item?.url ?? '',
    note: item?.note ?? '',
  }))
  // Topic đã chọn: { id?, name } — id rỗng nghĩa là topic mới, tạo khi bấm Lưu
  const [picked, setPicked] = useState(() => initialTags.map((t) => ({ id: t.id, name: t.name })))
  const [tagDraft, setTagDraft] = useState('')
  const addTag = (name) => {
    const n = name.trim()
    if (!n || picked.some((p) => p.name.toLowerCase() === n.toLowerCase())) { setTagDraft(''); return }
    const ex = tags.find((t) => t.name.toLowerCase() === n.toLowerCase())
    setPicked((p) => [...p, ex ? { id: ex.id, name: ex.name } : { name: n }])
    setTagDraft('')
  }
  const suggestions = tags.filter((t) => !picked.some((p) => p.id === t.id)
    && (!tagDraft.trim() || t.name.toLowerCase().includes(tagDraft.trim().toLowerCase())))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))

  // Resource mới thì mình là chủ. Đang sửa: chỉ chủ mới thấy phần chia sẻ.
  const isOwner = !item || !meId || item.user_id === meId

  const save = async (e) => {
    e.preventDefault()
    if (!f.title.trim()) return
    setBusy(true); setErr(null)
    try {
      const payload = {
        title: f.title.trim(),
        url: f.url.trim() || null,
        note: f.note.trim() || null,
      }
      const saved = item ? await updateResource(item.id, payload) : await createResource(payload)
      // Topic gõ chưa kịp bấm Enter cũng được tính
      const all = tagDraft.trim() && !picked.some((p) => p.name.toLowerCase() === tagDraft.trim().toLowerCase())
        ? [...picked, { name: tagDraft.trim() }] : picked
      const ids = []
      for (const p of all) ids.push(p.id ?? (await ensureResourceTag(p.name)).id)
      await setResourceTags(saved.id, ids)
      onSaved()
    } catch (e2) {
      setErr(e2.message ?? String(e2))
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <h2>{item ? 'Sửa resource' : 'Thêm resource'}</h2>
            <button className="btn ghost" type="button" style={{ marginLeft: 'auto' }}
                    onClick={onClose}>Đóng</button>
          </div>

          <input className="field" autoFocus placeholder="Tên resource…"
                 value={f.title} onChange={(e) => set('title', e.target.value)} />

          <div style={{ display: 'flex', gap: 6 }}>
            <input type="url" className="field" placeholder="https://…"
                   value={f.url} onChange={(e) => set('url', e.target.value)} />
            {f.url && (
              <a className="btn ghost" href={f.url} target="_blank" rel="noopener noreferrer"
                 style={{ flex: '0 0 auto' }} aria-label="Mở link">↗</a>
            )}
          </div>

          <textarea className="field" rows={2} placeholder="Ghi chú…"
                    value={f.note} onChange={(e) => set('note', e.target.value)} />

          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Topics (để lọc, gắn được nhiều)</div>
            {picked.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                {picked.map((p) => (
                  <span key={p.id ?? p.name} className="share-chip">
                    # {p.name}{!p.id && ' (mới)'}
                    <button type="button" aria-label={`Bỏ topic ${p.name}`}
                            onClick={() => setPicked((x) => x.filter((y) => y !== p))}>×</button>
                  </span>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="field" placeholder="Gõ topic rồi Enter (vd: Sách, BESS, Thiết kế…)"
                     value={tagDraft} onChange={(e) => setTagDraft(e.target.value)}
                     onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(tagDraft) } }} />
              <button type="button" className="btn" disabled={!tagDraft.trim()}
                      style={{ flex: '0 0 auto' }} onClick={() => addTag(tagDraft)}>Thêm</button>
            </div>
            {suggestions.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {suggestions.slice(0, 12).map((t) => (
                  <button key={t.id} type="button" className="rs-fchip" onClick={() => addTag(t.name)}>
                    + {t.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {item && !isOwner && (
            <p className="card-meta">Resource này được người khác chia sẻ với bạn.</p>
          )}

          {item && isOwner && (
            <div style={{ borderTop: '1px solid var(--rule-soft)', paddingTop: 12 }}>
              <ShareBox id={item.id} kind="resource" />
            </div>
          )}

          {err && <p style={{ color: 'var(--danger)', fontSize: 13, margin: 0 }}>{err}</p>}

          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Lưu'}
            </button>
            <button className="btn ghost" type="button" onClick={onClose}>Huỷ</button>
            {item && isOwner && (
              <button className="btn ghost" type="button" onClick={() => onDelete(item)}
                      style={{ marginLeft: 'auto', color: 'var(--danger)' }}>Xoá</button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

/** Tên miền ngắn gọn, chỉ dùng cho tooltip. */
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'link' }
}

/**
 * Ô biểu tượng của thẻ: favicon của trang (nếu có link), không tải được
 * thì hiện chữ cái đầu của tên resource.
 */
function Thumb({ url, title }) {
  const [failed, setFailed] = useState(false)
  const host = url ? hostOf(url) : null
  const letter = (Array.from(title.trim())[0] ?? '?').toUpperCase()
  return (
    <div className="rs-thumb">
      {host && host !== 'link' && !failed
        ? <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`}
               alt="" width={28} height={28} loading="lazy" onError={() => setFailed(true)} />
        : <span>{letter}</span>}
    </div>
  )
}

// Dùng biến màu của theme nên tự đổi theo nền sáng/tối.
const CSS = `
.rs-filter{display:flex;gap:6px;overflow-x:auto;padding:12px 0 2px;margin:0 -2px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.rs-filter::-webkit-scrollbar{display:none}
.rs-fwrap{display:inline-flex;align-items:center;flex:0 0 auto}
.rs-fchip{flex:0 0 auto;font:inherit;font-size:13px;min-height:36px;padding:4px 12px;border-radius:99px;border:1px solid var(--rule);background:var(--surface);color:var(--ink);cursor:pointer;white-space:nowrap}
.rs-fchip small{opacity:.5;margin-left:2px}
.rs-fchip.on{background:var(--ink);border-color:var(--ink);color:var(--paper,#fff)}
.rs-fdel{width:28px;height:28px;margin-left:-6px;border-radius:50%;border:none;background:var(--danger);color:#fff;cursor:pointer}
.rs-fmanage{flex:0 0 auto;font:inherit;font-size:12px;background:none;border:none;color:var(--ink);opacity:.55;text-decoration:underline;cursor:pointer;padding:0 6px}
.rs-gallery{margin-top:16px;display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}
.rs-card{display:flex;flex-direction:column;gap:8px;padding:14px;border:1px solid var(--rule);border-radius:12px;background:var(--surface);color:var(--ink);cursor:pointer;min-width:0;transition:transform .12s,box-shadow .12s}
.rs-card:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(0,0,0,.10)}
.rs-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.rs-thumb{width:44px;height:44px;border-radius:10px;background:var(--rule-soft);display:grid;place-items:center;flex:0 0 auto;overflow:hidden}
.rs-thumb span{font-weight:700;font-size:18px;opacity:.7}
.rs-open{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--rule);color:var(--ink);text-decoration:none;font-size:16px;flex:0 0 auto;background:var(--surface)}
.rs-open:hover{border-color:var(--accent,var(--pine,#2f6b56));color:var(--accent,var(--pine,#2f6b56))}
.rs-title{font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.rs-note{font-size:13px;opacity:.7;line-height:1.4;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.rs-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:auto}
.rs-tag{font-size:11px;padding:2px 8px;border-radius:99px;background:var(--rule-soft)}
@media (max-width:400px){.rs-gallery{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.rs-card{padding:10px}}
`
