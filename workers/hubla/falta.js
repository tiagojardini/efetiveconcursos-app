// Mensagens da aula grátis que chegam por e-mail, pelo mesmo Email Routing
// do aviso de venda. Sem WhatsApp no teste (decisão de 29/11).
//
// - "falta": resposta anônima de "O que falta para você fazer o curso
//   completo?", do fim do quiz. É a única fonte do "porquê" das recusas
//   antes da Fase 2.
// - "duvida": caixa "Dúvida?" da página (30/11; o mailto abria o Outlook no
//   PC). Pede o e-mail do aluno e sai com Reply-To nele, para responder
//   direto do Gmail.
//
// Como o aviso.js, não importa nada do Cloudflare, para rodar nos testes do Node.

import { base64 } from "./aviso.js";

export const ORIGENS = ["https://efetiveconcursos.com.br", "https://www.efetiveconcursos.com.br"];
export const LIMITE = 500;
const EMAIL = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]{2,}$/;

const cabecalho = (texto) => `=?UTF-8?B?${base64(texto)}?=`;
const quebrar = (b64) => b64.match(/.{1,76}/g)?.join("\r\n") ?? "";
const resumo = (texto) => texto.replace(/\s+/g, " ").slice(0, 60) + (texto.length > 60 ? "…" : "");

/** O e-mail é válido para responder? (formato simples, até 120 caracteres) */
export const emailValido = (email) => typeof email === "string" && email.length <= 120 && EMAIL.test(email);

function cors(origem) {
  return {
    "access-control-allow-origin": origem,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

/** Monta o e-mail em MIME simples (texto puro, UTF-8). `email` só na dúvida. */
export function montarEmailMensagem({ tipo = "falta", de, para, concurso, texto, email, agora = new Date(), id = crypto.randomUUID() }) {
  const quando = agora.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const duvida = tipo === "duvida";
  const linhas = duvida
    ? [`Dúvida · ${concurso}`, `De: ${email}`, "Responda este e-mail para falar com o aluno.", "", texto, "", `Recebida em ${quando}, pela aula grátis.`]
    : [
        `O que falta para fazer o curso completo · ${concurso}`,
        "",
        texto,
        "",
        `Recebido em ${quando}, pela aula grátis.`,
        "A resposta é anônima: a página não pede nome nem e-mail.",
      ];
  const dominio = de.split("@")[1] ?? "efetiveconcursos.com.br";
  return [
    `From: ${cabecalho("Efetive · aula grátis")} <${de}>`,
    `To: <${para}>`,
    ...(duvida ? [`Reply-To: <${email}>`] : []),
    `Subject: ${cabecalho(`${duvida ? "Dúvida" : "O que falta"}: ${resumo(texto)}`)}`,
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

/**
 * Trata uma mensagem da página. `tipo` é "falta" ou "duvida".
 * `enviar(de, para, mensagemBruta)` manda o e-mail. Só aceita pedidos vindos
 * do site (CORS); robôs que preenchem o campo-isca `site` recebem 200 e nada
 * é enviado.
 */
export async function tratarMensagem(request, env, enviar, tipo = "falta") {
  const origem = request.headers.get("origin") ?? "";
  if (!ORIGENS.includes(origem)) return new Response("origem não permitida", { status: 403 });
  const h = cors(origem);
  const resposta = (status, texto) => new Response(texto, { status, headers: { ...h, "content-type": "text/plain; charset=utf-8" } });

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (request.method !== "POST") return resposta(405, "use POST");
  if (!env.AVISO_PARA || !env.AVISO_DE) return resposta(500, "configuração incompleta");

  let corpo;
  try {
    corpo = JSON.parse(await request.text());
  } catch {
    return resposta(400, "JSON inválido");
  }
  if (corpo?.site) return resposta(200, "ok");

  const texto = String(corpo?.texto ?? "").trim();
  if (!texto) return resposta(400, "mensagem vazia");
  if (texto.length > LIMITE) return resposta(413, "mensagem longa demais");
  const concurso = String(corpo?.concurso ?? "").slice(0, 80) || "(concurso não informado)";

  let email;
  if (tipo === "duvida") {
    email = String(corpo?.email ?? "").trim();
    if (!emailValido(email)) return resposta(400, "e-mail inválido");
  }

  const destinos = env.AVISO_PARA.split(",").map((s) => s.trim()).filter(Boolean);
  try {
    for (const para of destinos) {
      await enviar(env.AVISO_DE, para, montarEmailMensagem({ tipo, de: env.AVISO_DE, para, concurso, texto, email }));
    }
  } catch (erro) {
    console.error(`falha ao enviar (${tipo})`, erro);
    return resposta(500, "falha ao enviar");
  }
  return resposta(200, "ok");
}

/** Resposta do "O que falta" (rota /falta). */
export const tratarFalta = (request, env, enviar) => tratarMensagem(request, env, enviar, "falta");
/** Dúvida da caixa "Dúvida?" (rota /duvida). */
export const tratarDuvida = (request, env, enviar) => tratarMensagem(request, env, enviar, "duvida");
