// Shimmer placeholders shown while data loads, so screens keep their shape instead of jumping.
export function Skeleton({ className = '', style }) {
  return <div aria-hidden="true" style={style} className={`shimmer rounded-lg ${className}`} />
}

export function SkeletonText({ lines = 2, className = '' }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={`h-3 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />
      ))}
    </div>
  )
}

// A grid of card placeholders
export function SkeletonCards({ count = 6, className = '' }) {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-space-md ${className}`} role="status" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-surface-container-lowest rounded-xl p-space-md flex flex-col gap-space-sm shadow-sm">
          <Skeleton className="h-28 w-full rounded-lg" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  )
}

// A list of row placeholders, used for tables and orders
export function SkeletonRows({ rows = 6, className = '' }) {
  return (
    <div className={`bg-surface-container-lowest rounded-xl shadow-sm divide-y divide-surface-container ${className}`} role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-space-md p-space-md">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex-1 flex flex-col gap-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-16 hidden sm:block" />
        </div>
      ))}
    </div>
  )
}

// Full-screen loader shown before the shop opens: logo in a spinning ring, a moving bar and the label
export function ScreenLoader({ label = 'Loading...' }) {
  return (
    <main
      className="min-h-dvh flex items-center justify-center p-6 bg-gradient-to-br from-surface via-primary-fixed/30 to-surface"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="w-full max-w-xs flex flex-col items-center gap-space-md rounded-3xl bg-surface-container-lowest px-8 py-10 text-center shadow-xl">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <span className="absolute inset-0 rounded-full border-[5px] border-primary-fixed border-t-primary animate-spin" />
          <img src="/favicon.svg" alt="" className="h-16 w-16 rounded-2xl shadow-md" />
        </div>
        <p className="font-headline-md text-headline-md text-on-surface">{label}</p>
        <div className="h-1.5 w-44 overflow-hidden rounded-full bg-surface-container">
          <div className="bar-slide h-full w-1/3 rounded-full bg-primary" />
        </div>
      </div>
    </main>
  )
}

// Placeholder shaped like a whole tab, shown until its first data arrives.
// variant: 'billing' | 'cards' | 'rows' | 'dashboard' | 'form'
export function PageSkeleton({ variant = 'rows' }) {
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-space-md">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-3 w-64" />
      </div>
      <Skeleton className="h-9 w-32 rounded-lg" />
    </div>
  )
  let body
  if (variant === 'billing') {
    body = (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-space-lg">
        <div className="lg:col-span-2 flex flex-col gap-space-md">
          <Skeleton className="h-10 w-full rounded-xl" />
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-space-md">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm">
          <Skeleton className="h-5 w-32" />
          <SkeletonText lines={4} />
          <Skeleton className="h-10 w-full rounded-lg mt-space-sm" />
        </div>
      </div>
    )
  } else if (variant === 'cards') {
    body = <SkeletonCards count={6} />
  } else if (variant === 'dashboard') {
    body = (
      <div className="flex flex-col gap-space-lg">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-space-md">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    )
  } else if (variant === 'form') {
    body = (
      <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg flex flex-col gap-space-md max-w-2xl">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        ))}
      </div>
    )
  } else {
    body = <SkeletonRows rows={7} />
  }
  return (
    // Holds a steady height while the page loads, so switching tabs does not make the page jump
    <div className="flex min-h-[70dvh] flex-col gap-space-lg" role="status" aria-label="Loading">
      {header}
      {body}
    </div>
  )
}

