import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pode } from "@/modules/auth/permissoes";
import {
  operadorMudou,
  passagensDeOperador,
  podeLiberar,
  situacaoDoOperador,
  type AtribuicaoOperador,
} from "@/modules/obras/operador";

const EU = "usuario-1";
const OUTRO = "usuario-2";

const livre: AtribuicaoOperador = {
  operadorId: null,
  operadorNome: null,
  operadorAssumidoEm: null,
  operadorLiberadoEm: null,
  operadorObservacao: null,
};

const assumidaPor = (id: string, nome: string): AtribuicaoOperador => ({
  operadorId: id,
  operadorNome: nome,
  operadorAssumidoEm: new Date("2026-09-05T12:00:00Z"),
  operadorLiberadoEm: null,
  operadorObservacao: "Aguardando foto.",
});

const liberadaPor = (id: string, nome: string): AtribuicaoOperador => ({
  operadorId: id,
  operadorNome: nome,
  operadorAssumidoEm: null,
  operadorLiberadoEm: new Date("2026-09-07T12:00:00Z"),
  operadorObservacao: "Aguardando foto.",
});

describe("situação do operador", () => {
  it("obra nunca assumida não tem nome nem histórico", () => {
    const s = situacaoDoOperador(livre);
    assert.equal(s.assumida, false);
    assert.equal(s.nome, null);
    assert.equal(s.ehUltimoOperador, false);
  });

  it("obra assumida mostra desde quando e a justificativa", () => {
    const s = situacaoDoOperador(assumidaPor(EU, "Ana"));
    assert.equal(s.assumida, true);
    assert.equal(s.nome, "Ana");
    assert.ok(s.desde);
    assert.equal(s.observacao, "Aguardando foto.");
  });

  // O pedido do cliente, em 09/09/2026: "pode estar lá como último
  // responsável que modificou". Liberar não apaga o nome.
  it("liberada, o nome fica como último operador", () => {
    const s = situacaoDoOperador(liberadaPor(EU, "Ana"));
    assert.equal(s.assumida, false);
    assert.equal(s.nome, "Ana");
    assert.equal(s.ehUltimoOperador, true);
    assert.ok(s.liberadaEm);
  });

  it("liberada, a observação não fica — a justificativa era daquela vez", () => {
    assert.equal(situacaoDoOperador(liberadaPor(EU, "Ana")).observacao, null);
  });
});

describe("operador mudou desde que a tela abriu", () => {
  it("obra livre ou liberada, vista como livre, pode ser assumida", () => {
    assert.equal(operadorMudou(livre, null), false);
    assert.equal(operadorMudou(liberadaPor(EU, "Ana"), null), false);
  });

  it("quem viu o operador atual pode assumir no lugar dele", () => {
    assert.equal(operadorMudou(assumidaPor(OUTRO, "Bruno"), OUTRO), false);
  });

  it("alguém assumiu ou liberou no meio do caminho: acusa", () => {
    assert.equal(operadorMudou(assumidaPor(OUTRO, "Bruno"), null), true);
    assert.equal(operadorMudou(liberadaPor(OUTRO, "Bruno"), OUTRO), true);
  });
});

describe("quem assume é Gestor ou Administrador", () => {
  it("a permissão obra:editar cobre só os dois perfis", () => {
    assert.equal(pode("ADMINISTRADOR", "obra", "editar"), true);
    assert.equal(pode("GESTOR", "obra", "editar"), true);
    assert.equal(pode("OPERACIONAL", "obra", "editar"), false);
    assert.equal(pode("VISUALIZADOR", "obra", "editar"), false);
  });
});

describe("histórico de operadores", () => {
  const dia = (d: number) => new Date(Date.UTC(2026, 9, d, 12));
  const assumiu = (id: string, nome: string, d: number) => ({
    usuarioId: id,
    usuarioNome: nome,
    criadoEm: dia(d),
    dadosDepois: { operador: nome, operadorObservacao: null },
  });
  const liberou = (id: string, nome: string, d: number) => ({
    usuarioId: id,
    usuarioNome: nome,
    criadoEm: dia(d),
    dadosDepois: { operadorObservacao: null },
  });

  it("a troca fecha a passagem anterior e abre a nova, a mais recente antes", () => {
    assert.deepEqual(
      passagensDeOperador([assumiu(EU, "Ana", 1), assumiu(OUTRO, "Bruno", 5)]),
      [
        { nome: "Bruno", de: dia(5), ate: null },
        { nome: "Ana", de: dia(1), ate: dia(5) },
      ],
    );
  });

  it("reescrever a observação não abre outra passagem", () => {
    assert.deepEqual(
      passagensDeOperador([assumiu(EU, "Ana", 1), assumiu(EU, "Ana", 2)]),
      [{ nome: "Ana", de: dia(1), ate: null }],
    );
  });

  it("liberar e reassumir são duas passagens da mesma pessoa", () => {
    assert.deepEqual(
      passagensDeOperador([
        assumiu(EU, "Ana", 1),
        liberou(EU, "Ana", 3),
        assumiu(EU, "Ana", 8),
      ]),
      [
        { nome: "Ana", de: dia(8), ate: null },
        { nome: "Ana", de: dia(1), ate: dia(3) },
      ],
    );
  });

  it("ignora as outras alterações da obra", () => {
    const edicao = { ...assumiu(EU, "Ana", 1), dadosDepois: { objeto: "X" } };
    const semDados = { ...edicao, dadosDepois: null };
    assert.deepEqual(passagensDeOperador([edicao, semDados]), []);
  });
});

describe("quem pode liberar", () => {
  it("só quem assumiu libera", () => {
    assert.equal(podeLiberar(assumidaPor(EU, "Ana"), EU), true);
    assert.equal(podeLiberar(assumidaPor(OUTRO, "Bruno"), EU), false);
  });

  it("obra já liberada não é liberada de novo", () => {
    assert.equal(podeLiberar(liberadaPor(EU, "Ana"), EU), false);
  });
});
