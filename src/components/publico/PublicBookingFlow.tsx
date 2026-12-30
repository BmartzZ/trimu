"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Scissors,
  Sparkles,
  User,
  Wallet,
} from "lucide-react";
import { formatBRL } from "@/lib/money";
import { buildWhatsAppUrl, formatPhoneBR } from "@/lib/phone";
import { getInitials } from "@/lib/dates";
import { ORIGENS_SELECIONAVEIS } from "@/lib/constants";
import {
  barbeiroHabilitadoParaServicos,
  resolverDuracaoServicoBarbeiro,
  type VinculoBarbeiroServico,
} from "@/lib/scheduling-rules";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import {
  GaleriaCarrossel,
  type PublicGaleriaFoto,
} from "@/components/publico/GaleriaCarrossel";
import { GaleriaBarbeiroModal } from "@/components/publico/GaleriaBarbeiroModal";
import type { OrigemCliente } from "@/types/database";

const CATEGORIA_LABELS: Record<string, string> = {
  corte: "Cortes",
  barba: "Barba",
  corte_barba: "Combos (Corte + Barba)",
  sobrancelha: "Sobrancelha",
  acabamento: "Acabamento / Pezinho",
  hidratacao: "Tratamentos e Hidratação",
  limpeza_pele: "Limpeza de Pele",
  coloracao: "Coloração",
  pigmentacao: "Pigmentação",
  outro: "Outros serviços",
};

interface PublicBarbearia {
  id: string;
  nome: string;
  slug: string;
  logo_url: string | null;
  capa_url?: string | null;
  telefone_whatsapp: string | null;
  endereco: string | null;
  antecedencia_maxima_dias: number;
  fuso_horario: string;
}

interface PublicServico {
  id: string;
  nome: string;
  descricao: string | null;
  duracao_min: number;
  preco_centavos: number;
  categoria_padrao?: string | null;
  foto_url?: string | null;
}

interface PublicBarbeiro {
  id: string;
  nome: string;
  apelido: string | null;
  cor_agenda: string;
  foto_url?: string | null;
}

interface DateOption {
  value: string;
  weekday: string;
  dayNum: string;
  monthShort: string;
  isToday: boolean;
}

interface SlotItem {
  hora: string;
  inicioIso: string;
  fimIso: string;
  barbeiroIds: string[];
}

interface ConfirmationData {
  id: string;
  servico_nome: string;
  preco_servico_centavos: number;
  duracao_min: number;
  barbeiro_nome: string;
  cliente_email?: string | null;
  email_enviado?: boolean;
  data_local: string;
  hora_local: string;
  cancel_url: string;
  ics_url: string;
}

