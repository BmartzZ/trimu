# Segurança de Autenticação (S11) — Configuração no Supabase

O código do Trimu já exige **mínimo 8 caracteres** no cadastro de novas contas, criação/edição de barbeiros e troca de senha em `/app/conta`, além de disponibilizar **2FA (TOTP)** em `/app/conta` para usuários com papel **Dono**.

Para reforçar a mesma política diretamente no servidor do Supabase Auth:

1. Acesse o painel do projeto no **Supabase Dashboard** → **Authentication** → **Providers** → **Email** (ou **Sign In / Providers** → **Auth Settings**).
2. Configure **Minimum password length** para **`8`**.
3. (Recomendado em planos Pro+) Ative **Prevent use of leaked passwords** (integração HaveIBeenPwned).
4. Confirme que **MFA (TOTP)** está habilitado em **Authentication** → **Multi-Factor** (vem habilitado por padrão no Supabase).

## Variáveis opcionais de monitoramento e suporte (Vercel)

- `SENTRY_DSN` — (opcional) reservado para integração futura com Sentry SDK.
- `ERROR_WEBHOOK_URL` — (opcional) URL `https://` para receber alertas automáticos (Discord, Slack, Zapier, etc.) quando ocorrer erro em `system_errors`.
- `NEXT_PUBLIC_SUPORTE_WHATSAPP` — número do WhatsApp de suporte (ex.: `5516999999999`).
- `NEXT_PUBLIC_SUPORTE_EMAIL` — e-mail de suporte exibido no rodapé interno.
- `NEXT_PUBLIC_SUPORTE_HORARIO` — horário de atendimento (ex.: `Seg a Sex, das 09h às 18h`).
- `NEXT_PUBLIC_SUPORTE_PRAZO` — prazo de retorno (ex.: `Retorno em até 1 dia útil`).
