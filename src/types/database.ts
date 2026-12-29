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

export type TipoServico = "servico" | "produto" | "bebida";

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
  | "vale_presente"
  | "outro";

export type FormaPagamentoComanda =
  | "pix"
  | "credito"
  | "debito"
  | "dinheiro"
  | "vale_presente"
  | "outro";

export interface PagamentoComanda {
  id: string;
  barbearia_id: string;
  comanda_id: string;
  forma: FormaPagamentoComanda;
  valor: number;
  created_at: string;
}

export type TipoMovimentacaoEstoque =
  | "entrada"
  | "venda"
  | "estorno"
  | "ajuste_contagem"
  | "reserva"
  | "liberacao_reserva";

export interface MovimentacaoEstoque {
  id: string;
  barbearia_id: string;
  item_id: string;
  comanda_id: string | null;
  tipo: TipoMovimentacaoEstoque;
  quantidade: number;
  estoque_antes: number;
  estoque_depois: number;
  observacao: string | null;
  usuario_id: string | null;
  created_at: string;
  item_nome?: string;
  item_tipo?: TipoServico;
  usuario_nome?: string;
}

export interface PlanoClube {
  id: string;
  barbearia_id: string;
  nome: string;
  descricao: string | null;
  valor_mensal: number;
  validade_dias: number;
  servicos_incluidos: string[];
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export type StatusAssinaturaClube = "ativa" | "vencida" | "renovada" | "cancelada";

export interface AssinaturaClube {
  id: string;
  barbearia_id: string;
  cliente_id: string;
  plano_id: string;
  data_pagamento: string;
  data_vencimento: string;
  barbeiro_vendedor_id: string | null;
  status: StatusAssinaturaClube;
  valor_pago: number;
  forma_pagamento: "pix" | "credito" | "debito" | "dinheiro" | "outro";
  comissao_total_centavos: number;
  comissao_pct_snapshot: number;
  divisao_por_visitas_snapshot: boolean;
  renovada_de_id: string | null;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FechamentoCaixa {
  id: string;
  barbearia_id: string;
  data: string;
  valores_esperados: Record<string, number>;
  valores_conferidos: Record<string, number>;
  diferenca_total: number;
  observacoes: string | null;
  conferido_por_perfil_id: string | null;
  conferido_em: string;
  updated_at: string;
}

export type CategoriaServicoPadrao =
  | "corte"
  | "barba"
  | "corte_barba"
  | "sobrancelha"
  | "acabamento"
  | "hidratacao"
  | "limpeza_pele"
  | "coloracao"
  | "pigmentacao"
  | "outro";

export type MotivoAjusteComanda =
  | "visita_clube"
  | "cliente_modelo"
  | "voucher_cortesia"
  | "vale_presente"
  | "fidelidade"
  | "desconto"
  | "outro";

export interface MetaMensal {
  id: string;
  barbearia_id: string;
  mes_ano: string;
  barbeiro_id: string | null;
  meta_servicos_centavos: number;
  meta_produtos_centavos: number;
  meta_produtos_qtd: number;
  meta_clubes_qtd: number;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  barbearia_id: string;
  usuario_id: string | null;
  usuario_nome_snapshot?: string | null;
  usuario_email_snapshot?: string | null;
  entidade: string;
  entidade_id: string | null;
  acao: string;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  motivo: string | null;
  created_at: string;
}

export interface ExcecaoCalendario {
  id: string;
  barbearia_id: string;
  data: string; // YYYY-MM-DD
  tipo: "fechado" | "aberto_especial";
  hora_inicio: string | null;
  hora_fim: string | null;
  motivo: string | null;
  created_at: string;
}

export interface ConfiguracoesBarbearia {
  barbearia_id: string;
  clube_ativo: boolean;
  minimo_garantido_ativo: boolean;
  estoque_ativo: boolean;
  fidelidade_ativa: boolean;
  avaliacoes_ativas: boolean;
  upsell_ativo: boolean;
  prazo_cancelamento_horas: number;
  limite_faltas_alerta: number;
  imposto_percentual: number;
  taxa_cartao_percentual: number;
  descontar_taxas_antes_comissao: boolean;
  pin_bloqueio_min?: number;
  minimo_garantido_base?: "so_servicos" | "servicos_produtos_clube";
  clube_divisao_por_visitas?: boolean;
  clube_dias_alerta_vencimento?: number;
  clube_comissao_pct_padrao?: number | null;
  compartilhar_faturamento: boolean;
  compartilhar_faturamento_updated_at: string | null;
  compartilhar_faturamento_updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Barbearia {
  id: string;
  nome: string;
  slug: string;
  telefone_whatsapp: string | null;
  endereco: string | null;
  logo_url: string | null;
  capa_url?: string | null;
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
  minimo_garantido_ativo?: boolean;
  minimo_garantido_valor?: number;
  minimo_garantido_percentual?: number | null;
  aceita_agendamento_online: boolean;
  ordem: number;
  ativo: boolean;
  data_entrada?: string | null;
  data_saida?: string | null;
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
  preco_custo?: number;
  comissao_valor_fixo?: number | null;
  estoque_atual?: number;
  estoque_minimo?: number;
  controlar_estoque?: boolean;
  tipo: TipoServico;
  categoria_padrao?: CategoriaServicoPadrao;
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
  telefone_normalizado: string | null;
  sem_contato?: boolean;
  ativo?: boolean;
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
  agendado_em?: string | null;
  faltou_em?: string | null;
  remarcado_em?: string | null;
  fechado_em?: string | null;
  reaberto_em?: string | null;
  valor_tabela?: number;
  desconto?: number;
  valor_pago?: number;
  gorjeta?: number;
  gorjeta_forma?: FormaPagamentoComanda | null;
  comissao_calculada?: number;
  comissao_ajustada?: number | null;
  motivo_ajuste?: MotivoAjusteComanda | null;
  obs_comanda?: string | null;
  importado_historico?: boolean;
  observacoes: string | null;
  cliente: {
    id: string;
    nome: string;
    telefone_whatsapp: string;
    sem_contato?: boolean;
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
  tipo_item?: TipoServico;
  quantidade?: number;
  preco_unitario_centavos?: number;
  preco_custo_centavos_snapshot?: number;
  valor_centavos: number;
  comissao_pct_snapshot: number;
  comissao_calculada_centavos?: number;
  comissao_centavos: number;
  comissao_override?: boolean;
  comissao_override_motivo?: string | null;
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
