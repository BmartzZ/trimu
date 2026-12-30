import { z } from "zod";

export const SLUGS_RESERVADOS = new Set([
  "login",
  "cadastro",
  "app",
  "api",
  "admin",
  "agendar",
  "cancelar",
  "config",
  "painel",
  "agenda",
  "hoje",
  "comissoes",
  "clientes",
  "sobre",
  "termos",
  "privacidade",
  "marketing",
  "site",
  "public",
  "static",
  "assets",
]);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "O endereço deve ter pelo menos 3 caracteres.")
  .max(60, "O endereço deve ter no máximo 60 caracteres.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use apenas letras minúsculas, números e hífen (sem espaços ou acentos)."
  )
  .refine((val) => !SLUGS_RESERVADOS.has(val), {
    message: "Este endereço é reservado pelo sistema. Escolha outro.",
  });

export const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(6, "A senha deve ter pelo menos 6 caracteres."),
});

export const cadastroSchema = z.object({
  nomeDono: z.string().trim().min(2, "Informe seu nome completo."),
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(8, "A senha deve ter pelo menos 8 caracteres."),
  nomeBarbearia: z.string().trim().min(2, "Informe o nome da barbearia."),
  slug: slugSchema,
  telefoneWhatsapp: z.string().trim().optional().or(z.literal("")),
  compartilharFaturamento: z.boolean().optional().default(false),
});

export const barbeariaConfigSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome da barbearia."),
  slug: slugSchema,
  telefone_whatsapp: z.string().trim().nullable().optional(),
  endereco: z.string().trim().nullable().optional(),
  intervalo_grade_min: z.coerce
    .number()
    .refine((v) => [15, 20, 30, 45, 60].includes(v), "Escolha 15, 20, 30, 45 ou 60 minutos."),
  antecedencia_minima_min: z.coerce.number().int().min(0).max(1440),
  antecedencia_maxima_dias: z.coerce.number().int().min(1).max(180),
  dias_cliente_sumido: z.coerce.number().int().min(7).max(365),
  ciclo_pagamento: z.enum(["semanal", "mensal"]).optional(),
});

export const servicoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do item."),
  descricao: z.string().trim().max(300).nullable().optional(),
  tipo: z.enum(["servico", "produto", "bebida"]),
  duracao_min: z.coerce.number().int().min(0).max(480),
  preco_centavos: z.coerce.number().int().min(0, "O preço não pode ser negativo."),
  preco_custo: z.coerce.number().min(0, "O custo não pode ser negativo.").optional().default(0),
  comissao_valor_fixo: z.coerce.number().min(0, "A comissão fixa não pode ser negativa.").nullable().optional(),
  estoque_minimo: z.coerce.number().int().min(0).optional().default(0),
  controlar_estoque: z.boolean().optional().default(false),
  disponivel_online: z.boolean(),
  ativo: z.boolean().optional(),
}).superRefine((data, ctx) => {
  if (data.tipo === "servico" && data.duracao_min < 5) {
    ctx.addIssue({
      code: "custom",
      path: ["duracao_min"],
      message: "Serviços agendáveis devem durar pelo menos 5 minutos.",
    });
  }
});

const timeHHMM = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:MM.");

function validarPausa(
  ctx: z.RefinementCtx,
  label: string,
  inicioPath: string,
  inicio: string | null,
  fim: string | null,
  janelaInicio: string,
  janelaFim: string
) {
  if ((inicio && !fim) || (!inicio && fim)) {
    ctx.addIssue({
      code: "custom",
      path: [inicioPath],
      message: `Preencha início e fim de ${label}, ou remova a pausa.`,
    });
    return;
  }
  if (inicio && fim) {
    if (inicio >= fim) {
      ctx.addIssue({
        code: "custom",
        path: [inicioPath],
        message: `O fim de ${label} deve ser depois do início.`,
      });
      return;
    }
    if (inicio <= janelaInicio || fim >= janelaFim) {
      ctx.addIssue({
        code: "custom",
        path: [inicioPath],
        message: `O horário de ${label} precisa ficar dentro do expediente (${janelaInicio}–${janelaFim}).`,
      });
    }
  }
}

function validarSemSobreposicao(
  ctx: z.RefinementCtx,
  almocoInicio: string | null,
  almocoFim: string | null,
  jantaInicio: string | null,
  jantaFim: string | null
) {
  if (almocoInicio && almocoFim && jantaInicio && jantaFim) {
    const semConflito = jantaFim <= almocoInicio || jantaInicio >= almocoFim;
    if (!semConflito) {
      ctx.addIssue({
        code: "custom",
        path: ["janta_inicio"],
        message: "O horário de janta não pode se sobrepor ao horário de almoço.",
      });
    }
  }
}

