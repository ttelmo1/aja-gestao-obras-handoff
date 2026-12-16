/**
 * Operador da obra — atribuição momentânea (requisitos.md 1.2).
 *
 * Desenho fechado com o gestor de engenharia do cliente em 09/09/2026, e a
 * regra que ele resume é esta: **não existe responsável fixo por obra**. São 15
 * a 20 contratos para três pessoas no setor, "quem tiver, dependendo da
 * urgência" trata, às vezes duas na mesma obra. Então o campo não é uma
 * atribuição feita por um chefe no cadastro do contrato: é o próprio operador
 * dizendo "esta é minha agora", na aba Resumo.
 *
 * Duas consequências que parecem detalhe e não são:
 *
 * 1. **Ao liberar, o nome permanece.** "Pode estar lá como último responsável
 *    que modificou." O campo é registro de quem cuidou por último, não fila de
 *    tarefas — some da lista de pendências, não do histórico.
 * 2. **Aparece em toda obra, com qualquer farol.** Até 15/12/2026 só aparecia em
 *    atenção ou crítico; a Fernanda pediu a opção em todas as obras.
 *
 * Quem assume é sempre o próprio usuário, e só Gestor e Administrador — a
 * permissão é `obra:editar`, conferida na action (15/12/2026).
 *
 * Ver docs/raw/apresentacao-diretoria.md e etapas-e-status.md (etapa 13).
 */

export type AtribuicaoOperador = {
  operadorId: string | null;
  operadorNome: string | null;
  operadorAssumidoEm: Date | null;
  operadorLiberadoEm: Date | null;
  operadorObservacao: string | null;
};

export type SituacaoOperador = {
  /** A obra está assumida por alguém agora. */
  assumida: boolean;
  /** Nome a exibir — de quem assumiu, ou do último operador. */
  nome: string | null;
  /** Desde quando está assumida; nulo quando ninguém assumiu. */
  desde: Date | null;
  /** Quando o último operador liberou; nulo quando nunca foi liberada. */
  liberadaEm: Date | null;
  observacao: string | null;
  /** `true` quando o nome é histórico, não atribuição viva. */
  ehUltimoOperador: boolean;
};

/**
 * Como a tela deve ler os quatro campos do banco.
 *
 * `operadorId` sem `operadorAssumidoEm` é o estado "liberada": o nome fica,
 * mas a obra está livre para quem quiser pegar.
 */
export function situacaoDoOperador(a: AtribuicaoOperador): SituacaoOperador {
  const assumida = a.operadorId !== null && a.operadorAssumidoEm !== null;
  return {
    assumida,
    nome: a.operadorNome,
    desde: assumida ? a.operadorAssumidoEm : null,
    liberadaEm: assumida ? null : a.operadorLiberadoEm,
    // Sem observação viva depois de liberada: a justificativa era daquela
    // atribuição ("aguardando foto"), e mantê-la na tela faria a obra parecer
    // presa a um motivo que já passou.
    observacao: assumida ? a.operadorObservacao : null,
    ehUltimoOperador: !assumida && a.operadorId !== null,
  };
}

/**
 * A obra mudou de mãos desde que a tela foi aberta?
 *
 * Assumir no lugar de outro é permitido, mas nunca sem saber: se o operador
 * que a pessoa viu não é mais o atual, a action recusa e pede para conferir.
 */
export function operadorMudou(
  atribuicao: AtribuicaoOperador,
  operadorVistoId: string | null,
): boolean {
  const atual = atribuicao.operadorAssumidoEm ? atribuicao.operadorId : null;
  return atual !== operadorVistoId;
}

/** Liberar é do próprio operador. */
export function podeLiberar(
  atribuicao: AtribuicaoOperador,
  usuarioId: string,
): boolean {
  return atribuicao.operadorId === usuarioId && atribuicao.operadorAssumidoEm !== null;
}

/** Limite da observação — é justificativa de uma linha, não relatório. */
export const MAX_OBSERVACAO_OPERADOR = 280;

/** Evento da auditoria, com o mínimo que a lista de operadores precisa. */
export type EventoDeOperador = {
  usuarioId: string | null;
  usuarioNome: string;
  criadoEm: Date;
  dadosDepois: unknown;
};

export type PassagemDeOperador = {
  nome: string;
  de: Date;
  /** Nulo enquanto a pessoa ainda está com a obra. */
  ate: Date | null;
};

/**
 * Quem já foi operador da obra, do mais recente para o mais antigo.
 *
 * Sai da trilha de auditoria, que grava toda atribuição desde 09/09/2026 — por
 * isso não há tabela própria, e as passagens antigas também aparecem. Os
 * eventos se distinguem pelos campos gravados: assumir (ou reescrever a
 * observação) grava `operador`; liberar grava só `operadorObservacao`.
 *
 * Recebe os eventos em ordem cronológica; os que não são de operador são
 * ignorados.
 */
export function passagensDeOperador(
  eventos: EventoDeOperador[],
): PassagemDeOperador[] {
  const passagens: PassagemDeOperador[] = [];
  let aberta: { usuarioId: string | null; passagem: PassagemDeOperador } | null =
    null;

  for (const e of eventos) {
    const dados = e.dadosDepois;
    if (!dados || typeof dados !== "object" || !("operadorObservacao" in dados)) {
      continue;
    }
    const assumiu = "operador" in dados;
    // Mesma pessoa, ainda com a obra: só reescreveu a observação.
    if (assumiu && aberta?.usuarioId === e.usuarioId) continue;

    if (aberta) aberta.passagem.ate = e.criadoEm;
    aberta = null;
    if (assumiu) {
      const passagem = { nome: e.usuarioNome, de: e.criadoEm, ate: null };
      passagens.push(passagem);
      aberta = { usuarioId: e.usuarioId, passagem };
    }
  }
  return passagens.reverse();
}
