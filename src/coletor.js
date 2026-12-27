import { setTimeout as esperar } from "node:timers/promises";
import { PAINEL } from "./config.js";
import { enviar } from "./envio.js";
import { ErroDefinitivo } from "./erros.js";
import { consultar } from "./qlik.js";
import { abrirSessao } from "./sessao.js";
import { validar } from "./validacao.js";

async function buscar(painel, { prazo, pausas }) {
  for (let i = 0; ; i++) {
    try {
      const sinal = AbortSignal.timeout(prazo);
      return await consultar(painel, await abrirSessao(painel, sinal), sinal);
    } catch (erro) {
      if (erro instanceof ErroDefinitivo || i >= pausas.length) throw erro;
      await esperar(pausas[i]);
    }
  }
}

/** Coleta, valida e, se houver destino, envia. `ok` só é true se tudo deu certo. */
export async function coletar({
  destino = null,
  painel = PAINEL,
  agora = new Date(),
  prazo = 40_000,
  pausas = [5_000, 10_000],
  opcoesEnvio,
} = {}) {
  const { pacote, erros, avisos } = validar(await buscar(painel, { prazo, pausas }), agora);
  let enviado = false;
  if (destino && pacote.lotes.length) {
    await enviar(pacote, destino, opcoesEnvio);
    enviado = true;
  }
  return { ok: erros.length === 0, enviado, erros, avisos, pacote };
}
