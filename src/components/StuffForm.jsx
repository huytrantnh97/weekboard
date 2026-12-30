import { useEffect, useState } from 'react'
import {
  createStuff, updateStuff, deleteStuff, normalise,
  listResources, listLinkedResources, linkResource, unlinkResource,
  listShareTargets, shareStuff, notifyShare, listChildren,
} from '../lib/api'
import Subtasks from './Subtasks'
import { AREAS } from '../lib/areas'
import { DAY_LABEL } from '../lib/dates'
import { DateField, MonthField } from './DateField'
import ShareBox from './ShareBox'

const DURATIONS = [15, 30, 45, 60, 90, 120]
const durText = (m) => (m < 60 ? `${m} phút` : m % 60 ? `${Math.floor(m / 60)}g${String(m % 60).padStart(2, '0')}` : `${m / 60} giờ`)

const empty = {
  type: 'task', title: '', note: '', link: '', topic_id: null,
  date_mode: 'none', start_date: '', end_date: '', month: '', start_time: '', duration_min: 30,
  freq: 'weekly', by_weekday: [], by_monthday: [], repeat_from: '', repeat_until: '',
  deadline: '',
}

/** Đổ dữ liệu một stuff đã có vào state của form. */
function fromItem(it) {
  if (!it) return empty
  return {
    ...empty,
    type: it.type,
    title: it.title ?? '',
    note: it.note ?? '',
    link: it.link ?? '',
    topic_id: it.topic_id ?? null,
    date_mode: it.date_mode ?? 'none',
    start_date: it.start_date ?? '',
    end_date: it.end_date ?? '',
    month: it.date_mode === 'month' && it.start_date ? it.start_date.slice(0, 7) : '',
    start_time: it.start_time ? it.start_time.slice(0, 5) : '',
    duration_min: Number(it.duration_min) > 0 ? Number(it.duration_min) : 30,
    freq: it.freq ?? 'weekly',
    by_weekday: it.by_weekday ?? [],
    by_monthday: it.by_monthday ?? [],
    repeat_from: it.repeat_from ?? '',
    repeat_until: it.repeat_until ?? '',
    deadline: it.deadline ?? '',
  }
}

/**
 * Dùng cho cả thêm mới và sửa.
 * item = null  → thêm mới
 * item = stuff → sửa, hiện thêm nút Xoá
 */
