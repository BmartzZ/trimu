import { AlertTriangle } from "lucide-react";

export function SetupBanner() {
  return (
    <div className="rounded-xl border border-warning-border bg-warning-bg p-4 text-sm text-warning-ink">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-ink" />
        <div className="space-y-1">
          <p className="font-semibold">Supabase ainda não conectado</p>
          <p className="text-warning-ink/90">
            Copie <code className="rounded bg-surface/80 px-1.5 py-0.5 font-mono text-xs">.env.example</code> para{" "}
            <code className="rounded bg-surface/80 px-1.5 py-0.5 font-mono text-xs">.env.local</code>,
            preencha as chaves do seu projeto Supabase Dev e reinicie o servidor para ativar login e cadastros.
          </p>
        </div>
      </div>
    </div>
  );
}
