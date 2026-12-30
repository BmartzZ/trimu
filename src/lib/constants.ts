import type {
  CategoriaCustoFixo,
  FormaPagamento,
  MotivoAjusteComanda,
  OrigemCliente,
  StatusAgendamento,
} from "@/types/database";

export const FORMAS_PAGAMENTO: { value: FormaPagamento; label: string }[] = [
  { value: "pix", label: "Pix" },
  { value: "cartao_credito", label: "Crédito" },
  { value: "cartao_debito", label: "Débito" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "vale_presente", label: "Vale-presente" },
  { value: "outro", label: "Outro" },
];

export function getPagamentoLabel(forma: FormaPagamento | null | undefined): string {
  if (!forma) return "—";
  return FORMAS_PAGAMENTO.find((f) => f.value === forma)?.label ?? forma;
}

export const EVENTO_LABELS: Record<string, string> = {
  criado: "Agendamento criado",
  concluido: "Atendimento concluído",
  falta: "Marcado como falta",
  cancelado: "Agendamento cancelado",
  extra_adicionado: "Extra / produto adicionado",
  extra_removido: "Extra / produto removido",
  editado: "Pagamento / origem ajustados",
  reaberto: "Atendimento reaberto",
  remarcado: "Horário remarcado",
  nota_atualizada: "Notas da comanda atualizadas",
};

export const MOTIVOS_AJUSTE_COMANDA: {
  value: MotivoAjusteComanda;
  label: string;
  hint: string;
}[] = [
  { value: "visita_clube", label: "Visita do Clube", hint: "Cliente assinante" },
  { value: "cliente_modelo", label: "Cliente modelo", hint: "Foto / treinamento" },
  { value: "voucher_cortesia", label: "Voucher de cortesia", hint: "Sem comissão" },
  { value: "vale_presente", label: "Vale-presente", hint: "Pago · gera comissão" },
  { value: "desconto", label: "Desconto", hint: "Comissão s/ valor pago" },
  { value: "outro", label: "Outro", hint: "Exige texto livre" },
];

export function getMotivoAjusteLabel(
  motivo: MotivoAjusteComanda | string | null | undefined
): string {
  if (!motivo) return "—";
  if (motivo === "fidelidade") return "Fidelidade";
  return MOTIVOS_AJUSTE_COMANDA.find((m) => m.value === motivo)?.label ?? motivo;
}

export const ORIGENS_CLIENTE: {
  value: OrigemCliente;
  label: string;
  short: string;
}[] = [
  { value: "instagram", label: "Instagram", short: "Insta" },
  { value: "google", label: "Google", short: "Google" },
  { value: "ads", label: "Anúncio (Ads)", short: "Ads" },
  { value: "porta", label: "Cliente de porta", short: "Porta" },
  { value: "indicacao", label: "Indicação", short: "Indicação" },
  { value: "nao_informada", label: "Não informada", short: "—" },
];

export const ORIGENS_SELECIONAVEIS = ORIGENS_CLIENTE.filter(
  (o) => o.value !== "nao_informada"
);

export function getOrigemLabel(origem: OrigemCliente): string {
  return ORIGENS_CLIENTE.find((o) => o.value === origem)?.label ?? "Não informada";
}

const ORIGEM_PARAM_ALIASES: Record<string, OrigemCliente> = {
  ads: "ads",
  anuncio: "ads",
  anuncios: "ads",
  meta: "ads",
  facebook: "ads",
  fb: "ads",
  tiktok: "ads",
  trafego: "ads",
  insta: "instagram",
  instagram: "instagram",
  ig: "instagram",
  google: "google",
  gmb: "google",
  maps: "google",
  indicacao: "indicacao",
  ind: "indicacao",
  ref: "indicacao",
  porta: "porta",
};

export function parseOrigemParam(
  raw: string | string[] | null | undefined
): OrigemCliente | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val) return null;
  const normalized = val
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return ORIGEM_PARAM_ALIASES[normalized] ?? null;
}

export const CANAIS_LINKS_RASTREIO: {
  param: string;
  label: string;
  ondeUsar: string;
  badgeClass: string;
}[] = [
  {
    param: "ads",
    label: "Anúncios (Ads)",
    ondeUsar: "Tráfego pago (Meta, Google Ads, TikTok)",
    badgeClass: "border-accent/45 bg-accent-soft text-accent-ink",
  },
  {
    param: "insta",
    label: "Instagram",
    ondeUsar: "Link da bio, Stories e Direct",
    badgeClass: "border-info-border bg-info-bg text-info-ink",
  },
  {
    param: "google",
    label: "Google",
    ondeUsar: "Google Meu Negócio e Maps",
    badgeClass: "border-success-border bg-success-bg text-success-ink",
  },
  {
    param: "indicacao",
    label: "Indicação",
    ondeUsar: "Para clientes mandarem aos amigos",
    badgeClass: "border-warning-border bg-warning-bg text-warning-ink",
  },
];

export function buildRemarketingMsg({
  clienteNome,
  nomeBarbearia,
  diasSemVoltar,
  bookingUrl,
}: {
  clienteNome: string;
  nomeBarbearia: string;
  diasSemVoltar?: number | null;
  bookingUrl?: string;
}): string {
  const primeiroNome = clienteNome.trim().split(" ")[0] || "amigo";
  const tempoTxt =
    diasSemVoltar && diasSemVoltar > 0
      ? `Faz ${diasSemVoltar} dias que você não passa`
      : "Faz um tempo que você não passa";
  const linkTxt = bookingUrl
    ? `\n\nReserve em 1 minuto aqui: ${bookingUrl}`
    : "";
  return `Olá ${primeiroNome}! ${tempoTxt} na ${nomeBarbearia}. Quer já deixar seu próximo horário garantido?${linkTxt}`;
}

