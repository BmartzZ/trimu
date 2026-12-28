export type PapelUsuario = "dono" | "barbeiro";

export type CicloPagamento = "semanal" | "mensal";

export type TipoNotificacao =
  | "novo_agendamento"
  | "cancelamento"
  | "lembrete_comissao";

export type AreaNotificacao = "agenda" | "comissoes";

export interface NotificacaoItem {
  id: string;
  barbearia_id: string;
  perfil_id: string;
  tipo: TipoNotificacao;
  area: AreaNotificacao;
  titulo: string;
  mensagem: string;
  href: string;
  agendamento_id: string | null;
  lida: boolean;
  lida_em: string | null;
  created_at: string;
}

export type CategoriaCustoFixo =
  | "aluguel"
  | "contas"
  | "internet_sistemas"
  | "produtos"
  | "marketing"
  | "impostos_contabilidade"
  | "limpeza"
  | "outros";

export interface CustoFixo {
  id: string;
  barbearia_id: string;
  nome: string;
  categoria: CategoriaCustoFixo;
  valor_mensal_centavos: number;
  ativo: boolean;
  observacao: string | null;
  created_at: string;
  updated_at: string;
}

export type TipoServico = "servico" | "extra_produto";

export type StatusAgendamento = "agendado" | "concluido" | "falta" | "cancelado";

export type OrigemCliente =
  | "instagram"
  | "google"
  | "ads"
  | "porta"
  | "indicacao"
  | "nao_informada";

export type FormaPagamento =
  | "pix"
  | "cartao_credito"
  | "cartao_debito"
  | "dinheiro"
  | "outro";

export interface Barbearia {
  id: string;
  nome: string;
  slug: string;
  telefone_whatsapp: string | null;
  endereco: string | null;
  logo_url: string | null;
  fuso_horario: string;
  intervalo_grade_min: number;
  antecedencia_minima_min: number;
  antecedencia_maxima_dias: number;
  dias_cliente_sumido: number;
  ciclo_pagamento?: CicloPagamento;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Perfil {
  id: string;
  barbearia_id: string;
  nome: string;
  email: string;
  papel: PapelUsuario;
  avatar_url?: string | null;
  telefone_whatsapp?: string | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Barbeiro {
  id: string;
  barbearia_id: string;
  perfil_id: string | null;
  nome: string;
  apelido: string | null;
  telefone_whatsapp: string | null;
  foto_url: string | null;
  cor_agenda: string;
  comissao_servico_pct: number;
  comissao_extra_pct: number | null;
  aceita_agendamento_online: boolean;
  ordem: number;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Servico {
  id: string;
  barbearia_id: string;
  nome: string;
  descricao: string | null;
  duracao_min: number;
  preco_centavos: number;
  tipo: TipoServico;
  disponivel_online: boolean;
  ordem: number;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface HorarioBarbearia {
  id: string;
  barbearia_id: string;
  dia_semana: number;
  aberto: boolean;
  hora_abertura: string | null;
  hora_fechamento: string | null;
  intervalo_inicio: string | null;
  intervalo_fim: string | null;
  janta_inicio: string | null;
  janta_fim: string | null;
}

export interface HorarioBarbeiro {
  id: string;
  barbearia_id: string;
  barbeiro_id: string;
  dia_semana: number;
  trabalha: boolean;
  hora_inicio: string | null;
  hora_fim: string | null;
  almoco_inicio: string | null;
  almoco_fim: string | null;
  janta_inicio: string | null;
  janta_fim: string | null;
}

export interface SessionContext {
  userId: string;
  email: string;
  perfil: Perfil;
  barbearia: Barbearia;
  barbeiro: Barbeiro | null;
}

export interface Cliente {
  id: string;
  barbearia_id: string;
  nome: string;
  telefone_whatsapp: string;
  telefone_normalizado: string;
  origem_inicial: OrigemCliente;
  observacoes: string | null;
}

export interface BloqueioAgenda {
  id: string;
  barbearia_id: string;
  barbeiro_id: string | null;
  inicio: string;
  fim: string;
  motivo: string;
  criado_por_perfil_id: string | null;
  created_at: string;
}

export interface AgendamentoItem {
  id: string;
  barbearia_id: string;
  barbeiro_id: string;
  cliente_id: string;
  servico_id: string | null;
  servico_nome_snapshot: string;
  preco_servico_centavos: number;
  duracao_min: number;
  inicio: string;
  fim: string;
  status: StatusAgendamento;
  canal_agendamento: "link_publico" | "manual_painel";
  origem_cliente: OrigemCliente;
  forma_pagamento: FormaPagamento | null;
  comissao_servico_pct_snapshot?: number | null;
  comissao_extra_pct_snapshot?: number | null;
  comissao_servico_centavos?: number;
  valor_extras_centavos: number;
  comissao_extras_centavos?: number;
  valor_total_centavos: number;
  comissao_total_centavos?: number;
  cancelado_por: "cliente" | "barbeiro" | "dono" | null;
  cancelado_em: string | null;
  motivo_cancelamento: string | null;
  concluido_em?: string | null;
  falta_marcada_em?: string | null;
  observacoes: string | null;
  cliente: {
    id: string;
    nome: string;
    telefone_whatsapp: string;
    origem_inicial?: OrigemCliente;
  } | null;
}

export interface AgendamentoExtra {
  id: string;
  barbearia_id: string;
  agendamento_id: string;
  barbeiro_id: string;
  servico_id: string | null;
  descricao: string;
  valor_centavos: number;
  comissao_pct_snapshot: number;
  comissao_centavos: number;
  registrado_por_perfil_id: string;
  registrado_em: string;
  registrado_por_nome?: string;
  registrado_por_papel?: PapelUsuario | null;
  lancado_depois?: boolean;
}

export interface AgendamentoEvento {
  id: string;
  barbearia_id: string;
  agendamento_id: string;
  tipo: string;
  ator_tipo: "cliente" | "barbeiro" | "dono" | "sistema";
  ator_perfil_id: string | null;
  detalhes: Record<string, unknown>;
  created_at: string;
}
