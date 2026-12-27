import { createHash, timingSafeEqual } from "node:crypto";
import { coletar } from "../src/coletor.js";
import { lerDestino } from "../src/envio.js";

const resumo = (texto) => createHash("sha256").update(texto).digest();

function autorizado(req) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return false; // sem segredo configurado, a rota fica fechada
  return timingSafeEqual(resumo(req.headers.authorization ?? ""), resumo(`Bearer ${segredo}`));
}

/** Chamada pelo agendador da Vercel. Sem destino configurado, só devolve os dados. */
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!autorizado(req)) return res.status(401).json({ ok: false, erro: "Não autorizado." });
  if (req.method !== "GET") return res.status(405).json({ ok: false, erro: "Use GET." });
  try {
    const r = await coletar({ destino: lerDestino() });
    console.log(JSON.stringify({ ok: r.ok, enviado: r.enviado, erros: r.erros, avisos: r.avisos }));
    return res.status(r.ok ? 200 : 500).json(r);
  } catch (erro) {
    console.error(`Coleta falhou: ${erro.message}`);
    return res.status(500).json({ ok: false, enviado: false, erro: erro.message });
  }
}
