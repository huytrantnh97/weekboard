import { useEffect, useState } from 'react'
import { listChildren, createChild, setDone } from '../lib/api'

/**
 * Vòng tròn nhỏ thể hiện tiến độ việc con: phần tô = số việc con đã xong.
 * kids = { done, total }. Không có việc con thì không hiện gì.
 */
export function ProgressRing({ kids, size = 16 }) {
  if (!kids?.total) return null
  const r = (size - 3) / 2
  const c = 2 * Math.PI * r
  const pct = kids.done / kids.total
  const full = kids.done === kids.total
  return (
    <span className="pr" title={`${kids.done}/${kids.total} việc con đã xong`}
          aria-label={`${kids.done} trên ${kids.total} việc con đã xong`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flex: '0 0 auto', verticalAlign: 'middle' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden
           style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none"
                stroke="var(--rule, rgba(0,0,0,.15))" strokeWidth="2.5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none"
                stroke={full ? 'var(--pine, #2f6b56)' : 'var(--danger, #e5534b)'} strokeWidth="2.5"
                strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.6, fontVariantNumeric: 'tabular-nums' }}>
        {kids.done}/{kids.total}
      </span>
    </span>
  )
}

/**
 * Danh sách việc con của một việc mẹ + ô thêm việc con (breakdown).
 * Việc con chỉ tạo được từ đây. Chỉ một cấp: việc con không có việc con.
 *
 * onOpen(child): mở form sửa việc con (nếu nơi dùng hỗ trợ)
 * onChanged():   báo nơi dùng tải lại (để vòng tiến độ ở danh sách cập nhật)
 */
export default function Subtasks({ parent, onOpen, onChanged }) {
  const [kids, setKids] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => listChildren(parent.id).then(setKids).catch(console.warn)
  useEffect(() => { load() }, [parent.id])   // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (e) => {
    e.preventDefault()
    const t = draft.trim()
    if (!t || busy) return
    setBusy(true)
    try {
      await createChild(parent, t)
      setDraft('')
      await load()
      onChanged?.()
    } finally { setBusy(false) }
  }

  const toggle = async (k) => {
    const on = k.status !== 'done'
    setKids((xs) => xs.map((x) => (x.id === k.id ? { ...x, status: on ? 'done' : 'open' } : x)))
    await setDone(k.id, on)
    onChanged?.()
  }

  const done = kids.filter((k) => k.status === 'done').length

  return (
    <div className="st">
      <style>{CSS}</style>
      <div className="st-head">
        <span className="eyebrow">Việc con</span>
        <ProgressRing kids={{ done, total: kids.length }} />
      </div>

      {kids.map((k) => (
        <div key={k.id} className={`st-row ${k.status === 'done' ? 'done' : ''}`}>
          <input type="checkbox" checked={k.status === 'done'} onChange={() => toggle(k)}
                 aria-label={k.status === 'done' ? 'Bỏ đánh dấu xong' : 'Đánh dấu xong'} />
          {onOpen
            ? <button type="button" className="st-title" onClick={() => onOpen(k)}>{k.title}</button>
            : <span className="st-title">{k.title}</span>}
          {(k.start_date || k.start_time) && (
            <span className="st-when">
              {k.start_date ? `${+k.start_date.slice(8, 10)}/${+k.start_date.slice(5, 7)}` : ''}
              {k.start_time ? ` ${k.start_time.slice(0, 5)}` : ''}
            </span>
          )}
        </div>
      ))}

      <form className="st-add" onSubmit={add}>
        <input className="field" placeholder={kids.length ? 'Thêm việc con…' : 'Chia nhỏ việc này: gõ việc con rồi Enter'}
               value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button type="submit" className="btn" disabled={busy || !draft.trim()}>Thêm</button>
      </form>
    </div>
  )
}

const CSS = `
.st{display:grid;gap:4px}
.st-head{display:flex;align-items:center;gap:8px;margin-bottom:2px}
.st-row{display:flex;align-items:center;gap:10px;min-height:40px}
.st-row input{width:18px;height:18px;flex:0 0 auto}
.st-title{flex:1;min-width:0;font:inherit;text-align:left;background:none;border:none;color:var(--ink);padding:6px 0;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-row.done .st-title{text-decoration:line-through;opacity:.5}
.st-when{font-size:12px;opacity:.5;font-variant-numeric:tabular-nums}
.st-add{display:flex;gap:6px;margin-top:4px}
.st-add .field{flex:1;min-width:0}
`
