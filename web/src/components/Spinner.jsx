import Icon from './Icon'

// Small spinning indicator for buttons that are waiting on the server
export default function Spinner({ className = '' }) {
  return <Icon name="progress_activity" className={`animate-spin text-[18px] leading-none ${className}`} />
}
