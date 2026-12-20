import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageTransition from '../components/PageTransition';
import AuthVisual from '../components/auth/AuthVisual';
import SocialAuthButtons from '../components/auth/SocialAuthButtons';
import { useToast } from '../context/ToastContext';
import Input from '../components/ui/Input/Input';
import Button from '../components/ui/Button/Button';

export default function RegisterPage() {
  const [form, setForm] = useState({
    fullName: '',
    dob: '',
    gender: '',
    email: '',
    password: '',
    confirmPassword: '',
    terms: false,
  });

  const navigate = useNavigate()
  const toast = useToast()
  const validateEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
  const today = new Date().toISOString().split('T')[0]
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [errorMessage, setErrorMessage] = useState(null)

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextErrors = {}

    if (!form.fullName || form.fullName.trim().length < 4) {
      nextErrors.fullName = 'Họ và tên phải có ít nhất 4 ký tự'
    }
    if (!form.dob) {
      nextErrors.dob = 'Vui lòng chọn ngày sinh'
    } else {
      const selectedDob = new Date(form.dob)
      const maxDob = new Date()
      selectedDob.setHours(0, 0, 0, 0)
      maxDob.setHours(0, 0, 0, 0)
      if (selectedDob > maxDob) {
        nextErrors.dob = 'Ngày sinh không được lớn hơn ngày hiện tại'
      }
    }
    if (!form.gender) {
      nextErrors.gender = 'Vui lòng chọn giới tính'
    }
    if (!form.email || !validateEmail(form.email)) {
      nextErrors.email = 'Vui lòng nhập email hợp lệ'
    }
    if (!form.password || [...form.password].length < 12 || [...form.password].length > 64 || new TextEncoder().encode(form.password).length > 72) {
      nextErrors.password = 'Mật khẩu 12–64 ký tự, tối đa 72 byte'
    }
    if (form.password !== form.confirmPassword) {
      nextErrors.confirmPassword = 'Mật khẩu xác nhận không khớp'
    }
    if (!form.terms) {
      nextErrors.terms = 'Bạn cần đồng ý với Điều khoản & Chính sách bảo mật.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    setErrors({})
    setErrorMessage(null)
    setIsSubmitting(true)
    const payload = {
      displayName: form.fullName,
      email: form.email.trim(),
      password: form.password,
      confirmPassword: form.confirmPassword,
      gender: form.gender,
      dateOfBirth: form.dob,
    }
    import('../lib/api').then(({ default: api }) => {
      api.register(payload)
        .then(() => {
          setIsSubmitting(false)
          toast.success('Đăng ký thành công. Hãy xác minh email trước khi đăng nhập.')
          navigate('/login')
        })
        .catch((err) => {
          const fieldErrors = err?.response?.data?.errors || {}
          if (Object.keys(fieldErrors).length > 0) {
            setErrors(Object.fromEntries(
              Object.entries(fieldErrors).map(([key, value]) => [({dateOfBirth:'dob',displayName:'fullName'})[key] || key, Array.isArray(value) ? value[0] : value])
            ))
            setErrorMessage(null)
          } else {
            const msg = err?.response?.data?.message || err?.response?.data?.error || 'Lỗi khi đăng ký'
            setErrorMessage(msg)
          }
          setIsSubmitting(false)
        })
    })
  };

  return (
    <PageTransition>
      <main className="auth-layout" style={{ flexDirection: 'row' }}>

        {/* ── Form Side (40%) — bên trái ────────────────────────── */}
        <section className="auth-form-side register-form-side">
          <div className="auth-form-wrapper">

            {/* Mobile brand */}
            <div style={{ display: 'block', marginBottom: 'var(--space-32)' }} className="hide-on-desktop">
              <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 'var(--font-weight-bold)', color: 'var(--color-accent)' }}>TramSpace</h1>
            </div>

            {/* Header */}
            <header style={{ textAlign: 'left', marginBottom: 'var(--space-32)' }}>
              <h2 style={{ fontSize: 'var(--text-2xl)', fontWeight: 'var(--font-weight-bold)', color: 'var(--color-ink)', marginBottom: 'var(--space-8)' }}>
                Tạo tài khoản của bạn
              </h2>
              <p style={{ fontSize: 'var(--text-base)', color: 'var(--color-ink-soft)' }}>
                Tham gia cùng hàng ngàn người đang chia sẻ khoảnh khắc
                và xây dựng cộng đồng.
              </p>
            </header>

            {/* Form */}
            <form
              onSubmit={handleSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' }}
            >
              {/* Full Name */}
              <Input
                id="fullName"
                label="Họ và tên"
                type="text"
                placeholder="Nguyễn Văn A"
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                required
                error={errors.fullName}
              />

              {/* Date of Birth */}
              <Input
                id="dob"
                label="Ngày sinh"
                type="date"
                value={form.dob}
                max={today}
                onChange={(e) => setForm((p) => ({ ...p, dob: e.target.value }))}
                required
                error={errors.dob}
              />

              {/* Gender */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', width: '100%' }}>
                <label htmlFor="gender" style={{ fontFamily: 'var(--font-family-base)', fontSize: 'var(--text-sm)', fontWeight: 'var(--font-weight-medium)', color: errors.gender ? 'var(--color-error)' : 'var(--color-ink)' }}>
                  Giới tính
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <select
                    id="gender"
                    style={{
                      width: '100%',
                      fontFamily: 'var(--font-family-base)',
                      fontSize: 'var(--text-base)',
                      color: 'var(--color-ink)',
                      backgroundColor: errors.gender ? 'var(--color-error-bg)' : 'var(--color-surface)',
                      borderRadius: 'var(--radius-md)',
                      border: errors.gender ? '1.5px solid var(--color-error)' : '1.5px solid var(--color-ink-soft)',
                      opacity: errors.gender ? 1 : 0.8,
                      padding: 'var(--space-12) var(--space-16)',
                      appearance: 'none',
                      outline: 'none',
                    }}
                    value={form.gender}
                    onChange={(e) => setForm((p) => ({ ...p, gender: e.target.value }))}
                    required
                  >
                    <option value="" disabled>Chọn giới tính</option>
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                  </select>
                  <span
                    className="material-symbols-outlined"
                    style={{
                      position: 'absolute', right: 'var(--space-16)', pointerEvents: 'none', 
                      color: errors.gender ? 'var(--color-error)' : 'var(--color-ink-soft)'
                    }}
                  >
                    expand_more
                  </span>
                </div>
                {errors.gender && (
                  <span style={{ fontFamily: 'var(--font-family-base)', fontSize: 'var(--text-xs)', color: 'var(--color-error)', fontWeight: 'var(--font-weight-medium)', marginTop: 2 }}>
                    {errors.gender}
                  </span>
                )}
              </div>

              {/* Email */}
              <Input
                id="email"
                label="Địa chỉ Email"
                type="email"
                placeholder="email@example.com"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                required
                error={errors.email}
              />

              {/* Password */}
              <Input
                id="password"
                label="Mật khẩu"
                type="password"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                required
                error={errors.password}
              />

              {/* Confirm Password */}
              <Input
                id="confirmPassword"
                label="Xác nhận mật khẩu"
                type="password"
                placeholder="••••••••"
                value={form.confirmPassword}
                onChange={(e) => setForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                required
                error={errors.confirmPassword}
              />

              {/* Terms */}
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-12)', cursor: 'pointer', marginTop: 'var(--space-8)' }}>
                <input
                  type="checkbox"
                  checked={form.terms}
                  onChange={(e) => setForm((p) => ({ ...p, terms: e.target.checked }))}
                  style={{ accentColor: 'var(--color-accent)', width: 18, height: 18, flexShrink: 0, marginTop: 2 }}
                />
                <span style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink-soft)', lineHeight: 1.5 }}>
                  Tôi đồng ý với{' '}
                  <a href="#" style={{ color: 'var(--color-accent)', fontWeight: 'var(--font-weight-bold)', textDecoration: 'none' }}>Điều khoản</a>
                  {' & '}
                  <a href="#" style={{ color: 'var(--color-accent)', fontWeight: 'var(--font-weight-bold)', textDecoration: 'none' }}>Chính sách bảo mật</a>.
                </span>
              </label>
              {errors.terms && (
                <div style={{ color: 'var(--color-error)', fontSize: 'var(--text-xs)', fontWeight: 'var(--font-weight-medium)' }}>{errors.terms}</div>
              )}

              {/* Submit */}
              <Button type="submit" variant="primary" fullWidth isLoading={isSubmitting} style={{ marginTop: 'var(--space-12)' }}>
                Tạo tài khoản
              </Button>

              {errorMessage && (
                <div style={{ color: 'var(--color-error)', marginTop: 'var(--space-8)', fontSize: 'var(--text-sm)', textAlign: 'center' }}>{errorMessage}</div>
              )}

              {/* Social */}
              <SocialAuthButtons label="tiếp tục với" />

              {/* Footer */}
              <div style={{ marginTop: 'var(--space-24)', textAlign: 'center', fontSize: 'var(--text-base)', color: 'var(--color-ink-soft)' }}>
                Đã có tài khoản?{' '}
                <Link to="/login" style={{ color: 'var(--color-accent)', fontWeight: 'var(--font-weight-bold)', textDecoration: 'none' }}>Đăng nhập</Link>
              </div>
            </form>
          </div>
        </section>

        {/* ── Visual Side (60%) — bên phải ──────────────────────── */}
        <AuthVisual cards="register" />

      </main>
    </PageTransition>
  );
}
