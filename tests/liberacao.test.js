// Liberação automática no Access + e-mail "seu acesso está liberado".
// As APIs da Cloudflare e do Resend são trocadas por um fetch falso.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tratar } from "../workers/hubla/aviso.js";
import { liberar, remover, normalizar } from "../workers/hubla/access.js";
import { montarBoasVindas, primeiroNome } from "../workers/hubla/boasvindas.js";

const ENV = {
  HUBLA_TOKEN: "segredo",
  AVISO_PARA: "tiago@exemplo.com",
  AVISO_DE: "contato@efetiveconcursos.com.br",
  CF_API_TOKEN: "cf-token",
  CF_ACCOUNT_ID: "conta",
  ACCESS_GROUP_ID: "grupo",
  RESEND_API_KEY: "re-chave",
  CURSO_URL: "https://curso.efetiveconcursos.com.br",
};

const venda = {
  type: "invoice.payment_succeeded",
  event: {
    product: { name: "Preparatório Professor Louveira-SP 2027" },
    invoice: { amount: { totalCents: 9700 } },
    user: { firstName: "MARIA", lastName: "SOUZA", email: "Maria@Exemplo.com " },
  },
};
const reembolso = { ...venda, type: "invoice.refunded" };

function pedido(corpo, entrega = "entrega-1") {
  return new Request("https://efetive-hubla.exemplo.workers.dev/", {
    method: "POST",
    headers: { "x-hubla-token": "segredo", "x-hubla-idempotency": entrega },
    body: JSON.stringify(corpo),
  });
}

/** Simula o grupo do Access e o Resend. `falhar`: "access" | "resend". */
function apis({ emails = ["tiago@exemplo.com"], falhar = null } = {}) {
  const estado = { include: emails.map((email) => ({ email: { email } })), puts: 0, resend: [] };
  const json = (status, dados) => new Response(JSON.stringify(dados), { status, headers: { "content-type": "application/json" } });
  const fetchFn = async (url, opcoes = {}) => {
    if (url.startsWith("https://api.cloudflare.com/")) {
      assert.equal(url, "https://api.cloudflare.com/client/v4/accounts/conta/access/groups/grupo");
      assert.equal(opcoes.headers.authorization, "Bearer cf-token");
      if (falhar === "access") return json(403, { success: false, errors: [{ message: "sem permissão" }] });
      if (opcoes.method === "GET") return json(200, { success: true, result: { name: "alunos-louveira-2027", include: estado.include } });
      if (opcoes.method === "PUT") {
        const corpo = JSON.parse(opcoes.body);
        assert.equal(corpo.name, "alunos-louveira-2027");
        estado.include = corpo.include;
        estado.puts++;
        return json(200, { success: true, result: corpo });
      }
    }
    if (url === "https://api.resend.com/emails") {
      if (falhar === "resend") return json(422, { message: "domínio não verificado" });
      estado.resend.push({ headers: opcoes.headers, corpo: JSON.parse(opcoes.body) });
      return json(200, { id: "re_1" });
    }
    throw new Error("URL inesperada: " + url);
  };
  return { estado, fetchFn, emails: () => estado.include.map((r) => r.email.email) };
}

function capturar() {
  const enviados = [];
  return { enviados, enviar: async (de, para, bruto) => enviados.push({ de, para, bruto }) };
}
const lerAssunto = (bruto) => Buffer.from(bruto.match(/^Subject: =\?UTF-8\?B\?(.+)\?=$/m)[1], "base64").toString("utf8");
const lerCorpo = (bruto) => Buffer.from(bruto.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8");

test("venda: libera no Access, manda o e-mail ao aluno e avisa o Tiago", async () => {
  const api = apis();
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido(venda), ENV, enviar, api.fetchFn);
  assert.equal(r.status, 200);
  assert.deepEqual(api.emails(), ["tiago@exemplo.com", "maria@exemplo.com"]);

  assert.equal(api.estado.resend.length, 1);
  const { headers, corpo } = api.estado.resend[0];
  assert.equal(headers["idempotency-key"], "boasvindas-entrega-1");
  assert.deepEqual(corpo.to, ["maria@exemplo.com"]);
  assert.equal(corpo.subject, "Seu acesso ao Preparatório Professor Louveira-SP 2027 está liberado");
  assert.equal(corpo.headers["Content-Language"], "pt-BR");
  assert.match(corpo.text, /^Oi, Maria!/);

  assert.equal(lerAssunto(enviados[0].bruto), "Nova venda: maria@exemplo.com liberado no Access");
  const aviso = lerCorpo(enviados[0].bruto);
  assert.match(aviso, /Liberado automaticamente/);
  assert.match(aviso, /enviado ao aluno/);
});

