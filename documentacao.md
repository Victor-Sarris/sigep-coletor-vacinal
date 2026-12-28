# API do Coletor de Cobertura Vacinal

Robô que busca a cobertura vacinal de Floriano (PI) no painel público do Ministério da Saúde, confere os dados e entrega ao SIGEP. Ele roda sozinho uma vez por dia na Vercel.

**Endereço:** `https://sigep-coletor-vacinal.vercel.app`

**Fonte:** [painel Cobertura Vacinal Infantil, Residência](https://infoms.saude.gov.br/extensions/SEIDIGI_DEMAS_VACINACAO_CALENDARIO_NACIONAL_COBERTURA_RESIDENCIA/index.html)

## Índice

- [Como funciona](#como-funciona)
- [Rota de coleta](#rota-de-coleta)
- [Resposta](#resposta)
- [Erros](#erros)
- [Entrega ao SIGEP](#entrega-ao-sigep)
- [Vacinas](#vacinas)
- [Regras de validação](#regras-de-validação)
- [Agendamento](#agendamento)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Rodar no computador](#rodar-no-computador)
- [Limites](#limites)

## Como funciona

1. Abre o painel como visitante anônimo.
2. Consulta doses, população-alvo e mês de referência de Floriano (código 220390).
3. Valida os dados do ano mais recente e do anterior.
4. Calcula `doses ÷ população × 100`.
5. Envia o resultado ao SIGEP.

## Rota de coleta

### `GET /api/coletar`

Faz uma coleta na hora. É a mesma rota que o agendamento chama todo dia.

| Cabeçalho | Obrigatório | Valor |
|---|---|---|
| `Authorization` | Sim | `Bearer <CRON_SECRET>` |

Não recebe parâmetros nem corpo.

```bash
curl -H "Authorization: Bearer SEU_CRON_SECRET" \
  https://sigep-coletor-vacinal.vercel.app/api/coletar
```

No PowerShell, use `curl.exe` e escreva tudo em uma linha.

A chamada **grava no SIGEP** quando `SIGEP_API_URL` e `SIGEP_API_TOKEN` estão configurados. Sem as duas variáveis, ela só devolve os dados. Repetir a chamada não duplica registros.

A resposta pode demorar cerca de um minuto quando o SIGEP está parado. O limite é de 5 minutos.

## Resposta

Exemplo com uma vacina. A resposta real traz 19 por ano:

```json
{
  "ok": true,
  "enviado": true,
  "erros": [],
  "avisos": [],
  "pacote": {
    "versao": 1,
    "municipio": {
      "codigo": "220390",
      "nome": "Floriano"
    },
    "painel_atualizado_em": "2026-12-27T07:50:39.323Z",
    "coletado_em": "2026-12-27T09:30:00.000Z",
    "lotes": [
      {
        "ano": 2026,
        "mes_referencia": "2026-10",
        "vacinas": [
          {
            "codigo": "BCG",
            "nome": "BCG",
            "doses": 647,
            "populacao": 695,
            "cobertura_percentual": 93.09,
            "meta": 90
          }
        ]
      }
    ]
  }
}
```

| Campo | Significado |
|---|---|
| `ok` | `true` quando todos os anos passaram na validação |
| `enviado` | `true` quando o SIGEP confirmou o recebimento |
| `erros` | Problemas que deixaram um ano de fora |
| `avisos` | Alertas que não impedem o envio |
| `pacote.versao` | Versão do formato |
| `pacote.municipio` | Código IBGE e nome |
| `pacote.painel_atualizado_em` | Quando o Ministério atualizou o painel (UTC) |
| `pacote.coletado_em` | Quando o robô fez a coleta (UTC) |
| `lotes[].ano` | Ano dos dados |
| `lotes[].mes_referencia` | Último mês com dados (`AAAA-MM`) |
| `vacinas[].codigo` e `nome` | Identificação da vacina no painel |
| `vacinas[].doses` | Doses aplicadas, acumuladas no ano |
| `vacinas[].populacao` | População-alvo, acumulada no ano |
| `vacinas[].cobertura_percentual` | Cobertura com duas casas decimais |
| `vacinas[].meta` | Meta em percentual |

## Erros

| Código | Quando acontece | Corpo |
|---|---|---|
| `200` | Tudo certo | Resposta completa |
| `401` | `CRON_SECRET` errado, ausente ou não configurado | `{"ok": false, "erro": "Não autorizado."}` |
| `405` | Método diferente de `GET` | `{"ok": false, "erro": "Use GET."}` |
| `500` | Um ano foi recusado na validação | Resposta completa, com `ok: false` e os motivos em `erros` |
| `500` | A coleta ou o envio falhou | `{"ok": false, "enviado": false, "erro": "..."}` |

Se só um ano for recusado, o outro é enviado normalmente. Por isso, um `500` pode vir com `enviado: true`.

**Mensagens mais comuns**

| Mensagem | O que fazer |
|---|---|
| `O painel recusou o acesso (403)...` | O Ministério bloqueou o endereço. Rode o robô em um computador no Brasil |
| `O painel passou a exigir login.` | O painel mudou e o robô precisa ser adaptado |
| `O painel não reconheceu a consulta.` | Os campos do painel mudaram e a consulta precisa ser revista |
| `Configure SIGEP_API_URL e SIGEP_API_TOKEN juntos.` | Só uma das duas variáveis foi cadastrada |
| `O SIGEP respondeu 401.` | `SIGEP_API_TOKEN` e o `COLETOR_TOKEN` do backend estão diferentes |
| `O SIGEP respondeu 400.` | O backend recusou o pacote. Veja o motivo nos logs do Render |
| `O SIGEP respondeu 500.` | Erro no backend. Veja os logs do Render |

## Entrega ao SIGEP

O robô envia o conteúdo de `pacote` para o endereço de `SIGEP_API_URL`:

```
POST /api/coberturavacinal/coleta/
Authorization: Bearer <SIGEP_API_TOKEN>
Content-Type: application/json
```

| Resposta do SIGEP | O que o robô faz |
|---|---|
| `2xx` | Marca `enviado: true` |
| `4xx` | Para na hora e informa o erro |
| `5xx` ou sem resposta | Espera 5 segundos e tenta mais uma vez |

O SIGEP valida o pacote de novo, calcula o percentual e grava tudo em uma transação. O resultado aparece em `GET https://api-data-backend.onrender.com/api/coberturavacinal/`.

## Vacinas

| Código | Vacina | Faixa | Meta |
|---|---|---|---|
| `BCG` | BCG | Ao nascer | 90% |
| `HB_30` | Hepatite B (<= 30 dias) | Ao nascer | 95% |
| `VFA` | Febre Amarela | Menores de 1 ano | 95% |
| `POLIO` | Poliomielite | Menores de 1 ano | 95% |
| `PNEUMO` | Pneumocócica Conjugada | Menores de 1 ano | 95% |
| `MENINGO` | Meningocócica Conjugada | Menores de 1 ano | 95% |
| `PENTA` | Penta (DTP/HepB/Hib) | Menores de 1 ano | 95% |
| `ROTA` | Rotavírus | Menores de 1 ano | 90% |
| `HAINF` | Hepatite A Infantil | 1 ano | 95% |
| `DTP_1REF` | DTP (1° Reforço) | 1 ano | 95% |
| `TRIPLICE_D1` | Tríplice Viral - 1° Dose | 1 ano | 95% |
| `TRIPLICE_D2` | Tríplice Viral - 2° Dose | 1 ano | 95% |
| `PNEUMO_1REF` | Pneumocócica Conjugada (1° Reforço) | 1 ano | 95% |
| `POLIO_1REF` | Poliomielite (1° Reforço) | 1 ano | 95% |
| `VARICELA` | Varicela | 1 ano | 95% |
| `MENINGO_1REF` | Meningocócica Conjugada (1° Reforço) | 1 ano | 95% |
| `DTP_2REF` | DTP (2° Reforço) | 4 anos | 95% |
| `VARICELA_D2` | Varicela - 2° dose | 4 anos | 95% |
| `VFA_1REF` | Febre Amarela (Reforço) | 4 anos | 95% |

O painel também tem 7 códigos sem cartão próprio, que o robô ignora: `HB_1`, `HB_2`, `PNEUMO_10`, `PNEUMO_10_1REF`, `PNEUMO_20`, `PNEUMO_20_1REF`, `POLIO_2REF`.

## Regras de validação

Um ano só é enviado quando:

- as 19 vacinas vieram, sem repetição;
- todas são do município 220390;
- as doses são um número inteiro e a população é maior que zero;
- o mês de referência é do próprio ano e igual em todas as vacinas.

Cobertura acima de 100% é aceita, porque a população-alvo é uma estimativa.

O robô só **avisa**, sem bloquear, quando aparece uma vacina nova no painel ou quando o painel passa mais de 3 dias sem atualizar.

## Agendamento

O `vercel.json` agenda a coleta para 09:30 UTC, na região de São Paulo (`gru1`). No plano gratuito da Vercel, ela acontece em algum momento entre 06:00 e 06:59 no horário de Brasília.

Se o painel oscilar, são até 3 tentativas. Uma recusa de acesso (`401` ou `403`) não é repetida.

## Variáveis de ambiente

| Variável | Uso |
|---|---|
| `CRON_SECRET` | Protege `/api/coletar`. Sem ela, a rota recusa todas as chamadas |
| `SIGEP_API_URL` | `https://api-data-backend.onrender.com/api/coberturavacinal/coleta/` |
| `SIGEP_API_TOKEN` | O mesmo valor de `COLETOR_TOKEN` no backend |

Use senhas aleatórias com pelo menos 32 caracteres e nunca as coloque no código. Depois de mudar uma variável na Vercel, publique o projeto de novo.

## Rodar no computador

Precisa do Node 20.12 ou mais novo.

```bash
npm install
npm run ver      # consulta e mostra as tabelas, sem enviar
npm run enviar   # consulta e envia ao SIGEP
npm test         # testes, sem acessar a internet
```

Para enviar, copie o `.env.example` como `.env` e preencha `SIGEP_API_URL` e `SIGEP_API_TOKEN`. O comando termina com código `0` quando deu certo e `1` quando houve falha.

## Limites

- O painel do Ministério não é uma API oficial e pode mudar sem aviso. Se isso acontecer, a coleta falha e o SIGEP continua com o último dado gravado.
- O robô não envia alerta de falha. Confira os logs da Vercel.
- Os dados são totais do município. Nenhum dado de paciente passa por aqui.
- Não use VPN ou proxy para contornar uma recusa do painel.
