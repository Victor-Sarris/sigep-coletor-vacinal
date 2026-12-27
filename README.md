# Coletor de cobertura vacinal do SIGEP

Robô que consulta uma vez por dia o painel público [Cobertura Vacinal Infantil, Residência](https://infoms.saude.gov.br/extensions/SEIDIGI_DEMAS_VACINACAO_CALENDARIO_NACIONAL_COBERTURA_RESIDENCIA/index.html), do Ministério da Saúde. Ele busca as 19 vacinas de Floriano (PI, código 220390), confere os dados e entrega ao SIGEP.

> **Situação:** a consulta foi conferida no painel real em 27/12/2026, dentro do navegador. O robô completo passou nos testes contra um painel simulado, mas ainda precisa rodar contra o painel real. O SIGEP também ainda não tem a rota que recebe os dados.

## Testar no computador

Precisa do Node 20.12 ou mais novo e de internet no Brasil: um acesso feito de fora do país recebeu erro 403.

```bash
npm install
npm run ver
```

O comando mostra as tabelas do ano atual e do anterior. Ele **não envia nada**.

## Como funciona

1. Abre o painel como visitante anônimo e recebe a sessão.
2. Pede ao motor do painel (Qlik) as doses, a população-alvo e o mês de referência.
3. Confere tudo. Se um ano vier com vacina faltando, população zero ou município errado, esse ano não é enviado.
4. Calcula `doses ÷ população × 100` e envia ao SIGEP, se houver destino configurado.

Se o painel oscilar, são até 3 tentativas. Se ele recusar o acesso (401 ou 403), o robô para na primeira.

## Publicar na Vercel

1. Importe este repositório na Vercel.
2. Crie a variável `CRON_SECRET` com pelo menos 32 caracteres aleatórios.
3. Publique. O `vercel.json` já define a região de São Paulo e a execução diária às 09:30 UTC. No plano gratuito, ela pode ocorrer a qualquer momento entre 06:00 e 06:59 de Brasília.
4. Teste a rota:

```bash
curl -H "Authorization: Bearer SEU_CRON_SECRET" https://SEU-PROJETO.vercel.app/api/coletar
```

Sem `SIGEP_API_URL`, a rota só devolve os dados. Assim dá para saber se o painel aceita a Vercel antes de ligar o envio. Se vier 403, use o computador da Secretaria.

## Rodar em um computador da Secretaria

Preencha o `.env` a partir do `.env.example` e agende no Agendador de Tarefas do Windows:

- **Programa:** `node`
- **Argumentos:** `bin/coletar.js --enviar`
- **Iniciar em:** a pasta deste projeto

O código de saída é `0` quando tudo deu certo e `1` quando houve falha.

## Variáveis

| Variável | Uso |
| --- | --- |
| `SIGEP_API_URL` | Endereço completo da rota que recebe a coleta (https) |
| `SIGEP_API_TOKEN` | Token exclusivo do coletor |
| `CRON_SECRET` | Protege `/api/coletar` na Vercel |

Nunca coloque esses valores no código. O `.env` já está no `.gitignore`.

## O que o SIGEP precisa receber

`POST` com `Authorization: Bearer <SIGEP_API_TOKEN>` e este corpo:

```json
{
  "versao": 1,
  "municipio": { "codigo": "220390", "nome": "Floriano" },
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
```

A rota deve:

- gravar tudo em uma única transação e responder 2xx só depois disso;
- atualizar por `ano` + `codigo`, porque o mesmo pacote pode chegar duas vezes;
- nunca apagar um ano que não veio no pacote.

## Limites

- O painel não é uma API documentada e pode mudar sem aviso. Nesse caso, a coleta falha e o SIGEP fica com o último dado gravado.
- O robô não manda alerta de falha. O resultado aparece nos logs da Vercel ou no código de saída.
- Não use VPN ou proxy para contornar uma recusa do painel.

## Testes

```bash
npm test
```

Os testes não acessam a internet. A resposta de exemplo em `test/fixtures` foi tirada do painel em 27/12/2026 e só tem totais do município.
