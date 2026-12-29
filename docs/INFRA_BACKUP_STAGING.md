# Infraestrutura: Backup Automático e Ambiente de Staging (S1)

> Objetivo: proteger todos os cadastros, agendamentos e comandas contra perda de dados e nunca testar migrations direto na base de produção.

---

## 1. Backup Diário Automático — Opção Recomendada (Supabase Pro)

Quando a Trimu entrar em piloto oficial ou operação comercial:

1. No painel do **Supabase** (projeto de **produção**), abra **Settings → Billing** e ative o plano **Pro** (~US$ 25/mês).
2. Vá em **Database → Backups**:
   - **Daily Backups:** ficam ativados automaticamente (retenção padrão de 7 dias).
   - **Point-in-Time Recovery (PITR)** *(opcional, recomendado em escala)*: permite voltar o banco para qualquer segundo específico em caso de exclusão acidental.
3. Confirme se o último snapshot diário aparece com status verde (`Completed`).

---

## 2. Rotina Alternativa de Emergência (Plano Grátis) — GitHub Actions

Enquanto o projeto estiver no plano grátis (ou como cópia extra *off-site* mesmo no Pro), há um workflow pronto em [`.github/workflows/backup-db.yml`](../.github/workflows/backup-db.yml) que roda `pg_dump`, **criptografa com GPG** e salva o arquivo `.sql.gz.gpg` como *artifact* privado do GitHub (retenção de 30 dias).

### Como ativar (sem colocar nenhuma senha no código!)

1. No **Supabase → Settings → Database → Connection string**, copie a **Session pooler URI** (compatível com IPv4 do GitHub Actions).
2. No **GitHub → repositório `trimu` → Settings → Secrets and variables → Actions**, crie **2 secrets**:
   - `SUPABASE_DB_URL`: a connection string completa do passo 1.
   - `BACKUP_GPG_PASSPHRASE`: uma senha forte (20+ caracteres) guardada em um gerenciador de senhas (1Password / Bitwarden). **Sem essa senha, ninguém abre o backup — nem você!**
3. Em **Actions → Backup Diario do Banco (Template)**, clique em **Run workflow** para testar a primeira execução.
4. Para **descriptografar** um backup baixado na sua máquina:
   ```bash
   gpg --decrypt trimu-backup-YYYYMMDD-HHMM.sql.gz.gpg | gunzip > restore.sql
   ```

> **Atenção:** o workflow está seguro e **não executa nada com erro silencioso** se os secrets não estiverem configurados — basta cadastrá-los para começar a rodar diariamente às **03:00 BRT (06:00 UTC)**.

---

## 3. Ambiente de Staging Separado (Nunca Teste Migration em Produção!)

1. **Crie um 2º projeto no Supabase:**
   - Nome sugerido: `trimu-staging` (mesma região do projeto de produção).
   - Execute todas as migrations de `supabase/migrations/` em ordem numérica (`0001` até a mais recente) no SQL Editor desse projeto.
   - Popule apenas com **dados fictícios** (nunca copie nomes, telefones ou e-mails reais de clientes).
2. **Configure o Preview Environment na Vercel:**
   - Na Vercel → **Project `trimu` → Settings → Environment Variables**.
   - Para o ambiente **Preview** (branches e Pull Requests), configure:
     - `NEXT_PUBLIC_SUPABASE_URL` → URL do `trimu-staging`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` → Anon Key do `trimu-staging`
     - `SUPABASE_SERVICE_ROLE_KEY` → Service Role Key do `trimu-staging`
   - Mantenha **Production** apontando exclusivamente para o projeto real.
3. **Fluxo obrigatório para toda nova migration:**
   1. Desenvolver e testar localmente / branch de PR apontando para **`trimu-staging`**.
   2. Validar telas, RLS (`node scripts/test-rls-e-s9.mjs`) e build.
   3. Só depois aplicar a migration em **produção** (e sempre verificar se há backup recente antes!).

---

## 4. Checklist Periódico de Teste de Restauração (Mensal)

Backup não testado não é backup. Uma vez por mês (ou antes de grandes mudanças):

- [ ] Baixar o backup mais recente (ou criar projeto temporário / restaurar no `trimu-staging`).
- [ ] Restaurar o dump SQL em um banco **de teste** (nunca por cima de produção!).
- [ ] Executar a query de conferência e comparar com produção:
  ```sql
  select
    (select count(*) from public.barbearias) as barbearias,
    (select count(*) from public.clientes) as clientes,
    (select count(*) from public.agendamentos) as agendamentos,
    (select count(*) from public.fechamentos_comissao) as fechamentos_comissao,
    (select count(*) from public.audit_logs) as audit_logs;
  ```
- [ ] Confirmar que os números batem com o esperado e que não há erro de schema/RLS.
- [ ] Registrar data e responsável no histórico interno (ex.: issue ou documento de operações).
- [ ] Apagar o banco temporário de teste (ou manter apenas dados anonimizados no staging).
