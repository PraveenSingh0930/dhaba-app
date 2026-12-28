import { useEffect, useState } from 'react'
import { Skeleton } from './Skeleton'

// Image that shows a shimmer while it downloads, then fades in from a soft blur.
// If the image fails, the fallback (or nothing) is shown instead.
export default function SmartImage({ src, alt = '', className = '', imgClassName = '', fallback = null, rounded = 'rounded-xl' }) {
  const [state, setState] = useState(src ? 'loading' : 'error')

  useEffect(() => {
    if (!src) return setState('error')
    setState('loading')
    const probe = new Image()
    probe.onload = () => setState('ok')
    probe.onerror = () => setState('error')
    probe.src = src
    return () => {
      probe.onload = null
      probe.onerror = null
    }
  }, [src])

  if (state === 'error') return fallback

  return (
    <div className={`relative overflow-hidden ${rounded} ${className}`}>
      {state === 'loading' && <Skeleton className="absolute inset-0 rounded-none" />}
      <img
        src={src}
        alt={alt}
        decoding="async"
        loading="lazy"
        onLoad={() => setState('ok')}
        onError={() => setState('error')}
        className={`w-full h-full object-cover transition-[opacity,filter,transform] duration-500 ease-out ${
          state === 'ok' ? 'opacity-100 blur-0 scale-100' : 'opacity-0 blur-md scale-105'
        } ${imgClassName}`}
      />
    </div>
  )
}
