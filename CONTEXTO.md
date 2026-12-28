# CONTEXTO.md — Trimu (SaaS Multi-Barbearia)

> Arquivo de referência do projeto **Trimu**. Leia este documento antes de propor arquitetura, banco de dados, telas ou código.

## 1. Visão do Projeto
Criar do zero o **Trimu**, um **SaaS multi-barbearia** (multi-tenant desde o dia 1), começando pela validação em **1 barbearia piloto real** com **4 barbeiros** (4 usuários/retornos imediatos).

**Decisão importante:** construir **100% limpo do zero**. Já existe um protótipo no Lovable criado por um terceiro com quem a operação não deseja seguir trabalhando — **não reutilizar nem copiar código ou telas desse protótipo**. Usar apenas o conhecimento real das dores da operação.

---

## 2. Cenário Atual da Barbearia Piloto
- **Equipe:** 4 barbeiros.
- **Ferramentas atuais:**
  - **Booksy** (~R$ 170/mês para 4 barbeiros): resolve bem a agenda, mas **não** fecha o financeiro/comissões do jeito necessário e **não** mostra perdas nem retorno/origem dos clientes.
  - **Planilha manual:** usada para fechar comissões (sujeita a erro e retrabalho).
  - **WhatsApp Business:** desconectado do resto (usado para atendimento e anúncios).

---

## 3. Dores Reais e Quantificadas (Pesquisa com a Operação)
1. **Conciliação manual semanal (1h15 a 1h30/semana):** cruzar o Booksy com o que foi realmente atendido e pago para fechar comissões.
2. **Desgaste e falta de registro de serviços extras:** barbeiros afirmam que fizeram serviço extra que não está no app; sem registro na hora, não há como confirmar nem negar. Há interrupções frequentes durante o fechamento.
3. **Diferenças na comissão e ponto cego de perdas:** já houve divergência entre o valor real da comissão e o app. Falta um painel que mostre **quanto dinheiro ficou na mesa** por:
   - cancelamentos,
   - faltas (*no-show*),
   - horários vazios.
4. **Retenção e origem dos clientes desconectadas:** hoje é manual cruzar conversas do WhatsApp com clientes marcados como `ADS` no Booksy (e alguém esquece de marcar). Falta saber rápido:
   - quem veio por **Instagram**, **Google**, **Ads**, **Cliente de porta** ou **Indicação**;
   - quantos clientes **não voltaram** (sumidos) e quantos **estão voltando** (recorrentes).
5. **Perda indireta de tempo estratégico:** tempo gasto no administrativo/financeiro deixa de ir para captação, campanhas e remarketing.

---

## 4. Objetivo do MVP v1 (Escopo Enxuto com Agenda Própria)
Tudo em **um único lugar** — eliminando o retrabalho de dois apps e garantindo captura automática de cancelamentos, faltas e horários vazios — com visual **moderno, bonito e profissional**:

1. **Agenda própria enxuta (web, mobile-first):**
   - Configuração de horário de funcionamento da barbearia, horários de cada barbeiro e duração/preço dos serviços.
   - **Link web público profissional** por barbearia (ex.: `app.com/barbearia-x`) para o cliente escolher barbeiro, serviço, dia e horário — e **cancelar** facilmente (com registro automático da perda e do motivo).
   - **Visão diária/semanal bonita e clara** para dono e barbeiros (horários ocupados, livres/vazios, concluídos, faltas e cancelamentos diferenciados por cor).
   - Permite também criar encaixes/horários manualmente (cliente de porta ou WhatsApp) com busca rápida de cliente.
2. **Fechamento rápido do atendimento (tela mobile do barbeiro):**
   - A partir do horário já agendado na lista do dia, 1–2 toques para **Concluir** (ou marcar **Faltou**).
   - Adicionar **serviço extra/produto na hora** (valor, descrição, horário — acaba com divergência na conciliação).
   - Registrar **forma de pagamento** e confirmar a **origem do cliente:** `Instagram`, `Google`, `Ads`, `Porta` ou `Indicação`.
3. **Perdas automáticas (sem depender de memória):**
   - **Cancelamentos** (pelo link público ou pelo barbeiro/dono), **faltas (no-show)** e **horários vazios** reais na grade do dia já entram automaticamente no cálculo de **quanto dinheiro ficou na mesa**.
4. **Fechamento automático de comissão:**
   - Cálculo automático semanal/por período por barbeiro e total da barbearia.
   - Reduzir o fechamento de 1h30/semana para poucos minutos.
