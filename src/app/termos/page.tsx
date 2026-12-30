import Link from "next/link";
import { ArrowLeft, FileText, AlertTriangle } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";

export const metadata = {
  title: "Termos de Uso",
  description: "Condições gerais de uso da plataforma Trimmu (rascunho para revisão jurídica).",
};

/*
 * AVISO INTERNO: Este documento é um rascunho estruturado criado na Fase 2 (Prompt 2).
 * DEVE passar por revisão jurídica formal (advogado) antes do lançamento comercial.
 */

export default function TermosPage() {
  return (
    <main className="min-h-dvh">
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />

      <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <TrimuLogo size={34} />
            <span className="text-lg font-bold tracking-tight text-ink">
              Trimmu<span className="text-accent">.</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-xl border border-border-subtle bg-input px-3 text-xs font-semibold text-ink transition hover:bg-surface-muted"
            >
              Entrar
            </Link>
          </div>
        </div>
      </header>

      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14 space-y-8">
        <div className="space-y-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao início
          </Link>
          <div className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-[11px] font-semibold text-ink-muted">
            <FileText className="h-3.5 w-3.5 text-accent" />
            Condições Gerais
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Termos de Uso
          </h1>
          <p className="text-sm text-ink-muted">
            Rascunho estruturado · sujeito a revisão jurídica antes da abertura comercial.
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-warning-border bg-warning-bg/80 p-4 text-xs leading-relaxed text-warning-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <strong>Aviso de versão preliminar:</strong> este texto serve como
            base estruturada para o período piloto e passará por validação jurídica
            completa antes do início das vendas em escala.
          </p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-xl font-bold text-ink">1. Objeto</h2>
          <p>
            O Trimmu é uma plataforma de gestão para barbearias que reúne agenda
            online, controle de atendimentos, fechamento de comissões, gestão de
            clientes e painel financeiro.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-xl font-bold text-ink">2. Propriedade dos dados</h2>
          <p>
            Os dados cadastrados pela barbearia — incluindo lista de clientes,
            agendamentos, serviços e informações financeiras — pertencem
            integralmente à barbearia. O encerramento do uso permite a exportação
            prévia dos registros em formato padrão.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-xl font-bold text-ink">3. Contas e responsabilidades</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>O administrador (dono) é responsável por manter suas credenciais seguras e gerenciar os acessos da sua equipe.</li>
            <li>O uso da plataforma deve respeitar a legislação aplicável, incluindo a LGPD no tratamento dos dados dos clientes finais.</li>
            <li>Não é permitido tentar acessar dados de outras barbearias ou comprometer a segurança e estabilidade do serviço.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-xl font-bold text-ink">4. Disponibilidade e suporte</h2>
          <p>
            Empregamos boas práticas de segurança, isolamento de dados e backups
            para manter o Trimmu disponível. Atualizações e manutenções programadas
            serão comunicadas previamente sempre que possível.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-xl font-bold text-ink">5. Privacidade e compartilhamento</h2>
          <p>
            O tratamento de dados pessoais e as regras de compartilhamento
            opcional de faturamento estão descritos de forma transparente na nossa{" "}
            <Link href="/privacidade" className="font-semibold text-accent-ink hover:underline">
              Política de Privacidade
            </Link>
            .
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-ink-muted">
          <h2 className="text-xl font-bold text-ink">6. Planos e cancelamento</h2>
          <p>
            Durante o período piloto não há cobrança automática. Quando os planos
            comerciais forem lançados, valores, prazos de teste e condições de
            cancelamento sem fidelidade serão apresentados claramente antes da
            contratação.
          </p>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-6 text-xs text-ink-muted">
          <span>Trimmu · Sua Barbearia. Seu Controle.</span>
          <Link href="/privacidade" className="font-medium text-accent-ink hover:underline">
            Política de Privacidade
          </Link>
        </footer>
      </article>
    </main>
  );
}