export const CATEGORIAS_CUSTO_FIXO: {
  value: CategoriaCustoFixo;
  label: string;
}[] = [
  { value: "aluguel", label: "Aluguel / Condomínio" },
  { value: "contas", label: "Água / Energia" },
  { value: "internet_sistemas", label: "Internet / Sistemas" },
  { value: "produtos", label: "Produtos / Insumos" },
  { value: "marketing", label: "Marketing / Anúncios" },
  { value: "impostos_contabilidade", label: "Impostos / Contador" },
  { value: "limpeza", label: "Limpeza / Café / Água" },
  { value: "outros", label: "Outros" },
];

export const SUGESTOES_CUSTO_FIXO: {
  nome: string;
  categoria: CategoriaCustoFixo;
}[] = [
  { nome: "Aluguel da sala", categoria: "aluguel" },
  { nome: "Energia elétrica", categoria: "contas" },
  { nome: "Água", categoria: "contas" },
  { nome: "Internet / Wi-Fi", categoria: "internet_sistemas" },
  { nome: "Sistemas / Trimmu", categoria: "internet_sistemas" },
  { nome: "Produtos e descartáveis", categoria: "produtos" },
  { nome: "Anúncios / Tráfego pago", categoria: "marketing" },
  { nome: "Contador / MEI / DAS", categoria: "impostos_contabilidade" },
  { nome: "Café / água / limpeza", categoria: "limpeza" },
];

export function getCategoriaCustoLabel(categoria: CategoriaCustoFixo): string {
  return (
    CATEGORIAS_CUSTO_FIXO.find((c) => c.value === categoria)?.label ?? "Outros"
  );
}

/**
 * Calcula a fatia proporcional dos custos fixos mensais para qualquer período.
 * - Se o período for um mês calendário completo (dia 01 até o último dia), cobra 1x exato.
 * - Nos demais períodos (semana, 30 dias, personalizado), cobra (totalMensal * diasPeriodo) / 30.
 */
export function calcularCustosFixosPeriodo({
  totalMensalCentavos,
  inicio,
  fim,
  spanDays,
}: {
  totalMensalCentavos: number;
  inicio: string;
  fim: string;
  spanDays: number;
}): { centavos: number; mesCheio: boolean; fatorLabel: string } {
  if (totalMensalCentavos <= 0) {
    return { centavos: 0, mesCheio: false, fatorLabel: `${spanDays} dia(s)` };
  }

  const [y1, m1, d1] = inicio.split("-").map(Number);
  const [y2, m2, d2] = fim.split("-").map(Number);
  const isFullCalendarYear =
    y1 === y2 && m1 === 1 && d1 === 1 && m2 === 12 && d2 === 31;

  if (isFullCalendarYear) {
    return {
      centavos: totalMensalCentavos * 12,
      mesCheio: true,
      fatorLabel: "12 meses (ano completo)",
    };
  }

  const lastDayOfMonth = new Date(Date.UTC(y1, m1, 0)).getUTCDate();
  const isFullCalendarMonth =
    y1 === y2 && m1 === m2 && d1 === 1 && d2 === lastDayOfMonth;

  if (isFullCalendarMonth) {
    return {
      centavos: totalMensalCentavos,
      mesCheio: true,
      fatorLabel: "mês completo",
    };
  }

  const centavos = Math.round((totalMensalCentavos * spanDays) / 30);
  return {
    centavos,
    mesCheio: false,
    fatorLabel: spanDays === 1 ? "1 dia (÷30)" : `${spanDays} dias (proporcional)`,
  };
}

export const MOTIVOS_CANCELAMENTO = [
  "Imprevisto",
  "Conflito de horário",
  "Saúde",
  "Outro compromisso",
] as const;

export const STATUS_META: Record<
  StatusAgendamento,
  {
    label: string;
    cardClass: string;
    badgeClass: string;
    dotColor: string;
  }
> = {
  agendado: {
    label: "Agendado",
    cardClass:
      "border-info-border bg-info-bg text-info-ink border-l-[3px] border-l-info-ink/80",
    badgeClass: "bg-info-bg text-info-ink border border-info-border",
    dotColor: "bg-info-ink",
  },
  concluido: {
    label: "Concluído",
    cardClass:
      "border-success-border bg-success-bg text-success-ink border-l-[3px] border-l-success-ink/80",
    badgeClass: "bg-success-bg text-success-ink border border-success-border",
    dotColor: "bg-success-ink",
  },
  falta: {
    label: "Faltou",
    cardClass:
      "border-danger-border bg-danger-bg text-danger-ink border-l-[3px] border-l-danger-ink/80",
    badgeClass: "bg-danger-bg text-danger-ink border border-danger-border",
    dotColor: "bg-danger-ink",
  },
  cancelado: {
    label: "Cancelado",
    cardClass:
      "border-border-subtle bg-surface-muted/70 text-ink-muted border-l-[3px] border-l-danger-ink/50 opacity-75",
    badgeClass: "bg-surface-muted text-danger-ink border border-danger-border/60",
    dotColor: "bg-danger-ink/60",
  },
};
