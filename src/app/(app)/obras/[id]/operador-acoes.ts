"use server";

import { revalidatePath } from "next/cache";

import { autorizar } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { origemDaRequisicao } from "@/lib/sessao";
import { AcaoAuditoria, registrar } from "@/modules/auditoria/registrar";
import {
  MAX_OBSERVACAO_OPERADOR,
  operadorMudou,
  podeLiberar,
  situacaoDoOperador,
} from "@/modules/obras/operador";

export type EstadoOperador =
  | { erro?: string; sucesso?: string; /** Quando respondeu, em ms. */ em: number }
  | undefined;

/**
 * Assumir e liberar a obra (requisitos.md 1.2).
 *
 * A permissão exigida é `obra:editar`, ou seja, Gestor e Administrador — regra
 * dada pela Fernanda em 15/12/2026. Antes bastava `obra:ver`.
 */
async function carregar(obraId: string) {
  return prisma.obra.findUnique({
    where: { id: obraId },
    select: {
      id: true,
      numeroContrato: true,
      operadorId: true,
      operadorAssumidoEm: true,
      operadorLiberadoEm: true,
      operadorObservacao: true,
      operador: { select: { nome: true } },
    },
  });
}

type ObraDoOperador = NonNullable<Awaited<ReturnType<typeof carregar>>>;

function atribuicaoDe(o: ObraDoOperador) {
  return {
    operadorId: o.operadorId,
    operadorNome: o.operador?.nome ?? null,
    operadorAssumidoEm: o.operadorAssumidoEm,
    operadorLiberadoEm: o.operadorLiberadoEm,
    operadorObservacao: o.operadorObservacao,
  };
}

export async function assumirObra(
  _estado: EstadoOperador,
  formData: FormData,
): Promise<EstadoOperador> {
  const permissao = await autorizar("obra", "editar");
  if (!permissao.ok) return { em: Date.now(), erro: permissao.erro };

  const obraId = String(formData.get("obraId") ?? "");
  const observacao = String(formData.get("operadorObservacao") ?? "").trim();
  if (observacao.length > MAX_OBSERVACAO_OPERADOR) {
    return {
      em: Date.now(),
      erro: `A observação passa de ${MAX_OBSERVACAO_OPERADOR} caracteres — é a justificativa de uma linha, não o relatório.`,
    };
  }

  const obra = await carregar(obraId);
  if (!obra) return { em: Date.now(), erro: "Obra não encontrada." };

  const atribuicao = atribuicaoDe(obra);
  const situacao = situacaoDoOperador(atribuicao);
  const operadorVisto = String(formData.get("operadorVisto") ?? "") || null;
  if (operadorMudou(atribuicao, operadorVisto)) {
    // Atualiza a tela junto com o aviso, para a pessoa decidir com o dado novo.
    revalidatePath(`/obras/${obraId}`);
    return {
      em: Date.now(),
      erro: situacao.assumida
        ? `${situacao.nome} assumiu esta obra depois que você abriu a tela. Confira antes de continuar.`
        : "O operador liberou esta obra depois que você abriu a tela. Confira antes de continuar.",
    };
  }

  const agora = new Date();
  const { ip } = await origemDaRequisicao();
  const jaEra = obra.operadorId === permissao.usuario.id && situacao.assumida;

  await prisma.$transaction(async (tx) => {
    await tx.obra.update({
      where: { id: obraId },
      data: {
        operadorId: permissao.usuario.id,
        // Reassumir não reinicia o relógio: "desde quando" é da atribuição,
        // não da última vez que a observação mudou.
        operadorAssumidoEm: jaEra ? obra.operadorAssumidoEm : agora,
        operadorLiberadoEm: null,
        operadorObservacao: observacao || null,
      },
    });
    await registrar(
      {
        ator: { id: permissao.usuario.id, nome: permissao.usuario.nome, ip },
        acao: AcaoAuditoria.ATUALIZAR,
        entidade: "Obra",
        entidadeId: obraId,
        obraId,
        descricao: jaEra
          ? `${permissao.usuario.nome} atualizou a observação da obra do contrato ${obra.numeroContrato}.`
          : `${permissao.usuario.nome} assumiu a obra do contrato ${obra.numeroContrato} como operador${
              situacao.assumida ? `, no lugar de ${situacao.nome}` : ""
            }.`,
        dadosAntes: {
          operador: situacao.nome,
          operadorObservacao: obra.operadorObservacao,
        },
        dadosDepois: {
          operador: permissao.usuario.nome,
          operadorObservacao: observacao || null,
        },
      },
      tx,
    );
  });

  revalidatePath("/obras");
  revalidatePath(`/obras/${obraId}`);
  return { em: Date.now(), sucesso: jaEra ? "Observação atualizada." : "Obra assumida." };
}

export async function liberarObra(
  _estado: EstadoOperador,
  formData: FormData,
): Promise<EstadoOperador> {
  const permissao = await autorizar("obra", "editar");
  if (!permissao.ok) return { em: Date.now(), erro: permissao.erro };

  const obraId = String(formData.get("obraId") ?? "");
  const obra = await carregar(obraId);
  if (!obra) return { em: Date.now(), erro: "Obra não encontrada." };

  if (!podeLiberar(atribuicaoDe(obra), permissao.usuario.id)) {
    return { em: Date.now(), erro: "Só quem assumiu a obra pode liberá-la." };
  }

  const { ip } = await origemDaRequisicao();
  await prisma.$transaction(async (tx) => {
    await tx.obra.update({
      where: { id: obraId },
      data: {
        // `operadorId` FICA: liberada, o nome continua como o último que
        // mexeu. É registro, não fila de tarefas.
        operadorAssumidoEm: null,
        operadorLiberadoEm: new Date(),
        operadorObservacao: null,
      },
    });
    await registrar(
      {
        ator: { id: permissao.usuario.id, nome: permissao.usuario.nome, ip },
        acao: AcaoAuditoria.ATUALIZAR,
        entidade: "Obra",
        entidadeId: obraId,
        obraId,
        descricao: `${permissao.usuario.nome} liberou a obra do contrato ${obra.numeroContrato}.`,
        dadosAntes: { operadorObservacao: obra.operadorObservacao },
        dadosDepois: { operadorObservacao: null },
      },
      tx,
    );
  });

  revalidatePath("/obras");
  revalidatePath(`/obras/${obraId}`);
  return { em: Date.now(), sucesso: "Obra liberada. Seu nome fica registrado como último operador." };
}
