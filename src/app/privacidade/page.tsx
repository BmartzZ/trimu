import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";

export const metadata = {
  title: "Política de Privacidade",
  description:
    "Como o Trimmu coleta, protege e utiliza dados conforme a LGPD e como garantimos que os dados pertencem à barbearia.",
};

// NOTA: Substitua o e-mail de contato abaixo pelo endereço oficial antes do lançamento comercial.
const CONTATO_PRIVACIDADE = "privacidade@trimu.com.br";

export default function PrivacidadePage() {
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
          <div className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent-soft px-3 py-1 text-[11px] font-semibold text-accent-ink">
            <ShieldCheck className="h-3.5 w-3.5" />
            LGPD · Transparência e Controle
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Política de Privacidade
          </h1>
          <p className="text-sm text-ink-muted">
            Explicamos em português simples quais dados tratamos, para que servem
            e como você tem controle total sobre eles. Última atualização: dezembro de 2026.
          </p>
        </div>

        <section className="rounded-2xl border border-accent/35 bg-accent-soft/45 p-5 space-y-2">
          <h2 className="text-base font-bold text-ink">
            Os dados da barbearia pertencem à barbearia
          </h2>
          <p className="text-sm leading-relaxed text-ink">
            Todos os cadastros de clientes, históricos de atendimentos, agenda,
            serviços e registros financeiros lançados na conta pertencem
            exclusivamente à barbearia contratante. O Trimmu atua apenas como
            operador tecnológico para armazenar, proteger e exibir essas
            informações com segurança. Você pode solicitar ou exportar seus dados
            a qualquer momento.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-ink">1. Quais dados coletamos</h2>
          <div className="space-y-3 text-sm leading-relaxed text-ink-muted">
            <p>
              <strong className="text-ink">Para donos e barbeiros (conta de gestão):</strong>{" "}
              nome, e-mail de login, senha protegida por criptografia, telefone/WhatsApp
              opcional, foto de perfil opcional e informações operacionais da barbearia
              (nome, endereço, horários, serviços e regras de comissão).
            </p>
            <p>
              <strong className="text-ink">Para clientes finais (agendamento):</strong>{" "}
              nome, WhatsApp, e-mail (quando informado), serviço escolhido,
              horário, observações opcionais e canal de origem (ex.: Instagram,
              Google ou indicação). Não exigimos criação de conta ou senha para
              agendar.
            </p>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-ink">2. Para que usamos esses dados</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
            <li>Agendar horários, evitar conflitos na agenda e permitir cancelamento por link privado.</li>
            <li>Calcular comissões, extras, fechamento de caixa e indicadores do painel da própria barbearia.</li>
            <li>Enviar confirmações e comunicações diretamente ligadas ao atendimento solicitado.</li>
            <li>Manter a segurança da conta, registros de auditoria e estabilidade técnica do sistema.</li>
          </ul>
          <p className="text-sm leading-relaxed text-ink-muted">
            Não vendemos, alugamos nem repassamos listas de clientes para terceiros.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-ink">
            3. Totais operacionais e faturamento (plataforma Trimmu)
          </h2>
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3 text-sm">
            <div className="space-y-1">
              <p className="font-semibold text-ink">Métricas de uso e operação (sempre)</p>
              <p className="text-ink-muted leading-relaxed">
                Para manter a estabilidade, evoluir o produto e oferecer suporte
                proativo, a plataforma acompanha apenas volumes agregados e sem
                identificação de clientes: quantidade de agendamentos, faltas,
                cancelamentos, categorias de serviços mais vendidas e recursos
                utilizados.
              </p>
            </div>
            <div className="border-t border-border-subtle pt-3 space-y-1">
              <p className="font-semibold text-ink">
                Comparativos de mercado e acompanhamento (opcional)
              </p>
              <p className="text-ink-muted leading-relaxed">
                Vem <strong>desligado por padrão</strong>. Ao ativar em{" "}
                <strong className="text-ink">Configurações → Privacidade</strong>,
                o dono autoriza de forma confidencial o uso dos{" "}
                <strong className="text-ink">totais de faturamento em reais (R$)</strong>{" "}
                para receber comparativos do setor, alertas de desempenho e
                recomendações de crescimento. Ao desligar, os valores deixam de
                ficar visíveis imediatamente para a equipe Trimmu — inclusive os
                antigos.
              </p>
            </div>
            <div className="border-t border-border-subtle pt-3 space-y-1">
              <p className="font-semibold text-ink">Dados pessoais dos clientes (nunca)</p>
              <p className="text-ink-muted leading-relaxed">
                Nome, WhatsApp, e-mail e histórico individual ficam estritamente
                isolados na conta da barbearia e{" "}
                <strong className="text-ink">nunca</strong> são compartilhados
                com a Trimmu ou terceiros.
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-ink">
            4. Seus direitos conforme a LGPD
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            Nos termos da Lei Geral de Proteção de Dados (Lei nº 13.709/2018),
            você pode solicitar a qualquer momento:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-muted">
            <li>Confirmação e acesso aos seus dados cadastrados.</li>
            <li>Correção de informações incompletas, inexatas ou desatualizadas.</li>
            <li>Exportação / portabilidade dos dados em formato estruturado.</li>
            <li>
              Exclusão ou anonimização de dados pessoais, ressalvados registros
              que precisem ser mantidos por obrigação legal.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-ink">5. Segurança e armazenamento</h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            Os dados trafegam por conexão criptografada (HTTPS) e são isolados
            por barbearia no banco de dados (Row Level Security), impedindo que
            uma barbearia acesse informações de outra. Cada link de cancelamento
            usa um código aleatório e único.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-ink">6. Canal de contato</h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            Para dúvidas sobre privacidade, solicitações de exportação ou pedidos
            de exclusão de dados, entre em contato pelo e-mail{" "}
            <a
              href={`mailto:${CONTATO_PRIVACIDADE}`}
              className="font-semibold text-accent-ink hover:underline"
            >
              {CONTATO_PRIVACIDADE}
            </a>
            . Se você é cliente final, pode também acionar diretamente a
            barbearia onde realizou seu agendamento.
          </p>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-6 text-xs text-ink-muted">
          <span>Trimmu · Sua Barbearia. Seu Controle.</span>
          <Link href="/termos" className="font-medium text-accent-ink hover:underline">
            Ver Termos de Uso
          </Link>
        </footer>
      </article>
    </main>
  );
}
