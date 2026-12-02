// E-mail "seu acesso está liberado", mandado ao comprador logo depois que o
// e-mail dele entra no Access (access.js).
//
// O `send_email` do Email Routing só entrega em caixas verificadas na conta,
// então este e-mail sai pelo Resend (API HTTP, plano grátis). Só liga quando
// o secret RESEND_API_KEY existe.
//
// O texto segue a mensagem 3A do repo concurso
// (gtm/docs/2026-11-29-abertura-venda-louveira.md), agora com o acesso já
// liberado. Tom: colega que já passou, prática e tranquila.
//
// Como o aviso.js, não importa nada do Cloudflare, para rodar nos testes do Node.

const RESEND = "https://api.resend.com/emails";
const DE_PADRAO = "Efetive Concursos <contato@efetiveconcursos.com.br>";
const CURSO_PADRAO = "https://curso.efetiveconcursos.com.br";

/** O e-mail ao comprador está configurado? */
export const boasVindasConfigurado = (env) => Boolean(env.RESEND_API_KEY);

const escapar = (texto) =>
  String(texto).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** "FERNANDO BARNABE" vira "Fernando". */
export function primeiroNome(nome) {
  const primeiro = String(nome ?? "").trim().split(/\s+/)[0] ?? "";
  if (!primeiro) return "";
  return primeiro.charAt(0).toLocaleUpperCase("pt-BR") + primeiro.slice(1).toLocaleLowerCase("pt-BR");
}

/** Assunto, texto puro e HTML do e-mail. */
export function montarBoasVindas({ nome, email, produto, cursoUrl = CURSO_PADRAO }) {
  const oi = primeiroNome(nome) ? `Oi, ${primeiroNome(nome)}!` : "Oi!";
  const curso = produto || "curso";
  const endereco = cursoUrl.replace(/^https?:\/\//, "");
  const assunto = `Seu acesso ao ${curso} está liberado`;

  const texto = [
    oi,
    "",
    `Seu acesso ao ${curso} está liberado. Já dá para começar.`,
    "",
    "Como entrar",
    `1. Abra ${cursoUrl}`,
    `2. Digite este e-mail: ${email}`,
    "3. Você vai receber um código de 6 números. Não chegou em 1 minuto? Olhe no spam ou na aba Promoções.",
    "4. Digite o código, e pronto.",
    "",
    "No primeiro acesso, escolha o dia em que quer começar e os dias da semana em que vai estudar. O curso monta o seu cronograma até a prova.",
    "",
    "Dica: salve o endereço nos favoritos ou na tela inicial do celular, para abrir com um toque.",
    "",
    "Ficou com dúvida ou não conseguiu entrar? É só responder este e-mail.",
    "",
    "Bons estudos!",
    "Equipe Efetive Concursos",
  ].join("\n");

  const p = (conteudo) => `<p style="margin:0 0 16px">${conteudo}</p>`;
  const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;padding:0;background:#FEFBF3">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;font-family:Figtree,Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1F2A2E">
${p(escapar(oi))}
${p(`Seu acesso ao <strong>${escapar(curso)}</strong> está liberado. Já dá para começar.`)}
<p style="margin:24px 0"><a href="${escapar(cursoUrl)}" style="display:inline-block;background:#066D3E;color:#FFFFFF;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:10px">Entrar no curso</a></p>
<div style="background:#FFFFFF;border-radius:12px;padding:20px 24px;margin:0 0 16px">
<p style="margin:0 0 8px;font-weight:600">Como entrar</p>
<ol style="margin:0;padding-left:20px">
<li>Abra <a href="${escapar(cursoUrl)}" style="color:#066D3E">${escapar(endereco)}</a></li>
<li>Digite este e-mail: <strong>${escapar(email)}</strong></li>
<li>Você vai receber um <strong>código de 6 números</strong>. Não chegou em 1 minuto? Olhe no spam ou na aba Promoções.</li>
<li>Digite o código, e pronto.</li>
</ol>
</div>
${p("No primeiro acesso, escolha o dia em que quer começar e os dias da semana em que vai estudar. O curso monta o seu cronograma até a prova.")}
${p("<strong>Dica:</strong> salve o endereço nos favoritos ou na tela inicial do celular, para abrir com um toque.")}
${p("Ficou com dúvida ou não conseguiu entrar? É só responder este e-mail.")}
<p style="margin:0">Bons estudos!<br>Equipe Efetive Concursos</p>
</div>
</body></html>`;

  return { assunto, texto, html };
}

/**
 * Manda o e-mail pelo Resend. `entrega` (x-hubla-idempotency) vira a chave de
 * idempotência: se a Hubla reenviar o aviso, o Resend não manda de novo.
 */
export async function enviarBoasVindas(info, env, entrega, fetchFn = fetch) {
  const { assunto, texto, html } = montarBoasVindas({
    nome: info.nome,
    email: info.email,
    produto: info.produto,
    cursoUrl: env.CURSO_URL || CURSO_PADRAO,
  });
  const headers = { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" };
  if (entrega) headers["idempotency-key"] = `boasvindas-${entrega}`;
  const r = await fetchFn(RESEND, {
    method: "POST",
    headers,
    body: JSON.stringify({
      from: env.BOASVINDAS_DE || DE_PADRAO,
      to: [info.email],
      subject: assunto,
      text: texto,
      html,
      headers: { "Content-Language": "pt-BR" },
    }),
  });
  if (!r.ok) {
    let detalhe = "";
    try {
      detalhe = JSON.stringify(await r.json());
    } catch {
      // sem corpo
    }
    throw new Error(`Resend ${r.status} ${detalhe}`);
  }
}