export default function StuffForm({ item = null, topics = [], defaultDate = null, meId = null,
                                    defaultType = null, onSaved, onCancel, onDeleted,
                                    onOpenStuff, onChanged }) {
  const [f, setF] = useState(() => {
    const base = !item && defaultType ? { ...fromItem(null), type: defaultType } : fromItem(item)
    if (!item && defaultDate) return { ...base, date_mode: 'single', start_date: defaultDate }
    return base
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  // Resource liên quan: đang sửa → link/bỏ link ngay; thêm mới → link sau khi lưu
  const [allResources, setAllResources] = useState([])
  const [linked, setLinked] = useState([])
  useEffect(() => {
    listResources().then(setAllResources).catch(console.warn)
    if (item?.id) listLinkedResources(item.id).then(setLinked).catch(console.warn)
  }, [item?.id])
  const addResource = async (id) => {
    const r = allResources.find((x) => x.id === id)
    if (!r || linked.some((x) => x.id === id)) return
    if (item?.id) await linkResource(item.id, id)
    setLinked((l) => [...l, r])
  }
  // Chia sẻ ngay khi thêm mới: chọn trước, chia sẻ sau khi lưu xong
  const [targets, setTargets] = useState([])
  const [shareTo, setShareTo] = useState([])
  useEffect(() => {
    if (!item) listShareTargets().then(setTargets).catch(console.warn)
  }, [item])

  const removeResource = async (id) => {
    if (item?.id) await unlinkResource(item.id, id)
    setLinked((l) => l.filter((x) => x.id !== id))
  }
  const editing = !!item
  // Người mới (chưa lưu) luôn là chủ. Đang sửa: chỉ chủ mới thấy Xoá / Chia sẻ —
  // người được người khác chia sẻ cho chỉ xem/sửa nội dung, không quản lý quyền.
  const isOwner = !editing || item.user_id === meId

  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const toggleIn = (k, v) =>
    set(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v])

  const save = async (e) => {
    e.preventDefault()
    if (!f.title.trim()) return
    setErr(null); setBusy(true)
    try {
      const payload = { ...f, title: f.title.trim() }
      // Thời lượng: số phút hợp lệ (5–1440), sai thì về mặc định 30
      const d = Math.round(Number(payload.duration_min))
      payload.duration_min = d >= 5 && d <= 1440 ? d : 30

      if (payload.type !== 'habit') {
        payload.freq = null; payload.by_weekday = null; payload.by_monthday = null
        payload.repeat_from = null; payload.repeat_until = null
      } else {
        payload.deadline = null     // habit không có deadline
      }

      // Giữ / gỡ ngày đã xếp cho khớp với khoảng ngày mới
      if (editing) {
        if (payload.date_mode === 'none') payload.planned_date = null
        else if (payload.date_mode !== 'single' && item.planned_date) {
          const p = item.planned_date
          const lo = payload.date_mode === 'month'
            ? `${payload.month}-01` : payload.start_date
          if (!lo || p < lo || (payload.end_date && p > payload.end_date && payload.date_mode === 'range'))
            payload.planned_date = null
        }
      }

      // normalise() lọc về đúng các cột có thật — cả hai nhánh đều phải qua đây
      if (editing) await updateStuff(item.id, normalise(payload))
      else {
        const created = await createStuff(payload)
        for (const r of linked) await linkResource(created.id, r.id)
        for (const email of shareTo) {
          await shareStuff(created.id, email)
          // Báo Telegram cho người nhận; lỗi ở đây không làm hỏng việc chia sẻ
          try { await notifyShare('stuff', created.id, email) } catch (e3) { console.warn(e3) }
        }
      }
      onSaved?.()
    } catch (e2) {
      setErr(e2.message ?? String(e2))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    const kids = item.parent_id ? [] : await listChildren(item.id).catch(() => [])
    const extra = kids.length ? `\nCả ${kids.length} việc con cũng bị xoá theo.` : ''
    if (!confirm(`Xoá "${item.title}"?${extra}\n\nKhông thể hoàn tác.`)) return
    setBusy(true)
    try { await deleteStuff(item.id); onDeleted?.() }
    catch (e2) { setErr(e2.message ?? String(e2)); setBusy(false) }
  }

  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <h2>{editing ? 'Sửa' : 'Thêm mới'}</h2>
        {item?.parent_id && (
          <span className="card-meta">↳ Việc con của: {item._parentTitle ?? 'việc mẹ'}</span>
        )}
        <button className="btn ghost" type="button" style={{ marginLeft: 'auto' }}
                onClick={onCancel}>Đóng</button>
      </div>

      <Row label="Loại">
        {['task', 'event', 'habit'].map((t) => (
          <button type="button" key={t}
                  className={`btn ${f.type === t ? 'primary' : ''}`}
                  onClick={() => set('type', t)}>{t}</button>
        ))}
      </Row>

      <input className="field" placeholder="Tên việc…" autoFocus
             value={f.title} onChange={(e) => set('title', e.target.value)} />

      {f.type !== 'habit' ? (
        <>
          <Row label="Ngày thực hiện (khi nào làm)">
            {[['none', 'Chưa có ngày'], ['single', 'Một ngày'],
              ['range', 'Khoảng ngày'], ['month', 'Cả tháng']].map(([v, l]) => (
              <button type="button" key={v}
                      className={`btn ${f.date_mode === v ? 'primary' : ''}`}
                      onClick={() => set('date_mode', v)}>{l}</button>
            ))}
          </Row>

          {f.date_mode === 'single' && (
            <DateField value={f.start_date} onChange={(v) => set('start_date', v)} />
          )}
          {f.date_mode === 'range' && (
            <Row label="Từ – đến">
              <DateField value={f.start_date} onChange={(v) => set('start_date', v)} />
              <DateField value={f.end_date} onChange={(v) => set('end_date', v)} />
            </Row>
          )}
          {f.date_mode === 'month' && (
            <MonthField value={f.month} onChange={(v) => set('month', v)} />
          )}
        </>
      ) : (
        <>
          <Row label="Lặp">
            {[['weekly', 'Hằng tuần'], ['monthly', 'Hằng tháng']].map(([v, l]) => (
              <button type="button" key={v}
                      className={`btn ${f.freq === v ? 'primary' : ''}`}
                      onClick={() => set('freq', v)}>{l}</button>
            ))}
          </Row>
          {f.freq === 'weekly' ? (
            <Row label="Thứ">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <button type="button" key={d}
                        className={`btn ${f.by_weekday.includes(d) ? 'primary' : ''}`}
                        onClick={() => toggleIn('by_weekday', d)}>{DAY_LABEL[d]}</button>
              ))}
            </Row>
          ) : (
            <Row label="Ngày trong tháng">
              <input className="field" placeholder="vd: 5, 20, 32 (=cuối tháng)"
                     defaultValue={f.by_monthday.join(', ')}
                     onChange={(e) => set('by_monthday',
                       e.target.value.split(',').map((s) => Number(s.trim()))
                         .filter((n) => n >= 1 && n <= 32))} />
            </Row>
          )}
          <Row label="Bắt đầu / kết thúc lặp">
            <DateField value={f.repeat_from} onChange={(v) => set('repeat_from', v)} />
            <DateField value={f.repeat_until} onChange={(v) => set('repeat_until', v)} />
          </Row>
        </>
      )}

      {f.type !== 'habit' && (
        <Row label="Deadline (hạn chót — không bắt buộc)">
          <DateField value={f.deadline} onChange={(v) => set('deadline', v)} />
          {f.deadline && (
            <button type="button" className="btn ghost" onClick={() => set('deadline', '')}
                    aria-label="Bỏ deadline">×</button>
          )}
          {f.deadline && f.date_mode !== 'none' && (f.date_mode === 'month' ? `${f.month}-01` : f.start_date) > f.deadline && (
            <span className="card-meta" style={{ color: 'var(--danger)', alignSelf: 'center' }}>
              Ngày thực hiện đang sau deadline
            </span>
          )}
        </Row>
      )}

      <Row label="Giờ (không bắt buộc)">
        <input type="time" className="field" style={{ width: 'auto' }}
               value={f.start_time} onChange={(e) => set('start_time', e.target.value)} />
        {f.start_time && (
          <button type="button" className="btn ghost" onClick={() => set('start_time', '')}
                  aria-label="Bỏ giờ">×</button>
        )}
      </Row>

      <Row label="Thời lượng">
        {DURATIONS.map((m) => (
          <button type="button" key={m}
                  className={`btn ${Number(f.duration_min) === m ? 'primary' : ''}`}
                  onClick={() => set('duration_min', m)}>{durText(m)}</button>
        ))}
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="number" className="field" min={5} max={1440} step={5}
                 style={{ width: 80 }} aria-label="Thời lượng tuỳ chọn (phút)"
                 value={f.duration_min}
                 onChange={(e) => set('duration_min', e.target.value)} />
          <span className="card-meta">phút</span>
        </span>
      </Row>

      <textarea className="field" rows={2} placeholder="Ghi chú…"
                value={f.note} onChange={(e) => set('note', e.target.value)} />

      <Row label="Link">
        <span style={{ display: 'flex', gap: 6, flex: 1, minWidth: 200 }}>
          <input type="url" className="field" placeholder="https://…"
                 value={f.link} onChange={(e) => set('link', e.target.value)} />
          {f.link && (
            <a className="btn ghost" href={f.link} target="_blank" rel="noopener noreferrer"
               title="Mở link" aria-label="Mở link" style={{ flex: '0 0 auto' }}>↗</a>
          )}
        </span>
      </Row>

      <Row label="Goal (không bắt buộc)">
        <select className="field" value={f.topic_id ?? ''}
                onChange={(e) => set('topic_id', e.target.value || null)}>
          <option value="">— Không thuộc goal nào —</option>
          {/* topics = goals; xếp theo 5 Area */}
          {AREAS.map((a) => {
            const gs = topics.filter((t) => t.area === a.key)
            return gs.length > 0 && (
              <optgroup key={a.key} label={a.label}>
                {gs.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </optgroup>
            )
          })}
          {topics.filter((t) => !AREAS.some((a) => a.key === t.area)).map((t) => (
            <option key={t.id} value={t.id}>{t.title}</option>
          ))}
        </select>
      </Row>

      <Row label="Resource liên quan">
        <div style={{ display: 'grid', gap: 6, width: '100%' }}>
          {linked.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {linked.map((r) => (
                <span key={r.id} className="share-chip">
                  {r.url
                    ? <a href={r.url} target="_blank" rel="noopener noreferrer"
                         style={{ color: 'inherit' }}>{r.title} ↗</a>
                    : r.title}
                  <button type="button" onClick={() => removeResource(r.id)}
                          aria-label={`Bỏ link ${r.title}`}>×</button>
                </span>
              ))}
            </div>
          )}
          {allResources.some((r) => !linked.some((x) => x.id === r.id)) && (
            <select className="field" value=""
                    onChange={(e) => e.target.value && addResource(e.target.value)}>
              <option value="">+ Gắn resource…</option>
              {allResources.filter((r) => !linked.some((x) => x.id === r.id)).map((r) => (
                <option key={r.id} value={r.id}>{r.title}</option>
              ))}
            </select>
          )}
          {allResources.length === 0 && (
            <span className="card-meta">Chưa có resource nào (thêm ở mục Resource).</span>
          )}
        </div>
      </Row>

      {/* Việc mẹ: chia nhỏ thành việc con. Việc con thì không có việc con (một cấp). */}
      {editing && f.type !== 'habit' && !item.parent_id && (
        <div style={{ borderTop: '1px solid var(--rule-soft)', paddingTop: 12 }}>
          <Subtasks parent={item} onOpen={onOpenStuff} onChanged={onChanged} />
        </div>
      )}

      {editing && !isOwner && (
        <p className="card-meta">Việc này được người khác chia sẻ với bạn.</p>
      )}

      {editing && isOwner && (
        <div style={{ borderTop: '1px solid var(--rule-soft)', paddingTop: 12 }}>
          <ShareBox id={item.id} kind="stuff" />
        </div>
      )}

      {!editing && targets.length > 0 && (
        <div style={{ borderTop: '1px solid var(--rule-soft)', paddingTop: 12 }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Chia sẻ với</div>
          {shareTo.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {shareTo.map((email) => (
                <span className="share-chip" key={email}>
                  {email.replace('@weekboard.local', '')}
                  <button type="button" aria-label={`Bỏ chia sẻ với ${email}`}
                          onClick={() => setShareTo((x) => x.filter((y) => y !== email))}>×</button>
                </span>
              ))}
            </div>
          )}
          {targets.some((t) => !shareTo.includes(t)) && (
            <select className="field" value=""
                    onChange={(e) => e.target.value && setShareTo((x) => [...x, e.target.value])}>
              <option value="">— Chọn người để chia sẻ —</option>
              {targets.filter((t) => !shareTo.includes(t)).map((t) => (
                <option key={t} value={t}>{t.replace('@weekboard.local', '')}</option>
              ))}
            </select>
          )}
          <p className="card-meta" style={{ margin: '6px 0 0' }}>Sẽ chia sẻ ngay khi bấm Lưu.</p>
        </div>
      )}

      {err && <p style={{ color: 'var(--danger)', fontSize: 13, margin: 0 }}>{err}</p>}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu'}
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>Huỷ</button>
        {editing && isOwner && (
          <button className="btn ghost" type="button" onClick={remove} disabled={busy}
                  style={{ marginLeft: 'auto', color: 'var(--danger)' }}>Xoá</button>
        )}
      </div>
    </form>
  )
}

function Row({ label, children }) {
  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{children}</div>
    </div>
  )
}
