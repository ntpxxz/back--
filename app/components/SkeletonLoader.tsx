'use client';

export function SkeletonCalendarGrid() {
  return (
    <div className="grid grid-cols-7 auto-rows-fr gap-[1px] bg-gray-200 flex-1">
      {Array(42).fill(0).map((_, i) => (
        <div key={i} className="bg-white p-4 animate-pulse">
          <div className="h-6 bg-gray-200 rounded w-6 mb-2" />
          <div className="space-y-1">
            <div className="h-4 bg-gray-100 rounded w-full" />
            <div className="h-3 bg-gray-100 rounded w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonJobTable() {
  return (
    <div className="space-y-2">
      {Array(5).fill(0).map((_, i) => (
        <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />
      ))}
    </div>
  );
}

export function SkeletonChart() {
  return (
    <div className="h-64 bg-gray-100 rounded animate-pulse" />
  );
}

export function SkeletonMiniCalendar() {
  return (
    <div className="space-y-4 bg-gray-50 p-4 rounded-lg">
      <div className="grid grid-cols-7 gap-1">
        {Array(7).fill(0).map((_, i) => (
          <div key={i} className="h-6 bg-gray-200 rounded animate-pulse" />
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array(35).fill(0).map((_, i) => (
          <div key={i} className="h-8 bg-gray-200 rounded animate-pulse" />
        ))}
      </div>
    </div>
  );
}