test("reenvio da Hubla não duplica o e-mail no grupo", async () => {
  const api = apis({ emails: ["tiago@exemplo.com", "maria@exemplo.com"] });
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido(venda), ENV, enviar, api.fetchFn);
  assert.equal(r.status, 200);
  assert.equal(api.estado.puts, 0);
  assert.match(lerCorpo(enviados[0].bruto), /já estava no grupo/);
});

test("falha no Access: aviso de FALHOU, sem e-mail ao aluno, e 500 para a Hubla repetir", async () => {
  const api = apis({ falhar: "access" });
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido(venda), ENV, enviar, api.fetchFn);
  assert.equal(r.status, 500);
  assert.equal(api.estado.resend.length, 0);
  assert.match(lerAssunto(enviados[0].bruto), /^FALHOU: liberar /);
});

test("falha no Resend: acesso liberado, aviso conta a falha e responde 200", async () => {
  const api = apis({ falhar: "resend" });
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido(venda), ENV, enviar, api.fetchFn);
  assert.equal(r.status, 200);
  assert.ok(api.emails().includes("maria@exemplo.com"));
  assert.match(lerCorpo(enviados[0].bruto), /FALHOU: avisar o aluno à mão/);
});

test("sem RESEND_API_KEY: libera e não tenta mandar e-mail ao aluno", async () => {
  const api = apis();
  const { enviados, enviar } = capturar();
  await tratar(pedido(venda), { ...ENV, RESEND_API_KEY: undefined }, enviar, api.fetchFn);
  assert.equal(api.estado.resend.length, 0);
  assert.doesNotMatch(lerCorpo(enviados[0].bruto), /seu acesso está liberado/);
});

test("reembolso: tira do grupo, sem e-mail ao aluno, e lembra de liberar a licença", async () => {
  const api = apis({ emails: ["tiago@exemplo.com", "maria@exemplo.com"] });
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido(reembolso), ENV, enviar, api.fetchFn);
  assert.equal(r.status, 200);
  assert.deepEqual(api.emails(), ["tiago@exemplo.com"]);
  assert.equal(api.estado.resend.length, 0);
  assert.equal(lerAssunto(enviados[0].bruto), "Reembolso: maria@exemplo.com removido do Access");
  assert.match(lerCorpo(enviados[0].bruto), /Remover usuário/);
});

test("remover não deixa o grupo vazio", async () => {
  const api = apis({ emails: ["maria@exemplo.com"] });
  await assert.rejects(remover("maria@exemplo.com", ENV, api.fetchFn), /ficaria vazio/);
});

test("liberar e remover comparam e-mail sem espaço e sem maiúscula", async () => {
  const api = apis({ emails: ["Tiago@Exemplo.com"] });
  assert.equal(await liberar(" TIAGO@exemplo.com", ENV, api.fetchFn), "já estava");
  assert.equal(normalizar("  A@B.com "), "a@b.com");
});

test("e-mail de boas-vindas: nome bonito, passos e HTML escapado", () => {
  assert.equal(primeiroNome("FERNANDO BARNABE"), "Fernando");
  assert.equal(primeiroNome(""), "");
  const m = montarBoasVindas({ nome: "", email: "a<b>@exemplo.com", produto: "Curso X" });
  assert.match(m.texto, /^Oi!/);
  assert.match(m.texto, /código de 6 números/);
  assert.match(m.html, /a&lt;b&gt;@exemplo\.com/);
  assert.doesNotMatch(m.html, /a<b>@/);
});