export function PublicBookingFlow({
  barbearia,
  servicos,
  barbeiros,
  barbeiroServicos = [],
  galeriaLoja = [],
  galeriaPorBarbeiro = {},
  dateOptions,
  origemInicial = null,
}: {
  barbearia: PublicBarbearia;
  servicos: PublicServico[];
  barbeiros: PublicBarbeiro[];
  barbeiroServicos?: VinculoBarbeiroServico[];
  galeriaLoja?: PublicGaleriaFoto[];
  galeriaPorBarbeiro?: Record<string, PublicGaleriaFoto[]>;
  dateOptions: DateOption[];
  origemInicial?: OrigemCliente | null;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [modalGaleriaBarb, setModalGaleriaBarb] = useState<PublicBarbeiro | null>(null);
  // C6: múltiplos serviços no mesmo horário
  const [selectedServicos, setSelectedServicos] = useState<PublicServico[]>([]);
  const [barbeiroId, setBarbeiroId] = useState<string>("qualquer");
  const [data, setData] = useState<string>(dateOptions[0]?.value ?? "");
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [closedDates, setClosedDates] = useState<string[]>([]);
  const [nextAvailableDate, setNextAvailableDate] = useState<string | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);
  const [autoFoundOnce, setAutoFoundOnce] = useState(false);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [origem, setOrigem] = useState<OrigemCliente>(
    origemInicial ?? "nao_informada"
  );
  const [observacoes, setObservacoes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationData | null>(null);
  const dateStripRef = useRef<HTMLDivElement | null>(null);

  const selectedServicoIds = useMemo(
    () => selectedServicos.map((s) => s.id),
    [selectedServicos]
  );

  const resumoServicos = useMemo(() => {
    const preco = selectedServicos.reduce((sum, s) => sum + s.preco_centavos, 0);
    const duracao = selectedServicos.reduce((sum, s) => {
      if (barbeiroId !== "qualquer") {
        return (
          sum +
          resolverDuracaoServicoBarbeiro(
            s.duracao_min,
            barbeiroId,
            s.id,
            barbeiroServicos
          )
        );
      }
      return sum + s.duracao_min;
    }, 0);
    const nomeCombinado = selectedServicos.map((s) => s.nome).join(" + ");
    return { preco, duracao, nomeCombinado };
  }, [selectedServicos, barbeiroId, barbeiroServicos]);

  // C12: Agrupa serviços por categoria_padrao
  const servicosAgrupados = useMemo(() => {
    const map = new Map<string, PublicServico[]>();
    for (const s of servicos) {
      const cat = s.categoria_padrao || "outro";
      const list = map.get(cat) ?? [];
      list.push(s);
      map.set(cat, list);
    }
    const order = Object.keys(CATEGORIA_LABELS);
    return Array.from(map.entries()).sort(
      (a, b) =>
        (order.indexOf(a[0]) === -1 ? 99 : order.indexOf(a[0])) -
        (order.indexOf(b[0]) === -1 ? 99 : order.indexOf(b[0]))
    );
  }, [servicos]);

  // C2: Barbeiros habilitados para TODOS os serviços selecionados
  const barbeirosDisponiveis = useMemo(() => {
    if (selectedServicoIds.length === 0) return barbeiros;
    return barbeiros.filter((b) =>
      barbeiroHabilitadoParaServicos(b.id, selectedServicoIds, barbeiroServicos)
    );
  }, [barbeiros, selectedServicoIds, barbeiroServicos]);

  useEffect(() => {
    if (step === 5) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [step]);

  function scrollDateStrip(dir: -1 | 1) {
    dateStripRef.current?.scrollBy({ left: dir * 240, behavior: "smooth" });
  }

  function toggleServico(s: PublicServico) {
    setSelectedServicos((prev) =>
      prev.some((x) => x.id === s.id)
        ? prev.filter((x) => x.id !== s.id)
        : [...prev, s]
    );
  }

  // C7: Ao entrar no passo 3 pela primeira vez, busca automaticamente o 1º dia livre
  useEffect(() => {
    if (step !== 3 || selectedServicoIds.length === 0) return;
    const controller = new AbortController();

    const useFindFirst = !autoFoundOnce;
    const qs = new URLSearchParams({
      servicoIds: selectedServicoIds.join(","),
      barbeiroId,
      ...(useFindFirst ? { findFirst: "1" } : { data }),
    });

    fetch(
      `/api/public/${encodeURIComponent(barbearia.slug)}/disponibilidade?${qs.toString()}`,
      { signal: controller.signal }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar horários.");
        return json;
      })
      .then((json) => {
        setClosedDates((json.closedDates ?? []) as string[]);
        if (useFindFirst) {
          setAutoFoundOnce(true);
          if (json.firstAvailableDate) {
            setData(String(json.firstAvailableDate));
          }
          setSlots((json.slots ?? []) as SlotItem[]);
          setNextAvailableDate(null);
        } else {
          setSlots((json.slots ?? []) as SlotItem[]);
          setNextAvailableDate((json.nextAvailableDate as string | null) ?? null);
        }
        setSlotError(null);
        setLoadingSlots(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSlots([]);
        setSlotError(err instanceof Error ? err.message : "Erro ao buscar horários.");
        setLoadingSlots(false);
      });

    return () => {
      controller.abort();
    };
  }, [step, selectedServicoIds, barbeiroId, data, barbearia.slug, autoFoundOnce]);

  const groupedSlots = useMemo(() => {
    const manha: SlotItem[] = [];
    const tarde: SlotItem[] = [];
    const noite: SlotItem[] = [];
    for (const s of slots) {
      const hour = Number(s.hora.slice(0, 2));
      if (hour < 12) manha.push(s);
      else if (hour < 18) tarde.push(s);
      else noite.push(s);
    }
    return { manha, tarde, noite };
  }, [slots]);

  const barbeiroSelecionadoNome =
    barbeiroId === "qualquer"
      ? "Qualquer disponível"
      : (barbeiros.find((b) => b.id === barbeiroId)?.apelido ||
          barbeiros.find((b) => b.id === barbeiroId)?.nome ||
          "Barbeiro");

  const dataSelecionadaLabel = useMemo(() => {
    const opt = dateOptions.find((d) => d.value === data);
    if (!opt) return data;
    return opt.isToday
      ? `Hoje, ${opt.dayNum} ${opt.monthShort}`
      : `${opt.weekday}, ${opt.dayNum} ${opt.monthShort}`;
  }, [dateOptions, data]);

  const nextDateLabel = useMemo(() => {
    if (!nextAvailableDate) return null;
    const opt = dateOptions.find((d) => d.value === nextAvailableDate);
    if (!opt) return nextAvailableDate;
    return opt.isToday
      ? `Hoje, ${opt.dayNum} ${opt.monthShort}`
      : `${opt.weekday}, ${opt.dayNum} ${opt.monthShort}`;
  }, [dateOptions, nextAvailableDate]);

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (selectedServicoIds.length === 0 || !selectedSlot) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch(
        `/api/public/${encodeURIComponent(barbearia.slug)}/agendar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            servicoIds: selectedServicoIds,
            barbeiroId,
            data,
            inicioIso: selectedSlot.inicioIso,
            nome,
            email: email.trim() || undefined,
            telefone,
            origem,
            observacoes: observacoes || undefined,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json.error ?? "Não foi possível confirmar.");
        if (res.status === 409) {
          setStep(3);
        }
        return;
      }

      setConfirmation(json.agendamento as ConfirmationData);
      setStep(5);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Erro ao confirmar.");
    } finally {
      setSubmitting(false);
    }
  }

  function resetBooking() {
    setConfirmation(null);
    setSelectedSlot(null);
    setSubmitError(null);
    setAutoFoundOnce(false);
    setSelectedServicos([]);
    setStep(1);
  }

  return (
    <div className="min-h-dvh">
      <div className="gold-hairline fixed inset-x-0 top-0 z-40 h-[1.5px] pointer-events-none" />
      {barbearia.capa_url && (
        <div className="relative aspect-[4/1] w-full max-h-[480px] overflow-hidden bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={barbearia.capa_url}
            alt={`Capa da ${barbearia.nome}`}
            className="h-full w-full object-cover object-center"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-canvas/75 via-canvas/10 to-transparent" />
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-border-subtle/80 bg-surface md:bg-surface/85 md:backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <TrimuLogo size={40} logoUrl={barbearia.logo_url} />
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-ink sm:text-lg">
                {barbearia.nome}
              </h1>
              {barbearia.endereco && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(barbearia.endereco)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir endereço no mapa"
                  className="mt-0.5 flex items-start gap-1 text-xs leading-snug text-ink-muted hover:text-accent-ink hover:underline"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="break-words">{barbearia.endereco}</span>
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {barbearia.telefone_whatsapp && (
              <a
                href={buildWhatsAppUrl(
                  barbearia.telefone_whatsapp,
                  `Olá! Vi o link de agendamento da ${barbearia.nome}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp da barbearia"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border-subtle bg-surface text-success-ink transition hover:bg-success-bg"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
            )}
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6 sm:py-8 pb-28">
        {step < 5 && (
          <div className="mb-6">
            <div className="flex items-center gap-2">
              {([
                [1, "Serviço"],
                [2, "Barbeiro"],
                [3, "Horário"],
                [4, "Dados"],
              ] as const).map(([n, label]) => {
                const done = step > n;
                const active = step === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={n > step}
                    onClick={() => n < step && setStep(n)}
                    className={`flex flex-1 flex-col items-center gap-1.5 disabled:cursor-default ${
                      n < step ? "cursor-pointer" : ""
                    }`}
                  >
                    <span
                      className={`h-1.5 w-full rounded-full transition ${
                        done || active ? "bg-accent" : "bg-surface-muted"
                      }`}
                    />
                    <span
                      className={`text-[11px] font-medium ${
                        active
                          ? "text-accent-ink"
                          : done
                            ? "text-ink"
                            : "text-ink-muted"
                      }`}
                    >
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 1 && (servicos.length === 0 || barbeiros.length === 0) && (
          <div className="rounded-2xl border border-dashed border-border-subtle bg-surface p-8 text-center">
            <Scissors className="mx-auto h-8 w-8 text-accent" />
            <h2 className="mt-3 text-lg font-bold text-ink">
              Agenda em preparação
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Esta barbearia ainda está configurando os serviços ou profissionais para agendamento online.
            </p>
          </div>
        )}

        {/* PASSO 1: SERVIÇOS (C6 multi-seleção + C12 agrupados por categoria + Carrossel Nossos trabalhos) */}
        {step === 1 && servicos.length > 0 && barbeiros.length > 0 && (
          <section className="animate-trimu-fade space-y-5">
            {galeriaLoja.length > 0 && <GaleriaCarrossel fotos={galeriaLoja} />}

            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">
                Escolha o serviço
              </h2>
              <p className="text-sm text-ink-muted">
                Você pode selecionar 1 ou mais serviços para o mesmo horário.
              </p>
            </div>

            <div className="space-y-5">
              {servicosAgrupados.map(([categoria, lista]) => (
                <div key={categoria} className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                    {CATEGORIA_LABELS[categoria] ?? categoria}
                  </p>
                  <div className="space-y-2">
                    {lista.map((s) => {
                      const selected = selectedServicos.some((x) => x.id === s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleServico(s)}
                          className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left shadow-calm transition cursor-pointer ${
                            selected
                              ? "border-accent bg-accent-soft/60"
                              : "border-border-subtle bg-surface hover:border-accent/60"
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                                selected
                                  ? "border-accent bg-accent text-on-accent"
                                  : "border-border-strong bg-input"
                              }`}
                            >
                              {selected && <Check className="h-3.5 w-3.5" />}
                            </span>
                            {s.foto_url && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={s.foto_url}
                                alt={s.nome}
                                loading="lazy"
                                className="h-12 w-12 shrink-0 rounded-xl border border-border-subtle object-cover"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-ink">{s.nome}</p>
                              {s.descricao && (
                                <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                                  {s.descricao}
                                </p>
                              )}
                              <p className="mt-1 inline-flex items-center gap-1 text-xs text-ink-muted">
                                <Clock className="h-3.5 w-3.5" />
                                {s.duracao_min} min
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-xl bg-surface-muted px-3 py-1.5 text-sm font-bold tabular-nums text-ink">
                            {formatBRL(s.preco_centavos)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {barbearia.telefone_whatsapp && (
              <p className="rounded-2xl border border-border-subtle bg-surface/80 px-4 py-3 text-center text-xs text-ink-muted">
                Já tem horário e perdeu o link para cancelar?{" "}
                <a
                  href={buildWhatsAppUrl(
                    barbearia.telefone_whatsapp,
                    `Olá! Já tenho um horário na ${barbearia.nome}, mas perdi meu link para cancelar.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-success-ink hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Fale com a barbearia no WhatsApp
                </a>
              </p>
            )}
          </section>
        )}

        {/* PASSO 2: BARBEIRO (C2 somente habilitados) */}
        {step === 2 && (
          <section className="animate-trimu-fade space-y-4">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Trocar serviço ({resumoServicos.nomeCombinado})
            </button>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">
                Escolha o profissional
              </h2>
              <p className="text-sm text-ink-muted">
                Selecione quem prefere ou deixe livre para ver mais horários.
              </p>
            </div>

            {barbeirosDisponiveis.length === 0 ? (
              <div className="rounded-2xl border border-warning-border bg-warning-bg/70 p-5 text-center text-sm text-warning-ink">
                Nenhum profissional realiza todos os serviços escolhidos juntos. Volte e ajuste a seleção.
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setBarbeiroId("qualquer");
                    setSelectedSlot(null);
                    setSlotError(null);
                    setAutoFoundOnce(false);
                    setLoadingSlots(true);
                    setStep(3);
                  }}
                  className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left shadow-calm transition cursor-pointer ${
                    barbeiroId === "qualquer"
                      ? "border-accent bg-accent-soft/60"
                      : "border-border-subtle bg-surface hover:border-accent/60"
                  }`}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-semibold text-ink">Qualquer disponível</p>
                    <p className="text-xs text-ink-muted">
                      Mais opções de horário no dia
                    </p>
                  </div>
                </button>

                {barbeirosDisponiveis.map((b) => {
                  const selected = barbeiroId === b.id;
                  const fotosBarb = galeriaPorBarbeiro[b.id] ?? [];
                  return (
                    <div
                      key={b.id}
                      className={`flex flex-col gap-3 rounded-2xl border p-4 shadow-calm transition ${
                        selected
                          ? "border-accent bg-accent-soft/60"
                          : "border-border-subtle bg-surface hover:border-accent/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setBarbeiroId(b.id);
                          setSelectedSlot(null);
                          setSlotError(null);
                          setAutoFoundOnce(false);
                          setLoadingSlots(true);
                          setStep(3);
                        }}
                        className="flex w-full items-center gap-3.5 text-left cursor-pointer"
                      >
                        {b.foto_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={b.foto_url}
                            alt={b.apelido || b.nome}
                            className="h-11 w-11 shrink-0 rounded-xl border border-border-subtle object-cover"
                          />
                        ) : (
                          <span
                            className="barber-avatar flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                            style={{ backgroundColor: b.cor_agenda }}
                          >
                            {getInitials(b.nome)}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-ink">
                            {b.apelido || b.nome}
                          </p>
                          {b.apelido && (
                            <p className="truncate text-xs text-ink-muted">{b.nome}</p>
                          )}
                        </div>
                      </button>

                      {/* Até 3 miniaturas paradas dos trabalhos do barbeiro (toque abre galeria) */}
                      {fotosBarb.length > 0 && (
                        <div className="space-y-1.5 border-t border-border-subtle/70 pt-2.5">
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                            {fotosBarb.slice(0, 3).map((foto) => (
                              <button
                                key={foto.id}
                                type="button"
                                onClick={() => setModalGaleriaBarb(b)}
                                className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-canvas cursor-pointer hover:border-accent"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={foto.thumb_url || foto.url}
                                  alt={foto.legenda || b.apelido || b.nome}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setModalGaleriaBarb(b)}
                              className="ml-auto shrink-0 rounded-lg border border-border-subtle bg-input px-2.5 py-1.5 text-[11px] font-semibold text-accent-ink hover:border-accent cursor-pointer"
                            >
                              Ver trabalhos ({fotosBarb.length})
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* PASSO 3: DIA E HORÁRIO (C7 + C10) */}
        {step === 3 && (
          <section className="animate-trimu-fade space-y-5">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {resumoServicos.nomeCombinado} · {barbeiroSelecionadoNome}
            </button>

            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">
                Escolha o dia e horário
              </h2>
              <p className="text-xs text-ink-muted">
                Duração total estimada: {resumoServicos.duracao} min · {formatBRL(resumoServicos.preco)}
              </p>
            </div>

            <div className="relative flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollDateStrip(-1)}
                aria-label="Dias anteriores"
                className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink-muted transition hover:border-border-strong hover:text-ink sm:flex cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div
                ref={dateStripRef}
                className="no-scrollbar flex flex-1 gap-2 overflow-x-auto pb-1 scroll-smooth"
              >
                {dateOptions.map((opt) => {
                  const active = data === opt.value;
                  const closed = closedDates.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setData(opt.value);
                        setSelectedSlot(null);
                        setSlotError(null);
                        setLoadingSlots(true);
                      }}
                      className={`flex min-w-16 shrink-0 flex-col items-center rounded-2xl border px-3 py-2.5 transition outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 cursor-pointer ${
                        active
                          ? "border-accent bg-accent text-on-accent shadow-calm"
                          : closed
                            ? "border-border-subtle bg-surface-muted/40 text-ink-muted opacity-70"
                            : "border-border-subtle bg-surface text-ink sm:hover:border-accent/60"
                      }`}
                    >
                      <span
                        className={`text-[10px] font-semibold uppercase ${
                          active ? "text-on-accent/80" : "text-ink-muted"
                        }`}
                      >
                        {opt.isToday ? "Hoje" : opt.weekday}
                      </span>
                      <span className="mt-0.5 text-lg font-bold tabular-nums leading-none">
                        {opt.dayNum}
                      </span>
                      <span
                        className={`mt-1 text-[10px] lowercase ${
                          active
                            ? "text-on-accent/80"
                            : closed
                              ? "font-semibold text-danger-ink/80"
                              : "text-ink-muted"
                        }`}
                      >
                        {closed ? "Fechado" : opt.monthShort}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => scrollDateStrip(1)}
                aria-label="Próximos dias"
                className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink-muted transition hover:border-border-strong hover:text-ink sm:flex cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm">
              {loadingSlots ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                  Buscando horários livres...
                </div>
              ) : slotError ? (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-3 text-sm text-danger-ink">
                  {slotError}
                </div>
              ) : slots.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <div>
                    <p className="font-semibold text-ink">
                      {closedDates.includes(data)
                        ? "Barbearia fechada neste dia"
                        : "Sem horários livres neste dia"}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {barbeiroId === "qualquer"
                        ? "Não há vagas com nenhum profissional nesta data."
                        : "Tente escolher outro dia ou \"Qualquer disponível\"."}
                    </p>
                  </div>
                  {nextAvailableDate && nextDateLabel && (
                    <button
                      type="button"
                      onClick={() => {
                        setData(nextAvailableDate);
                        setSelectedSlot(null);
                        setSlotError(null);
                        setLoadingSlots(true);
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent transition hover:bg-accent-hover cursor-pointer"
                    >
                      Ir para {nextDateLabel}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  {([
                    ["Manhã", groupedSlots.manha],
                    ["Tarde", groupedSlots.tarde],
                    ["Noite", groupedSlots.noite],
                  ] as const)
                    .filter(([, list]) => list.length > 0)
                    .map(([titulo, list]) => (
                      <div key={titulo} className="space-y-2.5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                          {titulo}
                        </p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {list.map((slot) => (
                            <button
                              key={slot.inicioIso}
                              type="button"
                              onClick={() => {
                                setSelectedSlot(slot);
                                setStep(4);
                              }}
                              className="h-11 rounded-xl border border-border-subtle bg-input text-sm font-semibold tabular-nums text-ink transition hover:border-accent hover:bg-accent-soft hover:text-accent-ink cursor-pointer"
                            >
                              {slot.hora}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* PASSO 4: DADOS DO CLIENTE */}
        {step === 4 && selectedServicos.length > 0 && selectedSlot && (
          <section className="animate-trimu-fade space-y-5">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Trocar horário
            </button>

            <div className="rounded-2xl border border-accent/35 bg-accent-soft p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-ink">{resumoServicos.nomeCombinado}</p>
                  <p className="mt-0.5 text-xs text-accent-ink">
                    {dataSelecionadaLabel} às <strong>{selectedSlot.hora}</strong> ·{" "}
                    {barbeiroSelecionadoNome} · {resumoServicos.duracao} min
                  </p>
                </div>
                <span className="text-sm font-bold tabular-nums text-ink">
                  {formatBRL(resumoServicos.preco)}
                </span>
              </div>
            </div>

            <form
              onSubmit={handleConfirm}
              className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6"
            >
              <div>
                <h2 className="text-lg font-bold text-ink">Seus dados</h2>
                <p className="text-xs text-ink-muted">
                  Informe nome e WhatsApp — rápido e sem cadastro. E-mail é opcional.
                </p>
              </div>

              {submitError && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
                  {submitError}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="cliNome" className="block text-sm font-medium text-ink">
                  Seu nome
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    id="cliNome"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Como prefere ser chamado?"
                    className="h-12 w-full rounded-xl border border-border-subtle bg-input pl-10 pr-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cliEmail" className="block text-sm font-medium text-ink">
                  E-mail <span className="font-normal text-ink-muted">(opcional)</span>
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    id="cliEmail"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@email.com (opcional)"
                    className="h-12 w-full rounded-xl border border-border-subtle bg-input pl-10 pr-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cliTel" className="block text-sm font-medium text-ink">
                  WhatsApp
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    id="cliTel"
                    type="tel"
                    required
                    value={telefone}
                    onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                    placeholder="(11) 99999-9999"
                    className="h-12 w-full rounded-xl border border-border-subtle bg-input pl-10 pr-3.5 text-sm tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </div>
              </div>

              {!origemInicial && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-ink">
                    Como conheceu a barbearia?{" "}
                    <span className="font-normal text-ink-muted">(opcional)</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ORIGENS_SELECIONAVEIS.map((o) => {
                      const active = origem === o.value;
                      return (
                        <button
                          key={o.value}
                          type="button"
                          onClick={() =>
                            setOrigem(active ? "nao_informada" : o.value)
                          }
                          className={`h-9 rounded-lg border px-3 text-xs font-medium transition cursor-pointer ${
                            active
                              ? "border-accent bg-accent-soft text-accent-ink"
                              : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                          }`}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="cliObs" className="block text-sm font-medium text-ink">
                  Observação <span className="font-normal text-ink-muted">(opcional)</span>
                </label>
                <input
                  id="cliObs"
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex.: degradê baixo na zero"
                  className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-ink">Forma de pagamento</p>
                <div className="flex items-start justify-between gap-3 rounded-xl border border-accent/60 bg-accent-soft/60 p-3.5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent-ink">
                      <Wallet className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        Pagamento no local
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        Pague direto na barbearia após o atendimento (Pix, cartão ou dinheiro).
                      </p>
                    </div>
                  </div>
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
                    <Check className="h-3 w-3" />
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-bold text-on-accent shadow-calm transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirmar agendamento
              </button>

              <p className="text-center text-[11px] leading-relaxed text-ink-muted">
                Seus dados são usados apenas para este agendamento e comunicações do horário. Consulte nossa{" "}
                <a
                  href="/privacidade"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-accent-ink underline hover:opacity-80"
                >
                  Política de Privacidade
                </a>
                .
              </p>
            </form>
          </section>
        )}

        {/* PASSO 5: CONFIRMAÇÃO */}
        {step === 5 && confirmation && (
          <section className="animate-trimu-fade space-y-5">
            <div className="rounded-2xl border border-success-border bg-surface p-6 text-center shadow-calm sm:p-8">
              <span className="animate-trimu-check mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-success-bg text-success-ink">
                <Check className="h-7 w-7" />
              </span>
              <h2 className="mt-4 text-2xl font-bold tracking-tight text-ink">
                Horário confirmado!
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Te esperamos na <strong>{barbearia.nome}</strong>.
              </p>

              {confirmation.email_enviado ? (
                <div className="mx-auto mt-4 flex max-w-md items-start gap-2.5 rounded-xl border border-info-border bg-info-bg px-3.5 py-2.5 text-left text-xs text-info-ink">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Enviamos um e-mail para{" "}
                    <strong className="font-semibold">
                      {confirmation.cliente_email || email}
                    </strong>{" "}
                    com todas as informações do seu agendamento.
                  </p>
                </div>
              ) : (
                <div className="mx-auto mt-4 flex max-w-md items-start gap-2.5 rounded-xl border border-accent/35 bg-accent-soft/60 px-3.5 py-2.5 text-left text-xs text-accent-ink">
                  <CalendarPlus className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Seu horário está reservado! Salve no calendário abaixo ou
                    guarde o link privado para cancelar ou remarcar quando precisar.
                  </p>
                </div>
              )}

              <div className="mt-6 space-y-2 rounded-xl border border-border-subtle bg-canvas p-4 text-left text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted">Serviço</span>
                  <span className="text-right font-semibold text-ink">
                    {confirmation.servico_nome}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted">Profissional</span>
                  <span className="font-semibold text-ink">
                    {confirmation.barbeiro_nome}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted">Quando</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {dataSelecionadaLabel} às {confirmation.hora_local}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted">Pagamento</span>
                  <span className="font-medium text-ink">No local</span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-2">
                  <span className="text-ink-muted">Valor</span>
                  <span className="font-bold tabular-nums text-accent-ink">
                    {formatBRL(confirmation.preco_servico_centavos)}
                  </span>
                </div>
              </div>

              <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                <a
                  href={confirmation.ics_url}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent transition hover:bg-accent-hover"
                >
                  <CalendarPlus className="h-4 w-4" />
                  Salvar no calendário
                </a>
                {barbearia.telefone_whatsapp && (
                  <a
                    href={buildWhatsAppUrl(
                      barbearia.telefone_whatsapp,
                      `Olá! Acabei de agendar ${confirmation.servico_nome} com ${confirmation.barbeiro_nome} em ${dataSelecionadaLabel} às ${confirmation.hora_local}.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface-elevated px-4 text-sm font-medium text-ink transition hover:bg-surface-muted"
                  >
                    <MessageCircle className="h-4 w-4 text-success-ink" />
                    Abrir WhatsApp
                  </a>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Precisou cancelar ou remarcar?
              </p>
              <p className="text-xs text-ink-muted">
                Salve este link privado. Por ele você cancela ou remarca sem precisar criar conta.
              </p>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <p className="flex-1 truncate rounded-xl bg-canvas px-3 py-2.5 font-mono text-xs text-ink">
                  {confirmation.cancel_url}
                </p>
                <CopyLinkButton value={confirmation.cancel_url} label="Copiar link" />
              </div>
              {barbearia.telefone_whatsapp && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle/70 pt-3 text-xs text-ink-muted">
                  <span>Perdeu o link?</span>
                  <a
                    href={buildWhatsAppUrl(
                      barbearia.telefone_whatsapp,
                      `Olá! Preciso de ajuda com meu agendamento de ${confirmation.servico_nome} (${dataSelecionadaLabel} às ${confirmation.hora_local}).`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-success-ink hover:underline"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Fale com a barbearia
                  </a>
                </div>
              )}
            </div>

            <div className="text-center">
              <button
                type="button"
                onClick={resetBooking}
                className="text-sm font-medium text-accent-ink hover:underline cursor-pointer"
              >
                Fazer outro agendamento
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Barra fixa inferior no passo 1 para confirmar múltiplos serviços (C6) */}
      {step === 1 && selectedServicos.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface/95 px-4 py-3 shadow-pop backdrop-blur-md">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-ink-muted">
                {selectedServicos.length}{" "}
                {selectedServicos.length === 1 ? "serviço" : "serviços"} ·{" "}
                {resumoServicos.duracao} min
              </p>
              <p className="text-base font-bold tabular-nums text-accent-ink">
                {formatBRL(resumoServicos.preco)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="h-11 shrink-0 rounded-xl bg-accent px-6 text-sm font-bold text-on-accent transition hover:bg-accent-hover cursor-pointer"
            >
              Continuar
            </button>
          </div>
        </div>
      )}

      <footer className="py-8 text-center text-xs text-ink-muted">
        Agendamento por <strong className="text-ink">Trimmu<span className="text-accent">.</span></strong> · Sua Barbearia. Seu Controle.
      </footer>

      {modalGaleriaBarb && (
        <GaleriaBarbeiroModal
          open={Boolean(modalGaleriaBarb)}
          barbeiroNome={modalGaleriaBarb.apelido || modalGaleriaBarb.nome}
          fotos={galeriaPorBarbeiro[modalGaleriaBarb.id] ?? []}
          onClose={() => setModalGaleriaBarb(null)}
          onAgendar={() => {
            setBarbeiroId(modalGaleriaBarb.id);
            setSelectedSlot(null);
            setSlotError(null);
            setAutoFoundOnce(false);
            setLoadingSlots(true);
            setStep(3);
          }}
        />
      )}
    </div>
  );
}