// Matches the Orders screen: filter bar, bill list on the left, receipt on the right
export function OrdersSkeleton() {
  return (
    <section className="flex flex-col gap-space-lg" role="status" aria-label="Loading">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md bg-surface-container-lowest p-space-md rounded-xl shadow-sm">
        <div className="flex flex-wrap items-center gap-space-md flex-1">
          <Skeleton className="h-10 w-full sm:w-80 rounded-lg" />
          <div className="inline-flex p-1 bg-surface-container-low rounded-lg gap-space-xs">
            {[64, 64, 64].map((w, i) => <Skeleton key={i} className="h-7 rounded-md" style={{ width: w }} />)}
          </div>
        </div>
        <div className="flex items-center gap-space-xs">
          {[96, 80, 96].map((w, i) => <Skeleton key={i} className="h-9 rounded-lg" style={{ width: w }} />)}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-5 flex flex-col gap-space-sm">
          <div className="flex items-center gap-space-xs px-space-xs py-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-40" />
          </div>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col gap-space-sm">
              <div className="flex items-start justify-between gap-space-sm">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-space-xs">
                    <Skeleton className="h-5 w-16" />
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </div>
                  <Skeleton className="h-3 w-40" />
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-3 w-12" />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-32 rounded" />
                <Skeleton className="h-3 w-14" />
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-7 flex flex-col gap-space-md">
          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-md flex flex-col gap-space-lg">
            <div className="flex items-center justify-between gap-space-md">
              <div className="flex items-center gap-space-md">
                <Skeleton className="h-12 w-12 rounded-xl" />
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-6 w-28" />
                  <Skeleton className="h-3 w-44" />
                </div>
              </div>
              <Skeleton className="h-9 w-32 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-sm bg-surface-container-low p-space-md rounded-lg">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <Skeleton className="h-2.5 w-16" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-space-sm">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-space-md">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-4 w-12" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// Matches the Inventory screen: four summary cards, toolbar, and the stock table
export function InventorySkeleton({ canEdit = true }) {
  return (
    <section className="flex flex-col gap-space-lg" role="status" aria-label="Loading">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-space-md">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex items-center justify-between">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-2.5 w-20" />
              <Skeleton className="h-8 w-14" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-12 w-12 rounded-xl" />
          </div>
        ))}
      </div>

      <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col lg:flex-row items-center justify-between gap-space-md">
        <div className="flex flex-wrap items-center gap-space-sm w-full lg:w-auto">
          <Skeleton className="h-10 w-full sm:w-72 rounded-lg" />
          <div className="flex items-center gap-space-xs py-1">
            {[72, 88, 96, 80].map((w, i) => <Skeleton key={i} className="h-7 rounded-full" style={{ width: w }} />)}
          </div>
        </div>
        <div className="flex items-center gap-space-sm w-full lg:w-auto justify-end">
          <Skeleton className="h-10 w-36 rounded-lg" />
          {canEdit && <Skeleton className="h-10 w-36 rounded-lg" />}
        </div>
      </div>

      <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
        <div className="bg-surface-container-low flex items-center gap-space-md px-space-lg py-space-md">
          <Skeleton className="h-3 w-24 flex-1" />
          <Skeleton className="h-3 w-28 hidden md:block" />
          <Skeleton className="h-3 w-20 hidden md:block" />
          <Skeleton className="h-3 w-16" />
          {canEdit && <Skeleton className="h-3 w-24 hidden sm:block" />}
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-space-md px-space-lg py-space-md border-t border-surface-container">
            <div className="flex items-center gap-space-md flex-1 min-w-0">
              <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-44 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-4 w-20 hidden md:block" />
            <Skeleton className="h-4 w-16 hidden md:block" />
            <Skeleton className="h-6 w-20 rounded-full" />
            {canEdit && <Skeleton className="h-8 w-24 rounded-lg hidden sm:block" />}
          </div>
        ))}
      </div>
    </section>
  )
}

// Matches the Users screen: heading, add-user form, staff table
export function UsersSkeleton() {
  return (
    <section className="flex flex-col gap-space-lg" role="status" aria-label="Loading">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg grid gap-space-md md:grid-cols-5 items-end">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        ))}
        <Skeleton className="h-10 w-full md:w-28 rounded-lg" />
      </div>

      <div className="overflow-x-auto bg-surface-container-lowest rounded-xl shadow-sm">
        <div className="bg-surface-container-low flex items-center gap-space-md px-space-lg py-space-sm">
          <Skeleton className="h-3 w-16 flex-1" />
          <Skeleton className="h-3 w-16 flex-1 hidden sm:block" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-24" />
        </div>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-space-md px-space-lg py-space-md border-t border-surface-container">
            <Skeleton className="h-4 flex-1 max-w-[180px]" />
            <Skeleton className="h-4 flex-1 hidden sm:block max-w-[220px]" />
            <Skeleton className="h-7 w-28 rounded-lg" />
            <Skeleton className="h-4 w-20" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-7 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
