import { useState } from 'react'
import { useTranslation } from 'react-i18next'

// Input with a leading icon and a label above it, shared by the sign-in / sign-up forms
export function AuthField({ icon, label, required, children, hint }) {
  return (
    <div className="auth-field">
      {label && <label className="auth-label">{label}{required && <span className="text-danger ms-1">*</span>}</label>}
      <div className="auth-input">
        {icon && <i className={`fas ${icon} auth-input-icon`} />}
        {children}
      </div>
      {hint}
    </div>
  )
}

export function PasswordInput({ value, onChange, name, required, autoComplete, placeholder }) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  return (
    <>
      <input type={visible ? 'text' : 'password'} className="form-control" name={name} value={value} onChange={onChange}
        required={required} autoComplete={autoComplete} placeholder={placeholder} />
      <button type="button" className="auth-input-toggle" onClick={() => setVisible(v => !v)}
        title={visible ? t('auth.hidePassword') : t('auth.showPassword')} aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}>
        <i className={`fas ${visible ? 'fa-eye-slash' : 'fa-eye'}`} />
      </button>
    </>
  )
}

// 0..4 — length, mixed case, digits, symbols
export function passwordScore(pw) {
  if (!pw) return 0
  let score = pw.length >= 8 ? 1 : 0
  if (pw.length >= 12) score++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++
  if (/\d/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw)) score++
  return Math.min(score, 4)
}

export function PasswordStrength({ password }) {
  const { t } = useTranslation()
  if (!password) return null
  const score = passwordScore(password)
  const level = ['weak', 'weak', 'fair', 'good', 'strong'][score]
  return (
    <div className={`auth-strength auth-strength-${level}`}>
      <div className="auth-strength-bars">
        {[1, 2, 3, 4].map(i => <span key={i} className={i <= Math.max(score, 1) ? 'on' : ''} />)}
      </div>
      <small>{t(`auth.strength.${level}`)}</small>
    </div>
  )
}
