import { useEffect, useRef, useState } from 'react'
import { format, getISODay } from 'date-fns'
import { DAY_LABEL, iso } from '../lib/dates'
import { saveJournal } from '../lib/api'

const AUTOSAVE_MS = 1000

/**
 * Ghi chú của một ngày, mở toàn màn hình để có chỗ viết thật sự.
 * Tự lưu ~1 giây sau khi ngừng gõ, và lưu nốt khi đóng — không cần bấm Lưu.
 * Dùng style nội tuyến thay vì class .modal để không phải sửa index.css —
 * .modal bị giới hạn chiều rộng và canh giữa, không hợp ở đây.
 */
export default function JournalModal({ date, initialContent = '', onClose, onSaved }) {
  const [text, setText] = useState(initialContent)
  const [status, setStatus] = useState('')        // '' | dirty | saving | saved | error
  const [err, setErr] = useState(null)
  const saved = useRef(initialContent)            // nội dung đã nằm trong DB
  const latest = useRef(initialContent)           // nội dung đang có trong ô nhập
  const timer = useRef(null)
  const changed = useRef(false)                   // đã lưu được ít nhất một lần

  const save = async () => {
    clearTimeout(timer.current)
    const v = latest.current
    if (v === saved.current) { setStatus((s) => (s === 'dirty' ? 'saved' : s)); return true }
    setStatus('saving'); setErr(null)
    try {
      await saveJournal(iso(date), v)
      saved.current = v
      changed.current = true
      // Trong lúc đang lưu mà gõ tiếp thì vẫn còn phần chưa lưu
      setStatus(latest.current === v ? 'saved' : 'dirty')
      return true
    } catch (e) {
      setErr(e.message ?? String(e))
      setStatus('error')
      return false
    }
  }

  const change = (v) => {
    setText(v)
    latest.current = v
    setStatus('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(save, AUTOSAVE_MS)
  }

  const close = async () => {
    const ok = await save()
    if (!ok && !confirm('Chưa lưu được (mất mạng?). Vẫn đóng? Nội dung vừa gõ sẽ mất.')) return
    if (changed.current) onSaved?.(saved.current.trim())
    onClose()
  }

  // Esc để đóng (có lưu); Ctrl/Cmd + Enter để lưu ngay
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') close()
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Khoá cuộn trang nền trong lúc mở toàn màn hình
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  // Bị đóng theo cách khác (đổi trang, làm mới…) khi chưa kịp tự lưu → lưu nốt
  useEffect(() => () => {
    clearTimeout(timer.current)
    if (latest.current !== saved.current) saveJournal(iso(date), latest.current).catch(console.warn)
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 70,
        background: 'var(--paper)',
        display: 'flex', flexDirection: 'column',
        padding: 'max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 12 }}>
        <h2>Nhật ký</h2>
        <span className="eyebrow">
          {DAY_LABEL[getISODay(date)]} {format(date, 'd/M/yyyy')}
        </span>
        <button className="btn ghost" style={{ marginLeft: 'auto' }} onClick={close}>
          Đóng
        </button>
      </div>

      {/* flex:1 để ô nhập chiếm hết chỗ còn lại, kể cả khi bàn phím ảo
          đẩy chiều cao khung nhìn xuống */}
      <textarea
        className="field"
        autoFocus
        placeholder="Hôm nay thế nào…"
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => { if (latest.current !== saved.current) save() }}
        style={{
          flex: 1, resize: 'none', minHeight: 0,
          fontSize: 15, lineHeight: 1.65, padding: 14,
        }}
      />

      {err && <p style={{ color: 'var(--danger)', fontSize: 13, marginTop: 8 }}>{err}</p>}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
        <button className="btn primary" onClick={close} disabled={status === 'saving'}>
          Xong
        </button>
        <span className="card-meta">
          {status === 'saving' ? 'Đang lưu…'
            : status === 'saved' ? 'Đã lưu'
            : status === 'dirty' ? 'Sắp lưu…'
            : status === 'error'
              ? <button type="button" className="btn ghost" onClick={save}
                        style={{ color: 'var(--danger)' }}>Lưu lỗi — thử lại</button>
              : 'Tự động lưu khi gõ'}
        </span>
        <span className="card-meta" style={{ marginLeft: 'auto' }}>
          {text.trim() ? `${text.trim().length} ký tự` : ''}
        </span>
      </div>
    </div>
  )
}
