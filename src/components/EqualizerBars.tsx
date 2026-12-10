export function EqualizerBars({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-end gap-0.5 ${className}`} aria-hidden="true">
      <span className="h-full w-0.5 animate-pulse bg-current" />
      <span className="h-[60%] w-0.5 animate-pulse bg-current delay-75" />
      <span className="h-[80%] w-0.5 animate-pulse bg-current delay-150" />
    </div>
  );
}
