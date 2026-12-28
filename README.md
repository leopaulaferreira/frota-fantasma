<div align="center">

<img src="frontend/public/assets/royale/clan-emblem.png" width="88" alt="Emblema da Frota Fantasma" />

# Frota Fantasma Analytics

### Gestão e acompanhamento do clã

**Acompanhe os decks da temporada, entenda as premiações da semana<br />e consulte o histórico de cada membro antes de decidir.**

Clash Royale · Frota Fantasma · **#RQJGC9GV**

[Recursos](#recursos) · [Telas do sistema](#telas-do-sistema) · [Premiações](#premiações) · [Guia de execução](docs/GUIA-DE-EXECUCAO.md)

</div>

---

## Sobre o projeto

O **Frota Fantasma Analytics** reúne resultados de guerras, doações, atividade
e histórico dos membros do clã **#RQJGC9GV**, no Clash Royale.
A liderança pode comparar desempenho, consultar critérios de promoção e
registrar avaliações e justificativas.

Promoções e expulsões dependem da decisão do líder. O sistema não executa
nenhuma dessas ações no jogo.

## Recursos

| Área | Como ajuda a liderança |
| --- | --- |
| **Visão geral** | Abra a lista de membros a partir de um indicador e acompanhe a evolução semanal de pontos, participação e doações. |
| **Membros e perfis** | Consulte guerras, atividade e anotações. No histórico de doações, confira a regularidade e filtre duas semanas zeradas para abrir a revisão. |
| **Guerras e Comparativo** | Consulte a corrida atual e os resultados oficiais. Compare pontos e decks nas últimas quatro guerras. |
| **Guerra da temporada** | Escolha a semana e o dia de batalha. Veja quem usou os quatro decks e em quais dias o uso ficou parcial ou zerado. |
| **Recomendações** | Confira candidatos a Ancião, compare jogadores durante a avaliação e filtre os membros a acompanhar por situação e motivo. |
| **Revisão semanal** | Selecione um critério, confira as evidências por membro e registre a decisão e a justificativa da liderança. |
| **Premiações** | Consulte o resultado de cada categoria e os números que explicam o reconhecimento da semana. |
| **Evolução da Ladder** | Acompanhe a trajetória de troféus de cada membro, compare ganhos no período e localize a captura usada no fechamento. |

## Telas do sistema

<sub>Capturas da interface desktop com nomes e dados fictícios. Clique em uma imagem para ver os detalhes em tamanho original.</sub>

### Visão geral

No **Resumo da semana**, a média de pontos abre a lista de membros ordenada por desempenho. O indicador de doações leva às contribuições observadas naquela semana.

[![Visão geral do clã com atalhos para elenco, médias, participação e doações](docs/screenshots/readme/overview.png)](docs/screenshots/readme/overview.png)

### Premiações

**Mestre da Guerra** destaca os pontos na guerra e **Guardião da Frota** usa o maior contador semanal de doações observado antes do reset. **Alma Imortal** acompanha a classificação da temporada a cada guerra encerrada. O título e o pódio são publicados após o resultado oficial do Coliseu. O vencedor também pode receber um prêmio semanal.

O **Fantasma Lendário** tem apuração independente e experimental. Neste exemplo, **Almirante** fechou com **11.200 troféus**, superou o recorde anterior de **11.000** em **200**, fez **2.600 medalhas** e usou os **16 decks**.

[![Quatro cartões de premiação com os vencedores e seus resultados. O de Almirante detalha recorde anterior, fechamento, superação, medalhas e decks](docs/screenshots/readme/awards.png)](docs/screenshots/readme/awards.png)

### Evolução da Ladder

Em **Consultar → Ver trajetória**, a classificação abre o gráfico no membro e na semana da disputa. Almirante começou o período com **10.500** e chegou ao pico de **11.320**. No gráfico, o cursor mostra o pico com data e hora, e o losango dourado identifica a captura de **11.200** usada na premiação.

O mesmo percurso explica dois números do painel. O ganho entre a primeira e a última leitura foi de **700 troféus**. Para o Fantasma Lendário, o fechamento superou o recorde pessoal anterior em **200 troféus**. A apuração exige pelo menos **1.600 medalhas** e **exatamente 16 decks**, além dos critérios de histórico e elegibilidade. [Regras e fechamento do Fantasma Lendário](docs/FANTASMA-LENDARIO.md).

[![Trajetória semanal de Almirante com ganho líquido de 700, pico de 11.320 sob o cursor e fechamento de 11.200 marcado no gráfico](docs/screenshots/readme/ladder.png)](docs/screenshots/readme/ladder.png)

### Guerra da temporada

O **Resumo semanal por membro** permite filtrar quem registrou de zero a três decks em pelo menos dois dias de batalha. Na captura, **Brisa** teve uma leitura de **0/4** na quinta e **2/4** na sexta. O sábado aparece como **Sem leitura** e fica fora da contagem. Os dias com leitura mostram o horário da captura.

[![Resumo semanal filtrado por uso parcial ou zero em dois ou mais dias, com decks, horário da última leitura e dias sem registro por membro](docs/screenshots/readme/war-season.png)](docs/screenshots/readme/war-season.png)

<details>
<summary><strong>Comparativo de guerras, candidatos a Ancião e perfil do membro</strong></summary>

### Comparativo de guerras

Veja em qual das últimas quatro guerras o desempenho mudou. Cada coluna mostra os pontos e os decks registrados naquela guerra.

[![Comparativo das quatro guerras com pontos, decks, média e situação dos membros](docs/screenshots/readme/war-comparison.png)](docs/screenshots/readme/war-comparison.png)

### Candidatos a Ancião

Filtre por prontidão e abra o resumo individual para identificar o critério que ainda precisa de acompanhamento.

[![Candidatos a Ancião com filtros de situação, contadores de prontidão e resumo por membro](docs/screenshots/readme/candidates.png)](docs/screenshots/readme/candidates.png)

### Perfil e evidências

O perfil reúne a participação, as doações e o histórico individual. Ao consultar um indicador, a liderança pode conferir quais guerras e registros entraram no cálculo.

[![Perfil de Maré Negra com indicadores de desempenho e acesso ao histórico](docs/screenshots/readme/player-profile.png)](docs/screenshots/readme/player-profile.png)

[![Evidências da média de pontos com origem, período e registros usados no cálculo](docs/screenshots/readme/metric-evidence.png)](docs/screenshots/readme/metric-evidence.png)

</details>

## Revisão semanal

Na **Revisão semanal**, escolha a semana e filtre por critério e andamento. Para investigar duas guerras abaixo da meta, por exemplo, confira os pontos de cada guerra na tabela e abra a avaliação do membro. A página indica a data das capturas usadas no recorte.

O líder pode registrar uma decisão: **manter, conversar, dispensar ou aguardar
justificativa**. Cada registro conserva motivo, autor e histórico; avaliações
podem ser reabertas quando surgir novo contexto.

Avisos de ausência e justificativas ficam associados ao membro.
A decisão registrada no painel não remove ninguém do jogo.

## Histórico de guerras e doações

**Guerras.** Médias recentes, últimas quatro guerras e
tendências ajudam a distinguir consistência de um resultado isolado.

**Doações.** As capturas já realizadas permanecem salvas.
A consulta de seis semanas se renova automaticamente; sair dessa janela não apaga
o histórico armazenado. Os contadores e as doações observadas têm suas limitações
explicadas no painel.

**Recomendações.** Critérios, pendências e evidências ajudam
a entender por que um membro aparece como candidato ou merece acompanhamento.

## Fontes e limitações dos dados

- **Fonte oficial como base:** os dados da Supercell têm prioridade.
- **Números com explicação:** consulte período, origem e limitações das métricas.
- **Lacunas visíveis:** informação desconhecida não vira zero nem certeza artificial.
- **Contexto preservado:** notas da liderança, avaliações e decisões guardam histórico.
- **Acesso por perfil:** liderança e consulta têm permissões distintas; notas privadas ficam restritas.
- **Histórico complementar:** importações manuais de CSV do RoyaleAPI, nos formatos suportados, passam por análise, identificação e confirmação. Conflitos não sobrescrevem dados oficiais.

O histórico cresce enquanto a aplicação coleta dados. Informações anteriores que
não foram capturadas não são recuperadas apenas com o passar do tempo.

## Instalação e operação

Configuração, instalação e comandos estão no **[Guia de execução](docs/GUIA-DE-EXECUCAO.md)**.

| Assunto | Documentação |
| --- | --- |
| Instalar e executar a aplicação | [Guia de execução](docs/GUIA-DE-EXECUCAO.md) |
| Comparar quatro guerras e participação | [Comparativo de guerras](docs/COMPARATIVO.md) |
| Entender indicadores e critérios | [Métricas e análises](docs/ANALYTICS.md) |
| Conhecer as telas e os fluxos | [Guia do painel](docs/FRONTEND.md) |
| Revisar membros ao fim da semana | [Revisão semanal](docs/WEEKLY-REVIEW.md) |
| Acompanhar o Fantasma Lendário | [Premiação experimental da Ladder](docs/FANTASMA-LENDARIO.md) |
| Importar arquivos históricos | [Importação RoyaleAPI](docs/ROYALEAPI-IMPORT.md) |
| Cuidar de acesso, backups e publicação | [Operação](docs/OPERATIONS.md) |

---

<sub>Projeto de fãs, não oficial e não endossado pela Supercell. As artes de Clash Royale são disponibilizadas pelo repositório RoyaleAPI; consulte os [créditos e condições de uso](frontend/public/assets/royale/NOTICE.md).</sub>
