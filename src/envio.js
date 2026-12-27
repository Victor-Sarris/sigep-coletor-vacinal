import { setTimeout as esperar } from "node:timers/promises";
import { USER_AGENT } from "./config.js";
import { ErroDefinitivo } from "./erros.js";

/** Lê o destino do ambiente. Devolve null quando nada foi configurado. */
export function lerDestino(env = process.env) {
  const { SIGEP_API_URL: endereco, SIGEP_API_TOKEN: token } = env;
  if (!endereco && !token) return null;
  if (!endereco || !token) {
    throw new ErroDefinitivo("Configure SIGEP_API_URL e SIGEP_API_TOKEN juntos.");
  }
  let url;
  try {
    url = new URL(endereco);
  } catch {
    throw new ErroDefinitivo("SIGEP_API_URL não é um endereço válido.");
  }
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) {
    throw new ErroDefinitivo("SIGEP_API_URL precisa usar https.");
  }
  return { url, token };
}

/** Entrega o pacote ao SIGEP. O prazo longo cobre o Render acordando. */
export async function enviar(pacote, destino, { prazo = 75_000, pausa = 5_000 } = {}) {
  for (let tentativa = 1; ; tentativa++) {
    let falha;
    try {
      const resposta = await fetch(destino.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${destino.token}`,
          "User-Agent": USER_AGENT,
        },
        body: JSON.stringify(pacote),
        redirect: "error",
        signal: AbortSignal.timeout(prazo),
      });
      await resposta.body?.cancel();
      if (resposta.ok) return;
      falha = new Error(`O SIGEP respondeu ${resposta.status}.`);
      if (resposta.status < 500) throw new ErroDefinitivo(falha.message);
    } catch (erro) {
      if (erro instanceof ErroDefinitivo) throw erro;
      falha ??= new Error(`Não foi possível falar com o SIGEP: ${erro.message}`);
    }
    if (tentativa >= 2) throw falha;
    await esperar(pausa);
  }
}
