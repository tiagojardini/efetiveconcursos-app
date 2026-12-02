// Aviso de venda da Hubla por e-mail (repo concurso:
// gtm/docs/2026-11-29-abertura-venda-louveira.md, pendências 1b e 11).
//
// A Hubla só avisa a venda por push no app. Este Worker recebe o webhook dela,
// libera (ou remove) o e-mail do aluno no Cloudflare Access (access.js), manda
// ao aluno o e-mail "seu acesso está liberado" (boasvindas.js) e avisa o Tiago
// por e-mail com o resultado.
//
// Cada automação só liga quando os secrets dela existem. Sem eles, o aviso
// pede para fazer à mão, como era até 01/12.
//
// Este arquivo não importa nada do Cloudflare, para rodar nos testes do Node.
// O envio do aviso fica em index.js.

import { accessConfigurado, liberar, normalizar, remover } from "./access.js";
import { boasVindasConfigurado, enviarBoasVindas } from "./boasvindas.js";

/** Eventos assinados na regra do webhook (Integração recomendada). */
export const EVENTOS = {
  "invoice.payment_succeeded": { acao: "liberar", titulo: "Nova venda" },
  "invoice.refunded": { acao: "remover", titulo: "Reembolso" },
};

/** Lê o corpo do webhook. Devolve null para eventos que não pedem ação. */
export function interpretar(corpo) {
  const tipo = String(corpo?.type ?? corpo?.event?.type ?? "");
  let regra = EVENTOS[tipo];
  // O nome do evento de chargeback não está documentado (29/11).
  if (!regra && /chargeback|dispute|contest/i.test(tipo)) regra = { acao: "remover", titulo: "Chargeback" };
  if (!regra) return null;

  const ev = corpo?.event ?? {};
  const email = normalizar(ev.user?.email ?? ev.invoice?.payer?.email) || null;
  const nome =
    [ev.user?.firstName, ev.user?.lastName].filter(Boolean).join(" ") ||
    ev.user?.name ||
    ev.invoice?.payer?.name ||
    "";
  const produto = ev.product?.name ?? ev.products?.[0]?.name ?? "";
  const centavos = ev.invoice?.amount?.totalCents;
  const valor = Number.isFinite(centavos) ? "R$ " + (centavos / 100).toFixed(2).replace(".", ",") : "";

  return { tipo, ...regra, email, nome, produto, valor };
}

/** Texto em base64, aceitando acentos. */
export function base64(texto) {
  let bin = "";
  for (const b of new TextEncoder().encode(texto)) bin += String.fromCharCode(b);
  return btoa(bin);
}

const cabecalho = (texto) => `=?UTF-8?B?${base64(texto)}?=`;
const quebrar = (b64) => b64.match(/.{1,76}/g)?.join("\r\n") ?? "";

const OK_ACCESS = ["liberado", "já estava", "removido", "não estava"];

/**
 * Assunto do e-mail: diz o que aconteceu ou o que fazer, para dar para agir
 * pela notificação. `resultado.access` é null quando a automação está desligada.
 */
export function assunto(info, resultado = {}) {
  const quem = info.email ?? "(e-mail não veio)";
  const access = resultado.access ?? null;
  if (access === "falhou") {
    return info.acao === "liberar" ? `FALHOU: liberar ${quem} no Access à mão` : `FALHOU: remover ${quem} do Access à mão`;
  }
  if (info.acao === "liberar") {
    return OK_ACCESS.includes(access) ? `${info.titulo}: ${quem} liberado no Access` : `${info.titulo}: liberar ${quem} no Access`;
  }
  return OK_ACCESS.includes(access) ? `${info.titulo}: ${quem} removido do Access` : `${info.titulo}: remover ${quem} do Access`;
}

/** Linhas do "O que fazer", conforme o que a automação conseguiu. */
function oQueFazer(info, resultado) {
  const access = resultado.access ?? null;
  const linhas = [];
  if (info.acao === "liberar") {
    if (access === "liberado") linhas.push("Liberado automaticamente: o e-mail entrou no grupo do Access. Não precisa fazer nada.");
    else if (access === "já estava") linhas.push("O e-mail já estava no grupo do Access. Não precisa fazer nada.");
    else if (access === "falhou") linhas.push("A liberação automática FALHOU. Pôr este e-mail à mão no grupo do Access (ou na política \"Allow\" do curso).");
    else linhas.push("O que fazer: pôr este e-mail na lista da política \"Allow\" da aplicação do curso no Access.");

    if (resultado.boasvindas === "enviado") linhas.push("E-mail \"seu acesso está liberado\" enviado ao aluno.");
    else if (resultado.boasvindas === "falhou") linhas.push("O e-mail \"seu acesso está liberado\" FALHOU: avisar o aluno à mão.");
  } else {
    if (access === "removido") linhas.push("Removido automaticamente do grupo do Access.");
    else if (access === "não estava") linhas.push("O e-mail não estava no grupo do Access.");
    else if (access === "falhou") linhas.push("A remoção automática FALHOU. Tirar este e-mail à mão do grupo do Access.");
    else linhas.push("O que fazer: tirar este e-mail da política \"Allow\" do curso.");
    linhas.push("Para liberar a licença: em Users, usar \"Remover usuário\". \"Revogar\" não libera; só \"Remover\" libera.");
  }
  return linhas;
}