5. **Painel "Segunda de Manhã":**
   - **Visão do dono/gestor:** faturamento, comissões prontas, perdas da semana (falta/cancelamento/horário vazio), clientes novos vs. recorrentes vs. sumidos, e faturamento por origem (`Insta / Google / Ads / Porta / Indicação`).
   - **Visão individual do barbeiro:** apenas a própria agenda, atendimentos, extras, comissão e desempenho (transparência sem expor dados dos outros).

*(Todas as decisões principais do MVP já foram fechadas — veja a seção 5 abaixo.)*

---

## 5. Decisões Fechadas (Alinhamento /grill-me)
1. **Agenda no MVP v1:** **Agenda própria enxuta (web)** — bonita, profissional e responsiva — substituindo o uso paralelo do Booksy para eliminar duplo lançamento e capturar cancelamentos, faltas e horários vazios automaticamente. *(Sem app nativo na App Store, pagamento online ou marketplace na Fase 1.)*
2. **Regras de comissão:** **Percentual fixo por barbeiro**, com opção de **% diferente para serviços extras/produtos** (configurável por barbeiro no painel do dono).
3. **Cadastro de clientes:** **Nome + telefone/WhatsApp** (com busca/autocomplete rápido para evitar duplicados). Permite medir automaticamente clientes novos, recorrentes e sumidos, além de guardar base para remarketing futuro.
4. **Login e perfis de acesso:** **E-mail e senha** (`dono` e `barbeiro`). Cada barbeiro entra no próprio celular e vê apenas sua agenda, atendimentos, extras e comissão; o dono vê tudo. *(O cliente final agenda pelo link público sem precisar criar conta/senha.)*
5. **Stack técnica:** **Next.js (App Router) + Tailwind CSS + Supabase** (PostgreSQL, Auth e RLS para isolamento multi-barbearia por `barbearia_id`) + deploy gratuito inicial na **Vercel**.

---

## 6. Hipóteses de Planos e Preços (A Validar)
- Referência atual paga pela barbearia: **~R$ 170/mês** no Booksy (4 barbeiros).
- Hipóteses levantadas pela parceira de negócio:
  - **R$ 79/mês** (plano de entrada)
  - **R$ 160/mês** (plano intermediário)
  - **R$ 347/mês** (plano com acompanhamento de equipe — *definir limites claros para não virar consultoria manual infinita*)

---

## 7. Estratégia de Validação e Papéis
- **Fase 1 (agora):** rodar na barbearia piloto (4 barbeiros) e validar toda segunda-feira.
- **Fase 2:** apresentar para 5–10 outras barbearias e fechar **3 a 5 pagantes no orgânico/indicação**.
- **Só depois da Fase 2:** investir em anúncios pagos e produção recorrente de conteúdo em redes sociais.
- **Divisão inicial prevista:**
  - **Produto / Validação / Comercial (parceira — Jessica):** testes com donos/barbeiros, levantamento de barbearias, captação digital, primeiro atendimento, envio de proposta e onboarding.
  - **Técnico / Produto / Construção:** arquitetura, desenvolvimento, banco de dados, automações, deploy e suporte técnico (erros/bugs). *Evitar assumir suporte operacional ilimitado sem documentação/FAQ.*

---

## 8. Diretrizes para o Agente (Antigravity)
- **Idioma:** sempre responder e criar interface em **Português do Brasil (PT-BR)**.
- **Arquitetura:** projetar como **SaaS multi-barbearia** desde a base (dados isolados por `barbearia_id` / tenant com Row Level Security no Supabase, papéis `dono` e `barbeiro`).
- **Design & UX:** interface **moderna, limpa, bonita e profissional**, **mobile-first** (tanto no link público de agendamento para clientes quanto na tela do barbeiro entre cortes).
- **Simplicidade e baixo custo inicial:** manter a stack definida acima (`Next.js + Tailwind + Supabase + Vercel`).
- **Processo obrigatório:**
  1. Como o `/grill-me` já foi concluído, **começar direto com `/plan`** para aprovar arquitetura, schema SQL do Supabase, telas e etapas curtas.
  2. Construir e testar **uma etapa por vez** localmente antes de avançar ou subir para produção.
- **O que NÃO fazer no MVP v1:**
  - Não construir app nativo (iOS/Android nas lojas), marketplace, pagamento antecipado online ou fila de espera complexa na Fase 1.
  - Não adicionar funcionalidades de redes sociais, CRM complexo ou integrações pesadas fora do escopo acima.
  - Não criar código ou telas baseadas no protótipo de terceiros do Lovable.
- **Modelos disponíveis neste plano:** `Gemini Helium` (principal) e `Gemini Hydrogen`. Use `Low`/`Medium` para planejamento/dúvidas, `High` para implementação diária e `Extra` para arquitetura complexa ou bugs difíceis.
