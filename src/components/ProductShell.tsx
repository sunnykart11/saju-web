export function ProductShellFallback({ color = "#2B1E3F" }: { color?: string }) {
  return <div className="min-h-dvh w-full" style={{ background: color }} aria-hidden />;
}
