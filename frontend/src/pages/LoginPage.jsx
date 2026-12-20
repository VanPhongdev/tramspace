import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageTransition from '../components/PageTransition';
import AuthVisual from '../components/auth/AuthVisual';
import SocialAuthButtons from '../components/auth/SocialAuthButtons';
import { useAuth } from '../context/AuthContext';
import Input from '../components/ui/Input/Input';
import Button from '../components/ui/Button/Button';

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const navigate = useNavigate()
  const { setUser } = useAuth();
  const validateEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState(null)

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextErrors = {}

    if (!form.email || !validateEmail(form.email.trim())) {
      nextErrors.email = 'Vui lòng nhập email hợp lệ'
    }
    if (!form.password || form.password.trim().length === 0) {
      nextErrors.password = 'Vui lòng nhập mật khẩu'
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    setErrors({})
    setErrorMessage(null)
    setIsSubmitting(true)
    import('../lib/api').then(({ default: api }) => {
      api.login({ email: form.email, password: form.password })
        .then(async () => {
          try {
            const userData = await api.getMe();
            setUser(userData);
          } catch (e) {
            console.error('Không thể lấy thông tin người dùng sau khi đăng nhập', e);
          }
          setIsSubmitting(false)
          navigate('/')
        })
        .catch((err) => {
          const fieldErrors = err?.response?.data?.errors || {}
          if (Object.keys(fieldErrors).length > 0) {
            setErrors(Object.fromEntries(
              Object.entries(fieldErrors).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])
            ))
            setErrorMessage(null)
          } else {
            const msg = err?.response?.data?.message || err?.response?.data?.error || 'Tài khoản hoặc mật khẩu không đúng'
            setErrorMessage(msg)
          }
          setIsSubmitting(false)
        })
    })
  };

  return (
    <PageTransition>
      <main className="auth-layout">

        {/* ── Visual Side (60%) ─────────────────────────────────── */}
        <AuthVisual cards="login" />

        {/* ── Form Side (40%) ───────────────────────────────────── */}
        <section className="auth-form-side">
          <div className="auth-form-wrapper">

            {/* Header */}
            <div style={{ marginBottom: 'var(--space-32)', textAlign: 'center' }}>
              <h2 style={{ fontSize: 'var(--text-2xl)', fontWeight: 'var(--font-weight-bold)', color: 'var(--color-ink)', marginBottom: 'var(--space-8)' }}>
                Chào mừng trở lại
              </h2>
              <p style={{ fontSize: 'var(--text-base)', color: 'var(--color-ink-soft)' }}>
                Đăng nhập để tiếp tục hành trình của bạn trên TramSpace.
              </p>
            </div>

            {/* Form */}
            <form
              onSubmit={handleSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-20)' }}
            >
              <Input
                id="email"
                label="Địa chỉ Email"
                type="email"
                placeholder="email@tramspace.com"
                leftIcon="mail"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                required
                error={errors.email}
              />

              <Input
                id="password"
                label="Mật khẩu"
                type="password"
                placeholder="••••••••"
                leftIcon="lock"
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                required
                error={errors.password}
              />

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-8)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.remember}
                    onChange={(e) => setForm((p) => ({ ...p, remember: e.target.checked }))}
                    style={{ accentColor: 'var(--color-accent)', width: 16, height: 16 }}
                  />
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink-soft)' }}>
                    Ghi nhớ đăng nhập
                  </span>
                </label>
                <a href="#" style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-accent)', textDecoration: 'none' }}>
                  Quên mật khẩu?
                </a>
              </div>

              <Button type="submit" variant="primary" fullWidth isLoading={isSubmitting}>
                Đăng nhập
              </Button>

              {errorMessage && (
                <div style={{ color: 'var(--color-error)', fontSize: 'var(--text-sm)', textAlign: 'center' }}>
                  {errorMessage}
                </div>
              )}
            </form>

            {/* Social */}
            <SocialAuthButtons label="đăng nhập với" />

            {/* Footer */}
            <div style={{ marginTop: 'var(--space-32)', textAlign: 'center', fontSize: 'var(--text-base)', color: 'var(--color-ink-soft)' }}>
              Chưa có tài khoản?{' '}
              <Link to="/register" style={{ color: 'var(--color-accent)', fontWeight: 'var(--font-weight-bold)', textDecoration: 'none' }}>Tạo tài khoản mới</Link>
            </div>

          </div>
        </section>
      </main>
    </PageTransition>
  );
}