export const horarioBarbeariaItemSchema = z
  .object({
    dia_semana: z.number().int().min(0).max(6),
    aberto: z.boolean(),
    hora_abertura: timeHHMM.nullable(),
    hora_fechamento: timeHHMM.nullable(),
    intervalo_inicio: timeHHMM.nullable(),
    intervalo_fim: timeHHMM.nullable(),
    janta_inicio: timeHHMM.nullable(),
    janta_fim: timeHHMM.nullable(),
  })
  .superRefine((d, ctx) => {
    if (!d.aberto) return;
    if (!d.hora_abertura || !d.hora_fechamento) {
      ctx.addIssue({
        code: "custom",
        path: ["hora_abertura"],
        message: "Informe abertura e fechamento.",
      });
      return;
    }
    if (d.hora_abertura >= d.hora_fechamento) {
      ctx.addIssue({
        code: "custom",
        path: ["hora_fechamento"],
        message: "Fechamento deve ser depois da abertura.",
      });
      return;
    }
    validarPausa(ctx, "almoço", "intervalo_inicio", d.intervalo_inicio, d.intervalo_fim, d.hora_abertura, d.hora_fechamento);
    validarPausa(ctx, "janta", "janta_inicio", d.janta_inicio, d.janta_fim, d.hora_abertura, d.hora_fechamento);
    validarSemSobreposicao(ctx, d.intervalo_inicio, d.intervalo_fim, d.janta_inicio, d.janta_fim);
  });

export const horarioBarbeiroItemSchema = z
  .object({
    dia_semana: z.number().int().min(0).max(6),
    trabalha: z.boolean(),
    hora_inicio: timeHHMM.nullable(),
    hora_fim: timeHHMM.nullable(),
    almoco_inicio: timeHHMM.nullable(),
    almoco_fim: timeHHMM.nullable(),
    janta_inicio: timeHHMM.nullable(),
    janta_fim: timeHHMM.nullable(),
  })
  .superRefine((d, ctx) => {
    if (!d.trabalha) return;
    if (!d.hora_inicio || !d.hora_fim) {
      ctx.addIssue({
        code: "custom",
        path: ["hora_inicio"],
        message: "Informe início e fim do expediente.",
      });
      return;
    }
    if (d.hora_inicio >= d.hora_fim) {
      ctx.addIssue({
        code: "custom",
        path: ["hora_fim"],
        message: "Saída deve ser depois da entrada.",
      });
      return;
    }
    validarPausa(ctx, "almoço", "almoco_inicio", d.almoco_inicio, d.almoco_fim, d.hora_inicio, d.hora_fim);
    validarPausa(ctx, "janta", "janta_inicio", d.janta_inicio, d.janta_fim, d.hora_inicio, d.hora_fim);
    validarSemSobreposicao(ctx, d.almoco_inicio, d.almoco_fim, d.janta_inicio, d.janta_fim);
  });

export const criarBarbeiroSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do barbeiro."),
  apelido: z.string().trim().max(40).optional().or(z.literal("")),
  telefone_whatsapp: z.string().trim().optional().or(z.literal("")),
  email: z.string().trim().email("Informe um e-mail válido para login."),
  password: z.string().min(8, "A senha inicial deve ter pelo menos 8 caracteres."),
  cor_agenda: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Cor inválida.")
    .default("#B45309"),
  comissao_servico_pct: z.coerce.number().min(0).max(100),
  comissao_extra_pct: z
    .union([z.literal(""), z.null(), z.coerce.number().min(0).max(100)])
    .transform((v) => (v === "" || v === undefined ? null : v)),
  minimo_garantido_ativo: z.boolean().optional().default(false),
  minimo_garantido_valor: z.coerce.number().min(0).optional().default(0),
  minimo_garantido_percentual: z
    .union([z.literal(""), z.null(), z.coerce.number().min(0).max(100)])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  aceita_agendamento_online: z.boolean().default(true),
});

export const atualizarBarbeiroSchema = z.object({
  id: z.string().uuid(),
  nome: z.string().trim().min(2, "Informe o nome do barbeiro."),
  apelido: z.string().trim().max(40).nullable().optional(),
  telefone_whatsapp: z.string().trim().nullable().optional(),
  cor_agenda: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  comissao_servico_pct: z.coerce.number().min(0).max(100),
  comissao_extra_pct: z
    .union([z.literal(""), z.null(), z.coerce.number().min(0).max(100)])
    .transform((v) => (v === "" || v === undefined ? null : v)),
  minimo_garantido_ativo: z.boolean().optional(),
  minimo_garantido_valor: z.coerce.number().min(0).optional(),
  minimo_garantido_percentual: z
    .union([z.literal(""), z.null(), z.coerce.number().min(0).max(100)])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  aceita_agendamento_online: z.boolean(),
  ativo: z.boolean(),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido.").optional(),
  nova_senha: z
    .string()
    .optional()
    .refine((v) => !v || v.length >= 8, "A nova senha deve ter pelo menos 8 caracteres."),
});
