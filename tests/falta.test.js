import { test } from "node:test";
import assert from "node:assert/strict";
import { tratarFalta, tratarDuvida, LIMITE } from "../workers/hubla/falta.js";

const ENV = { AVISO_PARA: "tiago@exemplo.com, renata@exemplo.com", AVISO_DE: "contato@efetiveconcursos.com.br" };
const SITE = "https://efetiveconcursos.com.br";

function pedido(corpo, { origem = SITE, metodo = "POST" } = {}) {
  const headers = { "content-type": "application/json" };
  if (origem) headers.origin = origem;
  return new Request("https://efetive-hubla.exemplo.workers.dev/falta", {
    method: metodo,
    headers,
    body: metodo === "POST" ? JSON.stringify(corpo) : undefined,
  });
}

function capturar() {
  const enviados = [];
  return { enviados, enviar: async (de, para, bruto) => enviados.push({ de, para, bruto }) };
}

const lerCorpo = (bruto) => Buffer.from(bruto.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString("utf8");

test("resposta do site chega por e-mail a cada destino", async () => {
  const { enviados, enviar } = capturar();
  const r = await tratarFalta(pedido({ concurso: "Preparatório Professor Louveira-SP 2027", texto: "Preço, está apertado este mês" }), ENV, enviar);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), SITE);
  assert.deepEqual(enviados.map((e) => e.para), ["tiago@exemplo.com", "renata@exemplo.com"]);
  const corpo = lerCorpo(enviados[0].bruto);
  assert.match(corpo, /Louveira-SP 2027/);
  assert.match(corpo, /Preço, está apertado este mês/);
});

test("preflight do navegador recebe os cabeçalhos de CORS", async () => {
  const r = await tratarFalta(pedido(null, { metodo: "OPTIONS" }), ENV, capturar().enviar);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), SITE);
  assert.match(r.headers.get("access-control-allow-methods"), /POST/);
});

test("outra origem, ou sem origem, é recusada sem enviar", async () => {
  const { enviados, enviar } = capturar();
  assert.equal((await tratarFalta(pedido({ texto: "oi" }, { origem: "https://outro.site" }), ENV, enviar)).status, 403);
  assert.equal((await tratarFalta(pedido({ texto: "oi" }, { origem: null }), ENV, enviar)).status, 403);
  assert.equal(enviados.length, 0);
});

test("resposta vazia ou longa demais é recusada", async () => {
  const { enviados, enviar } = capturar();
  assert.equal((await tratarFalta(pedido({ texto: "   " }), ENV, enviar)).status, 400);
  assert.equal((await tratarFalta(pedido({ texto: "a".repeat(LIMITE + 1) }), ENV, enviar)).status, 413);
  assert.equal(enviados.length, 0);
});

test("campo-isca preenchido finge sucesso e não envia", async () => {
  const { enviados, enviar } = capturar();
  const r = await tratarFalta(pedido({ texto: "compre já", site: "http://spam" }), ENV, enviar);
  assert.equal(r.status, 200);
  assert.equal(enviados.length, 0);
});

test("falha no envio devolve 500", async () => {
  const r = await tratarFalta(pedido({ texto: "tempo" }), ENV, async () => { throw new Error("x"); });
  assert.equal(r.status, 500);
});

// ---------- dúvida (caixa "Dúvida?", 30/11) ----------

const lerCabecalho = (bruto, nome) => bruto.match(new RegExp(`^${nome}: (.+)$`, "m"))?.[1];
const lerAssunto = (bruto) => Buffer.from(lerCabecalho(bruto, "Subject").match(/B\?(.+)\?=/)[1], "base64").toString("utf8");

test("dúvida com e-mail sai com Reply-To no aluno", async () => {
  const { enviados, enviar } = capturar();
  const r = await tratarDuvida(pedido({ concurso: "Preparatório Professor Louveira-SP 2027", texto: "O curso tem certificado?", email: "maria@exemplo.com" }), ENV, enviar);
  assert.equal(r.status, 200);
  assert.equal(enviados.length, 2);
  assert.equal(lerCabecalho(enviados[0].bruto, "Reply-To"), "<maria@exemplo.com>");
  assert.equal(lerAssunto(enviados[0].bruto), "Dúvida: O curso tem certificado?");
  const corpo = lerCorpo(enviados[0].bruto);
  assert.match(corpo, /De: maria@exemplo.com/);
  assert.match(corpo, /Responda este e-mail/);
});

test("dúvida sem e-mail, ou com e-mail inválido, é recusada", async () => {
  const { enviados, enviar } = capturar();
  for (const email of [undefined, "", "maria", "maria@exemplo", "a b@exemplo.com", "x@y.com>\r\nBcc: z@w.com", "a".repeat(115) + "@x.com"]) {
    assert.equal((await tratarDuvida(pedido({ texto: "oi", email }), ENV, enviar)).status, 400, String(email));
  }
  assert.equal(enviados.length, 0);
});

test("dúvida com campo-isca finge sucesso e não envia", async () => {
  const { enviados, enviar } = capturar();
  const r = await tratarDuvida(pedido({ texto: "oi", email: "bot@exemplo.com", site: "x" }), ENV, enviar);
  assert.equal(r.status, 200);
  assert.equal(enviados.length, 0);
});

test("o 'O que falta' continua anônimo, sem Reply-To", async () => {
  const { enviados, enviar } = capturar();
  await tratarFalta(pedido({ texto: "tempo", email: "maria@exemplo.com" }), ENV, enviar);
  assert.equal(lerCabecalho(enviados[0].bruto, "Reply-To"), undefined);
});
