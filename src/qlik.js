import WebSocket from "ws";
import { MUNICIPIO, USER_AGENT } from "./config.js";
import { ErroDefinitivo } from "./erros.js";

const MAX_LINHAS = 1000;
const filtro = `{1<[Cód. Município]={"${MUNICIPIO.codigo}"}>}`;

const CONSULTA = {
  qInfo: { qType: "sigep-coletor" },
  qHyperCubeDef: {
    qDimensions: ["Ano", "Referência Imunobiológico", "Imunobiológico"].map((campo) => ({
      qDef: { qFieldDefs: [campo] },
    })),
    qMeasures: [
      `Sum(${filtro} Total_Vacina)`,
      `Sum(${filtro} [Qtd. População])`,
      `Date(Max(${filtro} [Ano/Mês]),'YYYY-MM')`,
      `Only(${filtro} [Município])`,
    ].map((expressao) => ({ qDef: { qDef: expressao } })),
    qSuppressZero: true,
    qInitialDataFetch: [{ qTop: 0, qLeft: 0, qWidth: 7, qHeight: MAX_LINHAS }],
  },
};

/** Consulta o motor do painel. Devolve { atualizadoEm, linhas }. */
export function consultar(painel, sessao, sinal) {
  return new Promise((resolver, rejeitar) => {
    const url = new URL(`/app/${painel.app}`, painel.origem);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("qlik-csrf-token", sessao.token);

    const ws = new WebSocket(url, {
      headers: { Cookie: sessao.cookie, "User-Agent": USER_AGENT },
      origin: painel.origem,
    });
    const pendentes = new Map();
    let ultimoId = 0;
    let terminou = false;

    const encerrar = (acao, valor) => {
      if (terminou) return;
      terminou = true;
      sinal?.removeEventListener("abort", abortar);
      ws.close();
      acao(valor);
    };
    const falhar = (erro) => encerrar(rejeitar, erro);
    const abortar = () => falhar(new Error("Tempo esgotado na consulta ao painel."));

    const chamar = (handle, method, params = []) =>
      new Promise((ok, erro) => {
        const id = ++ultimoId;
        pendentes.set(id, { ok, erro, method });
        ws.send(JSON.stringify({ jsonrpc: "2.0", id, handle, method, params }));
      });

    if (sinal?.aborted) return abortar();
    sinal?.addEventListener("abort", abortar);

    ws.on("error", falhar);
    ws.on("close", (codigo) => falhar(new Error(`O painel fechou a conexão (${codigo}).`)));
    ws.on("unexpected-response", (_req, resposta) => {
      const status = resposta.statusCode;
      const Tipo = status === 401 || status === 403 ? ErroDefinitivo : Error;
      falhar(new Tipo(`O painel recusou a consulta (${status}).`));
    });

    ws.on("message", (dados) => {
      let msg;
      try {
        msg = JSON.parse(dados);
      } catch {
        return falhar(new Error("O painel mandou uma resposta que não é JSON."));
      }
      if (msg.method === "OnAuthenticationInformation" && msg.params?.mustAuthenticate) {
        return falhar(new ErroDefinitivo("O painel passou a exigir login."));
      }
      const pendente = pendentes.get(msg.id);
      if (!pendente) return;
      pendentes.delete(msg.id);
      if (msg.error) {
        pendente.erro(new Error(`${pendente.method}: ${msg.error.message ?? msg.error.code}`));
      } else {
        pendente.ok(msg.result);
      }
    });

    ws.on("open", async () => {
      try {
        const doc = (await chamar(-1, "OpenDoc", [painel.app])).qReturn.qHandle;
        const app = (await chamar(doc, "GetAppLayout")).qLayout;
        const objeto = (await chamar(doc, "CreateSessionObject", [CONSULTA])).qReturn.qHandle;
        const cubo = (await chamar(objeto, "GetLayout")).qLayout.qHyperCube;
        if (cubo.qError) throw new Error("O painel não reconheceu a consulta.");
        const matriz = cubo.qDataPages[0]?.qMatrix ?? [];
        if (matriz.length !== cubo.qSize.qcy) {
          throw new Error(`Resposta incompleta: ${matriz.length} de ${cubo.qSize.qcy} linhas.`);
        }
        encerrar(resolver, {
          atualizadoEm: app.qLastReloadTime,
          linhas: matriz.map(([ano, codigo, nome, doses, populacao, mes, municipio]) => ({
            ano: Number(ano.qText),
            codigo: codigo.qText,
            nome: nome.qText,
            doses: doses.qNum,
            populacao: populacao.qNum,
            mes: mes.qText,
            municipio: municipio.qText,
          })),
        });
      } catch (erro) {
        falhar(erro);
      }
    });
  });
}
