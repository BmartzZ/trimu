/**
 * S14: Canal de suporte configurável via variáveis públicas de ambiente.
 * Sem números/e-mails pessoais fixos no código — customize na Vercel quando quiser.
 */
export const SUPPORT_CONFIG = {
  whatsapp: process.env.NEXT_PUBLIC_SUPORTE_WHATSAPP || "",
  email: process.env.NEXT_PUBLIC_SUPORTE_EMAIL || "suporte@trimu.app",
  horario:
    process.env.NEXT_PUBLIC_SUPORTE_HORARIO || "Seg a Sex, das 09h às 18h",
  prazo:
    process.env.NEXT_PUBLIC_SUPORTE_PRAZO || "Retorno em até 1 dia útil",
};
