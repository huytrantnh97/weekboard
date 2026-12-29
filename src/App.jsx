import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { supabase } from './lib/api'
import { toEmail } from './lib/identity'
import Dashboard from './pages/Dashboard'
import Planning from './pages/Planning'
import Done from './pages/Done'
import Resources from './pages/Resources'
import PullToRefresh from './components/PullToRefresh'
import Splash from './components/Splash'
import './lib/style'   // font + style thống nhất cho toàn app

export default function App() {
  const [session, setSession] = useState(undefined)
  const [page, setPage] = useState('home')
  const [tick, setTick] = useState(0)
  const homeScroll = useRef(0)
  // Màn hình chờ hiện tối thiểu 0,6 giây cho trọn hiệu ứng, không nháy rồi tắt
  const [splashMin, setSplashMin] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSplashMin(true), 600)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // Kéo xuống để làm mới: các trang tải lại dữ liệu ở nền (dữ liệu cũ vẫn hiện trong lúc chờ).
  const refresh = useCallback(async () => {
    setTick((t) => t + 1)
    await new Promise((r) => setTimeout(r, 400))
  }, [])

  /** Chuyển tab. Rời màn hình chính thì nhớ vị trí cuộn để quay lại đúng chỗ. */
  const go = useCallback((next) => {
    setPage((cur) => {
      if (cur === 'home') homeScroll.current = window.scrollY
      return next
    })
  }, [])

  useLayoutEffect(() => {
    window.scrollTo(0, page === 'home' ? homeScroll.current : 0)
  }, [page])

  if (session === undefined || !splashMin) return <Splash />
  if (!session) return <SignIn />

  const back = () => go('home')
  // Màn hình chính luôn sống (chỉ ẩn khi sang tab khác) → quay lại là hiện ngay.
  // Sang ngày mới thì dựng lại để các mốc "hôm nay / tuần này" được tính lại.
  const dayKey = new Date().toDateString()

  return (
    <PullToRefresh onRefresh={refresh}>
      <style>{TRANSITION_CSS}</style>

      <div style={{ display: page === 'home' ? 'block' : 'none' }}
           className={page === 'home' ? 'page-in' : ''}>
        <Dashboard key={dayKey} meId={session.user.id}
                   active={page === 'home'} refreshKey={tick}
                   onOpenPlanning={() => go('plan')}
                   onOpenDone={() => go('done')}
                   onOpenResources={() => go('resource')}
                   onSignOut={() => supabase.auth.signOut()} />
      </div>

      {page !== 'home' && (
        <div className="page-in" key={page}>
          {page === 'plan' && <Planning key={tick} onDone={back} />}
          {page === 'done' && <Done key={tick} meId={session.user.id} onBack={back} />}
          {page === 'resource' && <Resources key={tick} meId={session.user.id} onBack={back} />}
        </div>
      )}
    </PullToRefresh>
  )
}

/**
 * Hiệu ứng chuyển trang + khung xám mờ (skeleton) dùng chung cho mọi trang.
 * Tắt hiệu ứng khi điện thoại bật "giảm chuyển động".
 */
const TRANSITION_CSS = `
.page-in{animation:wb-page-in .18s ease-out}
@keyframes wb-page-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.skel{border-radius:8px;background:linear-gradient(90deg,var(--rule-soft) 25%,color-mix(in srgb,var(--rule-soft) 40%,transparent) 50%,var(--rule-soft) 75%);background-size:200% 100%;animation:wb-skel 1.2s ease-in-out infinite}
@keyframes wb-skel{from{background-position:200% 0}to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.page-in,.skel{animation:none}}
`

function SignIn() {
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    setErr(null)
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({
      email: toEmail(id), password: pw,
    })
    setBusy(false)
    if (error) setErr(error.message)
  }

  const field = {
    font: 'inherit', fontSize: 15, padding: '10px 12px',
    border: '1px solid var(--rule)', borderRadius: 'var(--r-sm)',
    background: 'var(--surface)', color: 'var(--ink)', width: '100%',
  }

  return (
    <div className="app" style={{ maxWidth: 340, paddingTop: 100 }}>
      <div className="eyebrow">WeekBoard</div>
      <h1 style={{ marginBottom: 20 }}>Đăng nhập</h1>

      <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        <input style={field} autoFocus required autoComplete="username"
               placeholder="Tên đăng nhập"
               value={id} onChange={(e) => setId(e.target.value)} />
        <input style={field} type="password" required autoComplete="current-password"
               placeholder="Mật khẩu"
               value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'Đang vào…' : 'Vào app'}
        </button>
      </form>

      {err && (
        <p style={{ color: 'var(--danger)', fontSize: 13, marginTop: 12 }}>
          {err === 'Invalid login credentials'
            ? 'Sai tên đăng nhập hoặc mật khẩu.'
            : err}
        </p>
      )}
    </div>
  )
}
