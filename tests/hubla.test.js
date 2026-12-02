import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { interpretar, tratar, montarEmail } from "../workers/hubla/aviso.js";

const ENV = { HUBLA_TOKEN: "segredo", AVISO_PARA: "tiago@exemplo.com", AVISO_DE: "contato@efetiveconcursos.com.br" };

// Formato do exemplo da documentação da Hubla (webhooks/eventos), reduzido.
const venda = {
  type: "invoice.payment_succeeded",
  version: "2.0.0",
  event: {
    product: { id: "p1", name: "Preparatório Professor Louveira-SP 2027" },
    invoice: { id: "i1", amount: { totalCents: 9700 }, payer: { email: "pagadora@exemplo.com" } },
    user: { firstName: "Maria", lastName: "Souza", email: "maria@exemplo.com" },
  },
};

function pedido(corpo, { token = "segredo", metodo = "POST" } = {}) {
  return new Request("https://efetive-hubla.exemplo.workers.dev/", {
    method: metodo,
    headers: { "x-hubla-token": token, "x-hubla-idempotency": "entrega-1" },
    body: metodo === "POST" ? JSON.stringify(corpo) : undefined,
  });
}

function capturar() {
  const enviados = [];
  return { enviados, enviar: async (de, para, bruto) => enviados.push({ de, para, bruto }) };
}

const lerAssunto = (bruto) => {
  const b64 = bruto.match(/^Subject: =\?UTF-8\?B\?(.+)\?=$/m)[1];
  return Buffer.from(b64, "base64").toString("utf8");
};
const lerCorpo = (bruto) => Buffer.from(bruto.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8");

test("venda paga pede para liberar o e-mail do aluno", async () => {
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido(venda), ENV, enviar);
  assert.equal(r.status, 200);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].para, "tiago@exemplo.com");
  assert.equal(lerAssunto(enviados[0].bruto), "Nova venda: liberar maria@exemplo.com no Access");
  const corpo = lerCorpo(enviados[0].bruto);
  assert.match(corpo, /Aluno: Maria Souza/);
  assert.match(corpo, /Valor: R\$ 97,00/);
  assert.match(corpo, /entrega entrega-1/);
});

test("reembolso pede para remover", async () => {
  const { enviados, enviar } = capturar();
  await tratar(pedido({ ...venda, type: "invoice.refunded" }), ENV, enviar);
  assert.equal(lerAssunto(enviados[0].bruto), "Reembolso: remover maria@exemplo.com do Access");
  assert.match(lerCorpo(enviados[0].bruto), /Remover usuário/);
});

test("chargeback, com nome ainda não documentado, também pede para remover", () => {
  assert.equal(interpretar({ ...venda, type: "invoice.chargeback_created" }).acao, "remover");
});

test("sem e-mail do usuário, usa o do pagador", () => {
  const semUser = { ...venda, event: { ...venda.event, user: undefined } };
  assert.equal(interpretar(semUser).email, "pagadora@exemplo.com");
});

test("evento que não pede ação é ignorado sem mandar e-mail", async () => {
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido({ ...venda, type: "invoice.created" }), ENV, enviar);
  assert.equal(r.status, 200);
  assert.equal(enviados.length, 0);
});

test("token errado dá 401 e não manda nada", async () => {
  const { enviados, enviar } = capturar();
  const r = await tratar(pedido(venda, { token: "outro" }), ENV, enviar);
  assert.equal(r.status, 401);
  assert.equal(enviados.length, 0);
});

test("GET dá 405", async () => {
  const r = await tratar(pedido(null, { metodo: "GET" }), ENV, capturar().enviar);
  assert.equal(r.status, 405);
});

test("falha no envio devolve 500, para a Hubla tentar de novo", async () => {
  const r = await tratar(pedido(venda), ENV, async () => { throw new Error("sem rede"); });
  assert.equal(r.status, 500);
});

test("vários destinos recebem o aviso", async () => {
  const { enviados, enviar } = capturar();
  await tratar(pedido(venda), { ...ENV, AVISO_PARA: "a@exemplo.com, b@exemplo.com" }, enviar);
  assert.deepEqual(enviados.map((e) => e.para), ["a@exemplo.com", "b@exemplo.com"]);
});

test("a mensagem tem os cabeçalhos que o Email Routing exige", () => {
  const bruto = montarEmail({
    de: ENV.AVISO_DE, para: "t@exemplo.com", info: interpretar(venda), corpoBruto: "{}",
    accessUrl: "https://one.dash.cloudflare.com/", agora: new Date("2026-11-29T12:00:00Z"), id: "abc",
  });
  assert.match(bruto, /^From: .+ <contato@efetiveconcursos\.com\.br>\r\n/);
  assert.match(bruto, /\r\nMessage-ID: <abc@efetiveconcursos\.com\.br>\r\n/);
  assert.match(bruto, /\r\nDate: Sun, 29 Nov 2026 12:00:00 GMT\r\n/);
  assert.match(bruto, /\r\nContent-Language: pt-BR\r\n/);
});

test("lê o payload real da Hubla v2 (venda de 01/12, dados trocados)", () => {
  const real = JSON.parse(readFileSync(new URL("./fixtures/hubla-venda-2026-12-01.json", import.meta.url), "utf8"));
  const info = interpretar(real);
  assert.equal(info.tipo, "invoice.payment_succeeded");
  assert.equal(info.acao, "liberar");
  assert.equal(info.email, "joao.exemplo@exemplo.com");
  assert.equal(info.nome, "JOAO DA SILVA");
  assert.equal(info.produto, "Preparatório Professor Louveira-SP 2027");
  assert.equal(info.valor, "R$ 6,79");
});

test("sem automação configurada, o aviso pede para liberar à mão", async () => {
  const { enviados, enviar } = capturar();
  await tratar(pedido(venda), ENV, enviar, async () => { throw new Error("não deveria chamar API"); });
  assert.match(lerCorpo(enviados[0].bruto), /O que fazer: pôr este e-mail na lista/);
});
