// Liberação automática no Cloudflare Access (pendência 11 do repo concurso:
// gtm/docs/2026-11-29-abertura-venda-louveira.md).
//
// Os e-mails de quem comprou ficam num Access Group (ex.: alunos-louveira-2027),
// e a política "Allow" da aplicação do curso inclui esse grupo. Na venda, o
// e-mail entra no grupo; no reembolso, sai. Liberar e remover são idempotentes:
// um reenvio da Hubla não duplica nada.
//
// Só liga quando os três secrets existem (CF_API_TOKEN, CF_ACCOUNT_ID,
// ACCESS_GROUP_ID). Sem eles, o Worker continua só mandando o aviso.
//
// Como o aviso.js, não importa nada do Cloudflare, para rodar nos testes do Node.

const API = "https://api.cloudflare.com/client/v4";

/** A liberação automática está configurada? */
export const accessConfigurado = (env) => Boolean(env.CF_API_TOKEN && env.CF_ACCOUNT_ID && env.ACCESS_GROUP_ID);

/** E-mail comparável: sem espaços e em minúsculas. */
export const normalizar = (email) => String(email ?? "").trim().toLowerCase();

const emailDaRegra = (regra) => (regra?.email?.email ? normalizar(regra.email.email) : null);

async function chamar(env, fetchFn, metodo, corpo) {
  const url = `${API}/accounts/${env.CF_ACCOUNT_ID}/access/groups/${env.ACCESS_GROUP_ID}`;
  const r = await fetchFn(url, {
    method: metodo,
    headers: { authorization: `Bearer ${env.CF_API_TOKEN}`, "content-type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try {
    dados = await r.json();
  } catch {
    // resposta sem JSON: o status abaixo já diz o que houve
  }
  if (!r.ok || dados?.success === false) {
    throw new Error(`Access ${metodo} ${r.status}: ${JSON.stringify(dados?.errors ?? [])}`);
  }
  return dados?.result ?? {};
}

/** Grava o grupo com a nova lista de regras "include", mantendo o resto. */
function gravar(env, fetchFn, grupo, include) {
  const corpo = { name: grupo.name, include };
  if (grupo.exclude?.length) corpo.exclude = grupo.exclude;
  if (grupo.require?.length) corpo.require = grupo.require;
  if (typeof grupo.is_default === "boolean") corpo.is_default = grupo.is_default;
  return chamar(env, fetchFn, "PUT", corpo);
}

/** Põe o e-mail no grupo. Devolve "liberado" ou "já estava". */
export async function liberar(email, env, fetchFn = fetch) {
  const alvo = normalizar(email);
  if (!alvo) throw new Error("sem e-mail para liberar");
  const grupo = await chamar(env, fetchFn, "GET");
  const include = grupo.include ?? [];
  if (include.some((regra) => emailDaRegra(regra) === alvo)) return "já estava";
  await gravar(env, fetchFn, grupo, [...include, { email: { email: alvo } }]);
  return "liberado";
}

/** Tira o e-mail do grupo. Devolve "removido" ou "não estava". */
export async function remover(email, env, fetchFn = fetch) {
  const alvo = normalizar(email);
  if (!alvo) throw new Error("sem e-mail para remover");
  const grupo = await chamar(env, fetchFn, "GET");
  const include = grupo.include ?? [];
  const resto = include.filter((regra) => emailDaRegra(regra) !== alvo);
  if (resto.length === include.length) return "não estava";
  // O Access não aceita grupo sem nenhuma regra: o e-mail do Tiago fica
  // sempre no grupo para isso não acontecer.
  if (resto.length === 0) throw new Error("o grupo ficaria vazio; deixe um e-mail fixo nele");
  await gravar(env, fetchFn, grupo, resto);
  return "removido";
}
