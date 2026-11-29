// Resposta da pergunta "O que falta para você fazer o curso completo?",
// do fim do quiz da aula grátis. Sem WhatsApp no teste (decisão de 29/11),
// a resposta chega por e-mail, pelo mesmo Email Routing do aviso de venda.
// É a única fonte do "porquê" das recusas antes da Fase 2.
//
// Como o aviso.js, não importa nada do Cloudflare, para rodar nos testes do Node.

import { base64 } from "./aviso.js";

export const ORIGENS = ["https://efetiveconcursos.com.br", "https://www.efetiveconcursos.com.br"];
export const LIMITE = 500;

const cabecalho = (texto) => `=?UTF-8?B?${base64(texto)}?=`;
const quebrar = (b64) => b64.match(/.{1,76}/g)?.join("\r\n") ?? "";

function cors(origem) {
  return {
    "access-control-allow-origin": origem,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

/** Monta o e-mail da resposta em MIME simples (texto puro, UTF-8). */
export function montarEmailFalta({ de, para, concurso, texto, agora = new Date(), id = crypto.randomUUID() }) {
  const linhas = [
    `O que falta para fazer o curso completo · ${concurso}`,
    "",
    texto,
    "",
    `Recebido em ${agora.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}, pela aula grátis.`,
    "A resposta é anônima: a página não pede nome nem e-mail.",
  ];
  const dominio = de.split("@")[1] ?? "efetiveconcursos.com.br";
  return [
    `From: ${cabecalho("Efetive · aula grátis")} <${de}>`,
    `To: <${para}>`,
    `Subject: ${cabecalho(`O que falta: ${texto.slice(0, 60)}${texto.length > 60 ? "…" : ""}`)}`,
    `Date: ${agora.toUTCString()}`,
    `Message-ID: <${id}@${dominio}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    quebrar(base64(linhas.join("\r\n"))),
    "",
  ].join("\r\n");
}

/**
 * Trata o envio da resposta. `enviar(de, para, mensagemBruta)` manda o e-mail.
 * Só aceita pedidos vindos do site (CORS); robôs que preenchem o campo-isca
 * `site` recebem 200 e nada é enviado.
 */
export async function tratarFalta(request, env, enviar) {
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
  if (!texto) return resposta(400, "resposta vazia");
  if (texto.length > LIMITE) return resposta(413, "resposta longa demais");
  const concurso = String(corpo?.concurso ?? "").slice(0, 80) || "(concurso não informado)";

  const destinos = env.AVISO_PARA.split(",").map((s) => s.trim()).filter(Boolean);
  try {
    for (const para of destinos) {
      await enviar(env.AVISO_DE, para, montarEmailFalta({ de: env.AVISO_DE, para, concurso, texto }));
    }
  } catch (erro) {
    console.error("falha ao enviar a resposta", erro);
    return resposta(500, "falha ao enviar");
  }
  return resposta(200, "ok");
}
