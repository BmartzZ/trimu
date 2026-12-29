import assert from "node:assert/strict";
import {
  sanitizeErrorMessage,
  sanitizeErrorRoute,
  validateStrongPassword,
} from "../src/lib/security-helpers.ts";

// S8: Remoção de PII das mensagens de erro
const msg = sanitizeErrorMessage(
  "Falha ao notificar joao.silva@email.com no (11) 99999-8888   em timeout"
);
assert.equal(msg.includes("joao.silva@email.com"), false, "E-mail deve ser removido");
assert.equal(msg.includes("99999-8888"), false, "Telefone deve ser removido");
assert.equal(msg.includes("[email]"), true);
assert.equal(msg.includes("[telefone]"), true);

// S8: Remoção de tokens e query string das rotas
const route = sanitizeErrorRoute(
  "/barbearia-piloto/cancelar/abc123token?email=foo@bar.com"
);
assert.equal(route, "/barbearia-piloto/cancelar/[token]");

const routeUuid = sanitizeErrorRoute(
  "/api/agenda/agendamentos/12345678-1234-1234-1234-1234567890ab/concluir"
);
assert.equal(routeUuid, "/api/agenda/agendamentos/[id]/concluir");

// S11: Política de senha mínima 8+
assert.equal(validateStrongPassword("123456").ok, false);
assert.equal(validateStrongPassword("1234567").ok, false);
assert.equal(validateStrongPassword("12345678").ok, true);
assert.equal(validateStrongPassword("Trimu@2026").ok, true);

console.log("✅ Todos os testes do Prompt 10 (S8, S11) passaram!");
