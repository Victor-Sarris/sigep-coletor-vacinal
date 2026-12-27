import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

export const exemplo = () =>
  JSON.parse(readFileSync(new URL("./fixtures/painel-2026-12-27.json", import.meta.url)));

export const comoObjetos = (linhas) =>
  linhas.map(([ano, codigo, nome, doses, populacao, mes, municipio]) => ({
    ano: Number(ano), codigo, nome, doses, populacao, mes, municipio,
  }));

export const AGORA = new Date("2026-12-27T09:30:00Z");

/** Imita o painel: redireciona com ticket, dá cookie e token, e exige os dois na consulta. */
export async function painelFalso({ recusar = false, quedas = 0, externo = false } = {}) {
  const visto = { paginas: 0, consultas: [] };
  const servidor = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/painel") {
      if (!url.searchParams.has("qlikTicket")) {
        visto.paginas++;
        if (recusar) return res.writeHead(403).end();
        if (visto.paginas <= quedas) return res.writeHead(503).end();
        const para = externo ? "http://example.com/" : "/painel?qlikTicket=abc";
        return res.writeHead(302, { Location: para }).end();
      }
      return res.writeHead(200, { "Set-Cookie": "Sessao=s1; Path=/; HttpOnly" }).end("ok");
    }
    if (url.pathname === "/qps/csrftoken") {
      const certo =
        req.headers.cookie === "Sessao=s1" &&
        url.searchParams.get("xrfkey") === req.headers["x-qlik-xrfkey"] &&
        req.headers["x-qlik-xrfkey"].length === 16;
      return res.writeHead(certo ? 204 : 400, certo ? { "qlik-csrf-token": "t1" } : {}).end();
    }
    res.writeHead(404).end();
  });
  const wss = new WebSocketServer({ noServer: true });
  servidor.on("upgrade", (req, socket, head) => {
    const token = new URL(req.url, "http://x").searchParams.get("qlik-csrf-token");
    if (req.headers.cookie !== "Sessao=s1" || token !== "t1") {
      return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.send(JSON.stringify({ method: "OnConnected", params: { qSessionState: "SESSION_CREATED" } }));
      ws.on("message", (dados) => {
        const { id, method, params } = JSON.parse(dados);
        const { atualizadoEm, linhas } = exemplo();
        const resposta = {
          OpenDoc: () => ({ qReturn: { qHandle: 1 } }),
          GetAppLayout: () => ({ qLayout: { qLastReloadTime: atualizadoEm } }),
          CreateSessionObject: () => (visto.consultas.push(params[0]), { qReturn: { qHandle: 2 } }),
          GetLayout: () => ({
            qLayout: {
              qHyperCube: {
                qSize: { qcx: 7, qcy: linhas.length },
                qDataPages: [
                  {
                    qMatrix: linhas.map((l) =>
                      l.map((v) => ({ qText: String(v), qNum: typeof v === "number" ? v : "NaN" })),
                    ),
                  },
                ],
              },
            },
          }),
        }[method]();
        ws.send(JSON.stringify({ jsonrpc: "2.0", id, result: resposta }));
      });
    });
  });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  return {
    visto,
    painel: { origem: `http://127.0.0.1:${servidor.address().port}`, pagina: "/painel", app: "app" },
    fechar: () => {
      for (const c of wss.clients) c.terminate();
      servidor.closeAllConnections();
      servidor.close();
    },
  };
}

/** Imita a rota do SIGEP, respondendo os status na ordem dada. */
export async function sigepFalso(...status) {
  const recebidos = [];
  const servidor = createServer(async (req, res) => {
    let corpo = "";
    for await (const parte of req) corpo += parte;
    recebidos.push({ autorizacao: req.headers.authorization, corpo: JSON.parse(corpo) });
    res.writeHead(status[Math.min(recebidos.length, status.length) - 1]).end();
  });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  return {
    recebidos,
    destino: { url: new URL(`http://127.0.0.1:${servidor.address().port}/coleta/`), token: "segredo" },
    fechar: () => (servidor.closeAllConnections(), servidor.close()),
  };
}
