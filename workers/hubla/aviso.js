// Aviso de venda da Hubla por e-mail (repo concurso:
// gtm/docs/2026-11-29-abertura-venda-louveira.md, pendência 1b).
//
// A Hubla só avisa a venda por push no app. Este Worker recebe o webhook
// dela e manda um e-mail ao Tiago, que libera (ou remove) o e-mail do aluno
// na lista do Cloudflare Access. Depois, a liberação automática entra aqui
// mesmo: basta chamar a API do Access em `tratar`.
//
// Este arquivo não importa nada do Cloudflare, para rodar nos testes do Node.
// O envio de verdade fica em index.js.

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
  const email = ev.user?.email ?? ev.invoice?.payer?.email ?? null;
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

/** Assunto do e-mail: diz o que fazer, para dar para agir pela notificação. */
export function assunto(info) {
  const quem = info.email ?? "(e-mail não veio)";
  return info.acao === "liberar"
    ? `${info.titulo}: liberar ${quem} no Access`
    : `${info.titulo}: remover ${quem} do Access`;
}

/** Monta a mensagem em MIME simples (texto puro, UTF-8), sem dependência. */
export function montarEmail({ de, para, info, corpoBruto, entrega, accessUrl, agora = new Date(), id = crypto.randomUUID() }) {
  const linhas = [
    `${info.titulo}${info.produto ? " · " + info.produto : ""}`,
    "",
    `Aluno: ${info.nome || "(sem nome)"}`,
    `E-mail: ${info.email ?? "(não veio no aviso; ver os dados abaixo)"}`,
  ];
  if (info.valor) linhas.push(`Valor: ${info.valor}`);
  linhas.push("");
  if (info.acao === "liberar") {
    linhas.push("O que fazer: pôr este e-mail na lista da política \"Allow\" da aplicação do curso no Access.");
  } else {
    linhas.push("O que fazer: tirar este e-mail da política \"Allow\" e, em Users, usar \"Remover usuário\".");
    linhas.push("\"Revogar\" não libera a licença; só \"Remover\" libera.");
  }
  linhas.push(`Access: ${accessUrl}`, "", `Evento: ${info.tipo}${entrega ? " · entrega " + entrega : ""}`, "");
  linhas.push("--- Dados recebidos da Hubla ---", String(corpoBruto).slice(0, 6000));

  const dominio = de.split("@")[1] ?? "efetiveconcursos.com.br";
  return [
    `From: ${cabecalho("Efetive · avisos")} <${de}>`,
    `To: <${para}>`,
    `Subject: ${cabecalho(assunto(info))}`,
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

/** Comparação que não para no primeiro caractere diferente. */
function iguais(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

const resposta = (status, texto) => new Response(texto, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/**
 * Trata um pedido do webhook. `enviar(de, para, mensagemBruta)` manda o e-mail.
 * A Hubla só repete o aviso em 5xx, por isso a falha de envio devolve 500.
 */
export async function tratar(request, env, enviar) {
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

  const info = interpretar(corpo);
  if (!info) return resposta(200, "ignorado");

  const destinos = env.AVISO_PARA.split(",").map((s) => s.trim()).filter(Boolean);
  const entrega = request.headers.get("x-hubla-idempotency") ?? "";
  try {
    for (const para of destinos) {
      const bruto = montarEmail({ de: env.AVISO_DE, para, info, corpoBruto, entrega, accessUrl: env.ACCESS_URL || "https://one.dash.cloudflare.com/" });
      await enviar(env.AVISO_DE, para, bruto);
    }
  } catch (erro) {
    console.error("falha ao enviar o aviso", erro);
    return resposta(500, "falha ao enviar o aviso");
  }
  return resposta(200, "ok");
}
