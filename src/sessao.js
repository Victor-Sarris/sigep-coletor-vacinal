import { USER_AGENT } from "./config.js";
import { ErroDefinitivo } from "./erros.js";

const XRF = "sigepcoletor2026"; // o Qlik exige exatamente 16 caracteres
const MAX_REDIRECIONAMENTOS = 8;

function verificar(resposta, etapa) {
  if (resposta.status === 401 || resposta.status === 403) {
    throw new ErroDefinitivo(
      `O painel recusou o acesso (${resposta.status}) em "${etapa}". ` +
        "Confira se o robô está rodando no Brasil.",
    );
  }
  if (!resposta.ok) throw new Error(`O painel respondeu ${resposta.status} em "${etapa}".`);
}

/** Abre a página como visitante anônimo e devolve o cookie e o token da sessão. */
export async function abrirSessao(painel, sinal) {
  const cookies = new Map();
  const cabecalhos = () => ({
    "User-Agent": USER_AGENT,
    Accept: "text/html,application/xhtml+xml",
    ...(cookies.size && { Cookie: [...cookies].map(([n, v]) => `${n}=${v}`).join("; ") }),
  });
  const guardar = (resposta) => {
    for (const linha of resposta.headers.getSetCookie()) {
      const par = linha.split(";", 1)[0];
      const i = par.indexOf("=");
      if (i > 0) cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
    }
  };

  let url = new URL(painel.pagina, painel.origem);
  for (let i = 0; ; i++) {
    const resposta = await fetch(url, {
      headers: cabecalhos(),
      redirect: "manual",
      signal: sinal,
    });
    guardar(resposta);
    await resposta.body?.cancel();
    const destino = resposta.headers.get("location");
    if (resposta.status >= 300 && resposta.status < 400 && destino) {
      if (i >= MAX_REDIRECIONAMENTOS) throw new Error("O painel redirecionou vezes demais.");
      url = new URL(destino, url);
      // O cookie da sessão nunca sai do endereço do painel.
      if (url.origin !== new URL(painel.origem).origin) {
        throw new ErroDefinitivo(`O painel redirecionou para outro endereço: ${url.origin}`);
      }
      continue;
    }
    verificar(resposta, "abrir a página");
    break;
  }

  const resposta = await fetch(new URL(`/qps/csrftoken?xrfkey=${XRF}`, painel.origem), {
    headers: { ...cabecalhos(), "X-Qlik-Xrfkey": XRF },
    redirect: "manual",
    signal: sinal,
  });
  guardar(resposta);
  await resposta.body?.cancel();
  verificar(resposta, "pedir o token da sessão");
  const token = resposta.headers.get("qlik-csrf-token");
  if (!token) throw new Error("O painel não devolveu o token da sessão.");

  return { cookie: cabecalhos().Cookie ?? "", token };
}
