// Simple skeleton block shown while a record loads.
export default function LoadingCard({ label }) {
  return (
    <div
      className="mt-5 rounded-2xl bg-white p-5 shadow-card ring-1 ring-slate-200"
      aria-busy="true"
    >
      <div className="space-y-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-12 animate-pulse rounded-xl bg-slate-100" />
        ))}
      </div>
      {label && <p className="mt-3 text-sm text-slate-500">{label}</p>}
    </div>
  )
}
