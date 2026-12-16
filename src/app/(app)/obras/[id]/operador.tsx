"use client";

import { useActionState } from "react";

import { useEnvioSemReset } from "@/components/ui/envio-sem-reset";
import { Alerta, Botao, classeInput } from "@/components/ui/formulario";
import { formatarData, formatarDataHora } from "@/lib/date-br";
import {
  MAX_OBSERVACAO_OPERADOR,
  type PassagemDeOperador,
  type SituacaoOperador,
} from "@/modules/obras/operador";

import {
  assumirObra,
  liberarObra,
  type EstadoOperador,
} from "./operador-acoes";

/**
 * Bloco do operador na aba Resumo — onde a atribuição acontece.
 *
 * Não está no cadastro do contrato de propósito: quem assume é o próprio
 * operador, no momento em que pega a obra, e não um chefe no cadastro. Ver
 * `modules/obras/operador.ts` para o porquê.
 *
 * Aparece em toda obra. Quem não pode assumir (Operacional e Visualizador) vê o
 * operador e o histórico, sem os botões.
 */
export function BlocoOperador({
  obraId,
  situacao,
  operadorId,
  souEu,
  podeEditar,
  passagens,
}: {
  obraId: string;
  situacao: SituacaoOperador;
  /** Quem está com a obra agora; nulo quando ninguém assumiu. */
  operadorId: string | null;
  /** A obra está assumida por quem está olhando a tela. */
  souEu: boolean;
  podeEditar: boolean;
  passagens: PassagemDeOperador[];
}) {
  const [estado, aoEnviar, pendente] = useEnvioSemReset<EstadoOperador>(
    assumirObra,
    undefined,
  );
  const [estadoLiberar, acaoLiberar, liberando] = useActionState<
    EstadoOperador,
    FormData
  >(liberarObra, undefined);

  // São duas ações na mesma tela: vale a resposta mais recente. Sem isso, a
  // mensagem de "assumida" encobria a de "liberada".
  const mensagem =
    (estadoLiberar?.em ?? 0) > (estado?.em ?? 0) ? estadoLiberar : estado;

  return (
    <div className="flex flex-col gap-3">
      {mensagem?.erro && <Alerta tipo="erro">{mensagem.erro}</Alerta>}
      {mensagem?.sucesso && <Alerta tipo="sucesso">{mensagem.sucesso}</Alerta>}

      {situacao.assumida ? (
        <p className="text-sm">
          <strong>{situacao.nome}</strong> assumiu esta obra
          {situacao.desde && ` em ${formatarData(situacao.desde)}`}.
          {situacao.observacao && (
            <span className="mt-1 block whitespace-pre-line text-[var(--muted)]">
              {situacao.observacao}
            </span>
          )}
        </p>
      ) : (
        <p className="text-sm text-[var(--muted)]">
          Ninguém assumiu esta obra.
          {situacao.ehUltimoOperador && (
            <>
              {" "}
              Último operador: <strong>{situacao.nome}</strong>
              {situacao.liberadaEm && `, em ${formatarData(situacao.liberadaEm)}`}.
            </>
          )}
        </p>
      )}

      {podeEditar && souEu && situacao.assumida && (
        <div className="flex flex-col gap-3">
          <form onSubmit={aoEnviar} className="flex flex-col gap-2">
            <input type="hidden" name="obraId" value={obraId} />
            <input
              type="hidden"
              name="operadorVisto"
              value={operadorId ?? ""}
            />
            <label
              htmlFor="operadorObservacao"
              className="text-[11px] font-bold tracking-wide text-[var(--muted)] uppercase"
            >
              Observação
            </label>
            <textarea
              id="operadorObservacao"
              name="operadorObservacao"
              rows={2}
              maxLength={MAX_OBSERVACAO_OPERADOR}
              defaultValue={situacao.observacao ?? ""}
              placeholder="Aguardando foto da obra, relatório do engenheiro…"
              className={classeInput}
            />
            <div className="flex gap-2">
              <Botao type="submit" variante="secundario" disabled={pendente}>
                {pendente ? "Salvando…" : "Salvar observação"}
              </Botao>
            </div>
          </form>

          <form action={acaoLiberar}>
            <input type="hidden" name="obraId" value={obraId} />
            <Botao type="submit" variante="secundario" disabled={liberando}>
              {liberando ? "Liberando…" : "Liberar obra"}
            </Botao>
          </form>
        </div>
      )}

      {podeEditar && !(souEu && situacao.assumida) && (
        <form onSubmit={aoEnviar} className="flex flex-col gap-2">
          <input type="hidden" name="obraId" value={obraId} />
          <input
            type="hidden"
            name="operadorVisto"
            value={operadorId ?? ""}
          />
          <label
            htmlFor="operadorObservacao"
            className="text-[11px] font-bold tracking-wide text-[var(--muted)] uppercase"
          >
            Observação (opcional)
          </label>
          <textarea
            id="operadorObservacao"
            name="operadorObservacao"
            rows={2}
            maxLength={MAX_OBSERVACAO_OPERADOR}
            placeholder="Aguardando foto da obra, relatório do engenheiro…"
            className={classeInput}
          />
          <div>
            <Botao type="submit" variante="destaque" disabled={pendente}>
              {pendente
                ? "Assumindo…"
                : situacao.assumida
                  ? `Assumir no lugar de ${situacao.nome}`
                  : "Assumir esta obra"}
            </Botao>
          </div>
        </form>
      )}

      {passagens.length > 0 && (
        <div className="border-t border-[var(--border)] pt-3">
          <h3 className="text-[11px] font-bold tracking-wide text-[var(--muted)] uppercase">
            Histórico de operadores
          </h3>
          <ul className="mt-2 flex flex-col gap-1 text-[13px]">
            {passagens.map((p) => (
              <li key={p.de.toISOString()}>
                <strong>{p.nome}</strong>{" "}
                <span className="text-[var(--muted)]">
                  {p.ate
                    ? `de ${formatarDataHora(p.de)} até ${formatarDataHora(p.ate)}`
                    : `desde ${formatarDataHora(p.de)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
