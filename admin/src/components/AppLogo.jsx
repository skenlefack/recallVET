import { useId } from 'react'

// Full RecallVET logo (same mark as the website favicon + word mark); compact = mark only
export default function AppLogo({ compact = false, tagline }) {
  const gradientId = useId()
  return (
    <span className="rv-logo">
      <svg className="rv-logo-mark" viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#2db85a" />
            <stop offset="100%" stopColor="#0d4f2b" />
          </linearGradient>
        </defs>
        <rect width="100" height="100" rx="26" fill={`url(#${gradientId})`} />
        <circle cx="38" cy="30" r="7.5" fill="white" />
        <circle cx="62" cy="30" r="7.5" fill="white" />
        <circle cx="23" cy="46" r="6.5" fill="white" />
        <circle cx="77" cy="46" r="6.5" fill="white" />
        <ellipse cx="50" cy="66" rx="21" ry="17" fill="white" />
        <path d="M47 58h6v6h6v6h-6v6h-6v-6h-6v-6h6z" fill="#1a8b3f" />
      </svg>
      {!compact && (
        <span className="rv-logo-text">
          <span className="rv-logo-word">Recall<b>VET</b></span>
          {tagline && <span className="rv-logo-tagline">{tagline}</span>}
        </span>
      )}
    </span>
  )
}
