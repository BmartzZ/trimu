# Guia de Deploy Gratuito — Trimu (GitHub + Vercel + Supabase)

Este guia coloca o **Trimu** no ar com **R$ 0 de custo**, gerando um link real (`https://seu-projeto.vercel.app`) para apresentar e testar direto no celular.

---

## 1. Migrations no Supabase (antes da apresentação)

No **SQL Editor** do seu projeto Supabase, confirme que as migrations em `supabase/migrations/` foram executadas na ordem:

1. `0001_schema_base.sql`
2. `0002_rls_e_funcoes.sql`
3. `0003_horarios_janta.sql`
4. `0004_agenda_e_publico.sql`
5. `0005_cliente_email.sql`
6. `0006_fechamento_perdas.sql`
7. `0007_logo_barbearia.sql`
8. `0008_fechamento_semanal.sql`
9. `0009_custos_fixos.sql` ← *ativa o cadastro de custos fixos e o Lucro líquido real.*
10. `0010_notificacoes_e_ciclo.sql` ← *ativa notificações (agendamentos, cancelamentos, lembrete de comissão) e ciclo semanal/mensal.*

> Para o **piloto/apresentação**, você pode reutilizar seu projeto Supabase Dev atual (já com os dados fictícios da `barbearia-piloto`). Quando for vender para barbearias reais, crie um projeto **Supabase Prod** separado rodando `0001`–`0009` **sem** rodar `seed:dev`.

---

## 2. Subir o código no GitHub

1. Crie um repositório **privado** em [github.com/new](https://github.com/new) com o nome `trimu` (deixe **sem** README, `.gitignore` ou licença).
2. Copie a URL HTTPS do repositório (ex.: `https://github.com/SEU-USUARIO/trimu.git`).
3. Envie o commit local para o GitHub:
   ```powershell
   git remote add origin https://github.com/SEU-USUARIO/trimu.git
   git push -u origin main
   ```

> Segurança: o arquivo `.env.local` está no `.gitignore` e **nunca** vai para o GitHub.

---

## 3. Publicar na Vercel (plano Hobby gratuito)

1. Acesse [vercel.com/new](https://vercel.com/new) e entre com sua conta do GitHub.
2. Importe o repositório privado **`trimu`**.
3. Em **Environment Variables**, cadastre as 4 variáveis (copiando os valores do seu `.env.local` local):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` → depois do primeiro deploy, preencha com a URL real gerada pela Vercel (ex.: `https://trimu.vercel.app`, **sem barra no final**) e faça **Redeploy**.
4. Clique em **Deploy**.

> `RESEND_API_KEY` e `EMAIL_FROM` são **opcionais** — enquanto não houver domínio próprio, o Trimu funciona perfeitamente sem eles e não promete envio de e-mail.

---

## 4. Liberar a URL no Supabase Auth (para "Esqueci minha senha")

No painel do Supabase → **Authentication → URL Configuration**:

- **Site URL:** `https://seu-projeto.vercel.app`
- **Redirect URLs:** adicione `https://seu-projeto.vercel.app/redefinir-senha` (e mantenha `http://127.0.0.1:3000/redefinir-senha` para testes locais).

---

## 5. Roteiro rápido (5 min) para apresentar para a Jessica

1. **Link público no celular dela:** mande `https://seu-projeto.vercel.app/barbearia-piloto?origem=ads` no WhatsApp (mostre o card de prévia bonito!) e peça para ela fazer um agendamento real em 20 segundos.
2. **Agenda & Encaixe:** abra `/app/agenda` (visão Dia / Semana / Calendário) e mostre o agendamento caindo na hora, com origem **Anúncio (Ads)** preenchida automaticamente.
3. **Fechamento no celular (`Hoje`):** conclua o atendimento, lance um **extra** (ex.: pomada ou barba), escolha **Pix** e mostre o selo de auditoria (quem lançou e quando).
4. **Comissões (`Comissões`):** mostre a **Conferência de caixa** (Pix / Crédito / Débito / Dinheiro), feche a semana, marque como **Paga** e baixe o **Excel estilizado**.
5. **Painel de Controle (`Painel`):** mostre o **Lucro líquido real** (com custos fixos), a visão **`Este ano`**, a lista de **Clientes sumidos** com botão **Resgatar** no WhatsApp e o **Dinheiro na mesa** separado como informativo.