/** Monta a mensagem em MIME simples (texto puro, UTF-8), sem dependência. */
export function montarEmail({ de, para, info, corpoBruto, entrega, accessUrl, resultado = {}, agora = new Date(), id = crypto.randomUUID() }) {
  const linhas = [
    `${info.titulo}${info.produto ? " · " + info.produto : ""}`,
    "",
    `Aluno: ${info.nome || "(sem nome)"}`,
    `E-mail: ${info.email ?? "(não veio no aviso; ver os dados abaixo)"}`,
  ];
  if (info.valor) linhas.push(`Valor: ${info.valor}`);
  linhas.push("", ...oQueFazer(info, resultado));
  linhas.push(`Access: ${accessUrl}`, "", `Evento: ${info.tipo}${entrega ? " · entrega " + entrega : ""}`, "");
  linhas.push("--- Dados recebidos da Hubla ---", String(corpoBruto).slice(0, 6000));

  const dominio = de.split("@")[1] ?? "efetiveconcursos.com.br";
  return [
    `From: ${cabecalho("Efetive · avisos")} <${de}>`,
    `To: <${para}>`,
    `Subject: ${cabecalho(assunto(info, resultado))}`,
    `Date: ${agora.toUTCString()}`,
    `Message-ID: <${id}@${dominio}>`,
    "MIME-Version: 1.0",
    "Content-Language: pt-BR",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    quebrar(base64(linhas.join("\r\n"))),
    "",
  ].join("\r\n");
}

/** Comparação que não para no primeiro caractere diferente. */
function iguais(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

const resposta = (status, texto) => new Response(texto, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Uma linha de log por pedido, sem nome nem e-mail (dado pessoal). */
const registrar = (dados) => console.log(JSON.stringify({ rota: "hubla", ...dados }));

/**
 * Trata um pedido do webhook. `enviar(de, para, mensagemBruta)` manda o aviso;
 * `fetchFn` fala com as APIs do Access e do Resend (trocado nos testes).
 *
 * A Hubla só repete o aviso em 5xx. Por isso devolve 500 quando o Access ou o
 * aviso falham (o reenvio é seguro: liberar é idempotente e o Resend usa a
 * chave da entrega). Se só o e-mail ao aluno falhar, o acesso já está
 * liberado: o aviso conta a falha e a resposta é 200.
 */
export async function tratar(request, env, enviar, fetchFn = fetch) {
  if (request.method !== "POST") return resposta(405, "use POST");
  if (!env.HUBLA_TOKEN || !env.AVISO_PARA || !env.AVISO_DE) return resposta(500, "configuração incompleta");
  if (!iguais(request.headers.get("x-hubla-token"), env.HUBLA_TOKEN)) return resposta(401, "token inválido");

  const corpoBruto = await request.text();
  let corpo;
  try {
    corpo = JSON.parse(corpoBruto);
  } catch {
    return resposta(400, "JSON inválido");
  }

  const entrega = request.headers.get("x-hubla-idempotency") ?? "";
  const info = interpretar(corpo);
  if (!info) {
    registrar({ evento: String(corpo?.type ?? corpo?.event?.type ?? ""), entrega, resultado: "ignorado" });
    return resposta(200, "ignorado");
  }

  const resultado = { access: null, boasvindas: null };
  if (info.email && accessConfigurado(env)) {
    try {
      resultado.access = info.acao === "liberar" ? await liberar(info.email, env, fetchFn) : await remover(info.email, env, fetchFn);
    } catch (erro) {
      console.error("falha no Access", String(erro));
      resultado.access = "falhou";
    }
  }

  const liberado = resultado.access === "liberado" || resultado.access === "já estava";
  if (info.acao === "liberar" && liberado && boasVindasConfigurado(env)) {
    try {
      await enviarBoasVindas(info, env, entrega, fetchFn);
      resultado.boasvindas = "enviado";
    } catch (erro) {
      console.error("falha no e-mail ao aluno", String(erro));
      resultado.boasvindas = "falhou";
    }
  }

  const destinos = env.AVISO_PARA.split(",").map((s) => s.trim()).filter(Boolean);
  let aviso = "ok";
  try {
    for (const para of destinos) {
      const bruto = montarEmail({ de: env.AVISO_DE, para, info, corpoBruto, entrega, resultado, accessUrl: env.ACCESS_URL || "https://one.dash.cloudflare.com/" });
      await enviar(env.AVISO_DE, para, bruto);
    }
  } catch (erro) {
    console.error("falha ao enviar o aviso", erro);
    aviso = "falhou";
  }

  registrar({ evento: info.tipo, entrega, acao: info.acao, access: resultado.access ?? "desligado", boasvindas: resultado.boasvindas ?? "desligado", aviso });

  if (resultado.access === "falhou") return resposta(500, "falha no Access");
  if (aviso === "falhou") return resposta(500, "falha ao enviar o aviso");
  return resposta(200, "ok");
}
