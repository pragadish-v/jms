// Shop logo used on login, setup and loading screens before Settings are loaded.
export default function BrandMark({ size = 'md' }) {
  const sizes = {
    sm: 'h-9 w-16',
    md: 'h-12 w-24',
    lg: 'h-16 w-32',
  }
  return (
    <span
      className={`${sizes[size]} inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-slate-200`}
    >
      <img src="/logo.jpg" alt="" className="h-full w-full object-contain" />
    </span>
  )
}
