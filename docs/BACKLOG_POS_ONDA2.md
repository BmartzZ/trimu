# Backlog Pós-Onda 2 — Lembretes e Ideias Aprovadas

Este arquivo existe para garantir que **nada se perca** entre as ondas.

---

## Fotos dos trabalhos e avaliações com foto (PDF da Jessica — 29/12/2026)

- [x] **Etapa 1 (Implementada em `0024_galeria_etapa1.sql`):**
  - Faixa "Nossos trabalhos" (até 12 fotos) com carrossel suave no Passo 1 do link público.
  - Galeria de cada barbeiro (até 20 fotos) + 3 miniaturas paradas e modal com filtro e Antes/Depois no Passo 2.
  - Aprovação do dono para fotos de barbeiro, checkbox obrigatório LGPD (Trimu vs. Instagram/anúncio + declaração maior de idade), remoção de GPS/EXIF, foto opcional nos serviços e auditoria.
- [ ] **Etapa 2 (LEMBRETE — implementar junto com Avaliações / Parte 10):**
  - Pedido de avaliação pós-atendimento no WhatsApp.
  - Nota em estrelas + comentário + **nota média real ao lado de cada barbeiro no Passo 2** (substituindo o espaço reservado sem mostrar `0,0`).
  - Cliente pode anexar **até 3 fotos do resultado** com opção pública **desligada por padrão** e aprovação do dono antes de ir para a vitrine.
  - Retirada de autorização imediata pelo cliente (tira a foto na hora).
- [ ] **Etapa 3 (LEMBRETE — implementar após Etapa 2):**
  - Botão para transformar uma foto com `autorizacao_redes = true` em **arte pronta para o Instagram** (com logo e moldura da barbearia).

---

## Ideias boas anotadas do benchmarking (Navaly — 30/12/2026)

*(Avaliar prioridade com a Jessica depois do Prompt 11 / Onda 3)*

- [ ] **Toggle "Atende clientes do Clube" por barbeiro** (protege horário nobre de barbeiro sênior/disputado).
- [ ] **Plano Oculto (VIP)** fora da vitrine pública (atribuição manual pelo dono para sócios, parcerias ou preço antigo).
- [ ] **Confirmação de repasse de comissão em duas vias** (barbeiro clica "Confirmei que recebi" em `/app/comissoes`).
- [ ] **Gaveta Virtual** (rastrear dinheiro físico que ficou na mão do barbeiro antes de entregar no caixa).
- [ ] **Trimu Score (0–100)** no Painel (resumo visual da saúde da barbearia em 5–7 pilares).
- [ ] **Meta Pixel / GA4 / GTM** configurável no link público de agendamento com eventos de funil (`view_service`, `begin_booking`, `booking_complete`).
- [ ] **Visão Kanban ao vivo** (`Aguardando → Na Cadeira → Finalizado`) para barbearias maiores com recepção.
