import { useState } from 'react'
import {
  createTopic as createGoal, updateTopic as updateGoal,
  archiveTopic as archiveGoal, deleteTopic as deleteGoal,
  createStuff, setDone,
} from '../lib/api'
import { AREAS, areaOf } from '../lib/areas'

/**
 * Goals to Brainstorm — mục cuối của trang chính.
 * Goal được xếp theo 5 Area. Bấm một goal để mở: sửa tên, Area, ghi chú, link;
 * xem các stuff thuộc goal (bấm để sửa); thêm nhanh stuff mới cho goal.
 *
 * goals:  danh sách goal (bảng "topics" trong database)
 * stuff:  mọi stuff, để đếm và liệt kê stuff thuộc từng goal
 */
export default function Goals({ goals, stuff, onChanged, onOpenStuff }) {
  const [openId, setOpenId] = useState(null)
  const [adding, setAdding] = useState(null)      // area key đang thêm goal
  const [draft, setDraft] = useState('')

  const add = async (e, area) => {
    e.preventDefault()
    const t = draft.trim()
    if (!t) return
    setDraft(''); setAdding(null)
    await createGoal(t, area)
    onChanged?.()
  }

  const groups = [
    ...AREAS.map((a) => ({ area: a, items: goals.filter((g) => g.area === a.key) })),
    { area: null, items: goals.filter((g) => !areaOf(g.area)) },   // goal cũ chưa chọn Area
  ].filter((g) => g.area || g.items.length)

  return (
    <div className="gl">
      <style>{CSS}</style>
      {groups.map(({ area, items }) => (
        <div key={area?.key ?? 'none'} className="gl-area" style={{ '--area': area?.color ?? 'var(--rule)' }}>
          <div className="gl-area-head">
            <span className="gl-dot" />
            <span className="gl-area-name">{area ? area.label : 'Chưa chọn Area'}</span>
            {area && <span className="gl-area-vi">{area.vi}</span>}
            {area && (
              <button type="button" className="gl-add" aria-label={`Thêm goal vào ${area.label}`}
                      onClick={() => { setAdding(adding === area.key ? null : area.key); setDraft('') }}>+</button>
            )}
          </div>

          {adding === area?.key && (
            <form className="gl-form" onSubmit={(e) => add(e, area.key)}>
              <input className="field" autoFocus placeholder={`Goal mới cho ${area.label}…`}
                     value={draft} onChange={(e) => setDraft(e.target.value)}
                     onKeyDown={(e) => { if (e.key === 'Escape') setAdding(null) }} />
              <button className="btn primary" type="submit" disabled={!draft.trim()}>Thêm</button>
            </form>
          )}

          {items.length === 0 && adding !== area?.key && (
            <div className="gl-empty">Chưa có goal.</div>
          )}

          {items.map((g) => {
            const mine = stuff.filter((s) => s.topic_id === g.id)
            const open = mine.filter((s) => s.status !== 'done').length
            return (
              <div key={g.id}>
                <button type="button" className={`gl-goal ${openId === g.id ? 'on' : ''}`}
                        onClick={() => setOpenId(openId === g.id ? null : g.id)}>
                  <span className="gl-goal-title">{g.title}</span>
                  {mine.length > 0 && <span className="gl-count">{open}/{mine.length}</span>}
                  {g.link && (
                    <a className="gl-link" href={g.link} target="_blank" rel="noopener noreferrer"
                       aria-label="Mở link" onClick={(e) => e.stopPropagation()}>↗</a>
                  )}
                </button>
                {openId === g.id && (
                  <GoalPanel key={g.id} goal={g} items={mine} onChanged={onChanged}
                             onOpenStuff={onOpenStuff} onClose={() => setOpenId(null)} />
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function GoalPanel({ goal, items, onChanged, onOpenStuff, onClose }) {
  const [title, setTitle] = useState(goal.title)
  const [note, setNote] = useState(goal.note ?? '')
  const [link, setLink] = useState(goal.link ?? '')
  const [draft, setDraft] = useState('')
  const [type, setType] = useState('task')

  const save = async (patch) => {
    await updateGoal(goal.id, patch)
    onChanged?.()
  }
  const saveText = () => {
    const t = title.trim()
    if (!t) return
    if (t === goal.title && note === (goal.note ?? '') && link.trim() === (goal.link ?? '')) return
    save({ title: t, note: note || null, link: link.trim() || null })
  }

  const spawn = async (e) => {
    e.preventDefault()
    const t = draft.trim()
    if (!t) return
    setDraft('')
    await createStuff({
      type, title: t, topic_id: goal.id, date_mode: 'none',
      ...(type === 'habit'
        ? { freq: 'weekly', by_weekday: [1], repeat_from: new Date().toISOString().slice(0, 10) }
        : {}),
    })
    onChanged?.()
  }

  const sorted = [...items].sort((a, b) =>
    (a.status === 'done') - (b.status === 'done') || a.title.localeCompare(b.title, 'vi'))

  return (
    <div className="gl-panel">
      <input className="field gl-title-input" value={title}
             onChange={(e) => setTitle(e.target.value)} onBlur={saveText}
             onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />

      <div className="gl-areas" role="radiogroup" aria-label="Area">
        {AREAS.map((a) => (
          <button key={a.key} type="button" role="radio" aria-checked={goal.area === a.key}
                  className={`gl-chip ${goal.area === a.key ? 'on' : ''}`} style={{ '--area': a.color }}
                  onClick={() => goal.area !== a.key && save({ area: a.key })}>
            {a.label}
          </button>
        ))}
      </div>

      <textarea className="field" rows={2} placeholder="Ghi chú, câu hỏi cần nghĩ…"
                value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveText} />
      <input type="url" className="field" placeholder="Link (https://…)"
             value={link} onChange={(e) => setLink(e.target.value)} onBlur={saveText} />

      <div className="eyebrow">Stuff thuộc goal · {items.length}</div>
      {sorted.length === 0
        ? <div className="gl-empty">Chưa có gì. Gõ vào ô dưới để bắt đầu.</div>
        : (
          <div style={{ display: 'grid', gap: 2 }}>
            {sorted.map((s) => (
              <div key={s.id} className={`gl-item ${s.status === 'done' ? 'done' : ''}`}>
                <input type="checkbox" checked={s.status === 'done'} aria-label="Đã xong"
                       onChange={async (e) => { await setDone(s.id, e.target.checked); onChanged?.() }} />
                <button type="button" className="gl-item-title" onClick={() => onOpenStuff?.(s)}>
                  {s.title}
                </button>
                <span className="gl-item-type">{s.type}</span>
              </div>
            ))}
          </div>
        )}

      <form className="gl-form" onSubmit={spawn}>
        <select className="field" style={{ width: 96, flex: '0 0 auto' }}
                value={type} onChange={(e) => setType(e.target.value)}>
          <option value="task">task</option>
          <option value="event">event</option>
          <option value="habit">habit</option>
        </select>
        <input className="field" placeholder="Nghĩ ra việc gì thì gõ vào đây…"
               value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn" type="submit" disabled={!draft.trim()}>Thêm</button>
      </form>

      <div className="gl-actions">
        <button type="button" className="btn ghost"
                onClick={async () => { await archiveGoal(goal.id); onClose(); onChanged?.() }}>
          Đánh dấu đã xong
        </button>
        <button type="button" className="btn ghost" style={{ color: 'var(--danger)' }}
                onClick={async () => {
                  if (!confirm(`Xoá goal "${goal.title}"? Các stuff thuộc goal vẫn được giữ.`)) return
                  await deleteGoal(goal.id); onClose(); onChanged?.()
                }}>
          Xoá
        </button>
        <button type="button" className="btn ghost" style={{ marginLeft: 'auto' }} onClick={onClose}>Đóng</button>
      </div>
    </div>
  )
}

const CSS = `
.gl{display:grid;gap:18px}
.gl-area{display:grid;gap:4px}
.gl-area-head{display:flex;align-items:center;gap:8px;min-height:36px}
.gl-dot{width:10px;height:10px;border-radius:50%;background:var(--area)}
.gl-area-name{font-weight:600}
.gl-area-vi{font-size:12px;opacity:.5}
.gl-add{margin-left:auto;width:36px;height:36px;border-radius:10px;border:1px solid var(--rule);background:none;color:var(--ink);font-size:18px;cursor:pointer}
.gl-goal{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:8px 12px 8px 16px;border:none;border-left:3px solid var(--area);border-radius:10px;background:var(--surface);color:var(--ink);font:inherit;text-align:left;cursor:pointer}
.gl-goal.on{background:var(--rule-soft)}
.gl-goal-title{flex:1;min-width:0;font-weight:500}
.gl-count{font-size:12px;opacity:.55;font-variant-numeric:tabular-nums}
.gl-link{color:inherit;text-decoration:none;opacity:.6;padding:4px}
.gl-empty{font-size:13px;opacity:.45;padding:4px 16px}
.gl-panel{display:grid;gap:10px;margin:6px 0 10px 16px;padding:14px;border:1px solid var(--rule);border-radius:14px;background:var(--surface)}
.gl-title-input{font-weight:600}
.gl-areas{display:flex;gap:6px;flex-wrap:wrap}
.gl-chip{font:inherit;font-size:13px;min-height:34px;padding:4px 12px;border-radius:99px;border:1px solid var(--rule);background:none;color:var(--ink);cursor:pointer}
.gl-chip.on{background:var(--area);border-color:var(--area);color:#fff}
.gl-item{display:flex;align-items:center;gap:10px;min-height:40px}
.gl-item input{width:18px;height:18px}
.gl-item-title{flex:1;min-width:0;font:inherit;background:none;border:none;color:var(--ink);text-align:left;padding:6px 0;cursor:pointer}
.gl-item.done .gl-item-title{text-decoration:line-through;opacity:.5}
.gl-item-type{font-size:11px;opacity:.45}
.gl-form{display:flex;gap:6px}
.gl-form .field{flex:1;min-width:0}
.gl-actions{display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid var(--rule-soft);padding-top:10px}
`
