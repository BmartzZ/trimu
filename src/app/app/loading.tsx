export default function AppLoading() {
  return (
    <div className="space-y-5 animate-pulse" aria-label="Carregando página">
      <div className="space-y-2">
        <div className="h-5 w-32 rounded-full bg-surface-muted" />
        <div className="h-8 w-56 rounded-xl bg-surface-muted" />
        <div className="h-4 w-72 max-w-full rounded-lg bg-surface-muted/70" />
      </div>

      <div className="h-14 w-full rounded-2xl border border-border-subtle bg-surface" />

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-28 rounded-2xl border border-border-subtle bg-surface" />
        <div className="h-28 rounded-2xl border border-border-subtle bg-surface" />
        <div className="h-28 rounded-2xl border border-border-subtle bg-surface" />
        <div className="h-28 rounded-2xl border border-border-subtle bg-surface" />
      </div>

      <div className="h-60 w-full rounded-2xl border border-border-subtle bg-surface" />
    </div>
  );
}
