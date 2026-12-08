/**
 * @file Testes dos adaptadores de tokenização (`public/js/adaptadores/`).
 *
 * Fidelidade à implementação de referência (RNF-04, RF-14): os ids de cada exemplo são os que a
 * referência devolve, gravados aqui uma vez, e nenhum teste chama a referência nem a rede. Os
 * vocabulários são lidos do disco, os da OpenAI de `node_modules`. A ida e volta dos bytes prova
 * a camada do ADR-5: os bytes de cada token, juntados, refazem o texto.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as o200kBase from "gpt-tokenizer/encoding/o200k_base";

import { criarAdaptadorOpenAI } from "../public/js/adaptadores/openai.js";
import { EXEMPLOS } from "../public/js/exemplos.js";
import { pedacosLegiveis } from "../public/js/pedacos.js";

/** @typedef {import("../public/js/adaptadores/openai.js").ModuloOpenAI} ModuloOpenAI */

// O módulo real tem o decodificador como membro privado na tipagem do pacote: o adaptador
// declara só a forma que usa, e o teste passa o módulo por ela.
const o200k = criarAdaptadorOpenAI(
  /** @type {ModuloOpenAI} */ (/** @type {unknown} */ (o200kBase)),
);

const UTF8 = new TextDecoder("utf-8", { fatal: true });

// Ids de referência do o200k_base, pelo `encode_ordinary` do `tiktoken` 0.14.0, para os textos
// de `public/js/exemplos.js`. Gerados com (os textos na ordem pt, en de cada exemplo):
//
//   node --input-type=module -e 'import { EXEMPLOS } from "./public/js/exemplos.js";
//     console.log(JSON.stringify(EXEMPLOS.flatMap((e) => [e.pt, e.en])))' > textos.json
//   uv run --no-project --python 3.13 --with tiktoken==0.14.0 python -c "import json, sys, \
//     tiktoken; enc = tiktoken.get_encoding('o200k_base'); print(json.dumps( \
//     [enc.encode_ordinary(t) for t in json.load(open(sys.argv[1], encoding='utf-8'))]))" \
//     textos.json
/** @type {Record<string, { pt: number[], en: number[] }>} */
const REFERENCIA_O200K = {
  email: {
    pt: [
      75561, 11, 52607, 0, 30579, 1096, 72, 261, 52153, 621, 23508, 319, 35592, 28344, 150167, 860,
      58504, 100168, 25, 261, 37844, 1033, 25636, 31690, 44254, 1209, 293, 7701, 220, 1055, 11, 261,
      83631, 334, 185797, 4626, 36554, 898, 54343, 17649, 16683, 220, 702, 71, 319, 293, 121497,
      19497, 1064, 53018, 863, 448, 73015, 13, 86311, 5653, 3030, 3465, 77940, 13290, 334, 26040,
      63254, 30, 129920, 1064, 9552, 100, 122,
    ],
    en: [
      12194, 52607, 0, 357, 28003, 290, 122281, 24159, 326, 2452, 3407, 6629, 316, 290, 12262, 25,
      290, 1577, 15222, 382, 1954, 5192, 402, 290, 220, 1055, 404, 11, 290, 30525, 9176, 382, 402,
      12453, 540, 220, 702, 261, 1021, 4213, 326, 290, 52287, 9946, 382, 18618, 13, 30456, 481,
      2304, 261, 1631, 2254, 581, 4952, 480, 30, 12287, 9552, 100, 122,
    ],
  },
  prompt: {
    pt: [
      54358, 1212, 1713, 7756, 1576, 661, 21782, 157016, 13, 102798, 261, 1643, 127429, 46979, 319,
      51774, 2873, 25, 350, 16, 8, 472, 110512, 162473, 11, 350, 17, 8, 472, 123132, 452, 293,
      16667, 621, 60518, 319, 293, 52108, 11, 350, 18, 8, 472, 82677, 661, 128745, 863, 92435, 13,
      7649, 124959, 6302, 4396, 33712, 11, 43294, 2873, 863, 96901, 319, 3671, 20420, 68, 14542,
      661, 3671, 83372, 898, 1643, 127429, 13,
    ],
    en: [
      3575, 553, 448, 29186, 484, 142501, 23277, 13, 5405, 290, 63989, 4895, 326, 622, 25, 350, 16,
      8, 290, 14678, 2452, 11, 350, 17, 8, 290, 13638, 483, 290, 152400, 1308, 326, 290, 30435, 11,
      350, 18, 8, 290, 5359, 3561, 2494, 13, 7649, 4022, 31926, 5571, 11, 5067, 306, 7725, 326, 621,
      625, 1520, 869, 6137, 484, 382, 625, 306, 290, 63989, 13,
    ],
  },
  codigo: {
    pt: [
      393, 57243, 64, 293, 42831, 1721, 452, 106093, 7408, 4330, 34369, 52296, 334, 220, 702, 78863,
      11, 220, 20, 4, 334, 106093, 26, 52296, 334, 220, 1434, 11, 220, 899, 115295, 2706, 98885,
      15519, 7, 39719, 3595, 11, 98885, 6728, 3544, 8, 405, 220, 1026, 149717, 314, 52164, 425,
      98885, 6728, 3544, 307, 220, 538, 350, 39719, 3595, 1424, 220, 1434, 8, 622, 149717, 425, 220,
      15, 13, 2843, 307, 220, 538, 350, 39719, 3595, 1424, 220, 702, 8, 622, 149717, 425, 220, 15,
      13, 4129, 307, 220, 622, 149717, 307, 92,
    ],
    en: [
      393, 165922, 290, 1721, 3911, 483, 261, 42072, 295, 11522, 34369, 1072, 220, 702, 4732, 11,
      220, 20, 4, 1277, 26, 1072, 220, 1434, 11, 220, 899, 4, 1277, 558, 2706, 1721, 7417, 176935,
      11, 7670, 7417, 8, 405, 220, 1026, 25746, 314, 17245, 425, 7670, 7417, 307, 220, 538, 350,
      22003, 1424, 220, 1434, 8, 622, 25746, 425, 220, 15, 13, 2843, 307, 220, 538, 350, 22003,
      1424, 220, 702, 8, 622, 25746, 425, 220, 15, 13, 4129, 307, 220, 622, 25746, 307, 92,
    ],
  },
  contrato: {
    pt: [
      1388, 449, 385, 3419, 220, 22, 25661, 25, 2317, 40890, 986, 13, 11452, 8054, 2331, 36192,
      48998, 49094, 142493, 4457, 44346, 32601, 104475, 9424, 42150, 1382, 58467, 334, 220, 1130,
      350, 371, 11405, 8, 19113, 13, 10467, 32905, 12776, 2426, 11612, 261, 1238, 1033, 694, 40890,
      986, 39639, 98544, 334, 7548, 182539, 11, 319, 472, 60169, 124740, 334, 120843, 15704, 3595,
      163016, 898, 2190, 449, 385, 3419, 220, 20, 25661, 95208, 986, 863, 63764, 1382, 220, 17, 350,
      2408, 276, 8, 11680, 13,
    ],
    en: [
      39809, 220, 22, 25, 12167, 3273, 13, 39604, 7362, 1340, 58400, 495, 15072, 7557, 220, 1130,
      350, 404, 25209, 8, 3376, 6, 6217, 7582, 8611, 13, 9705, 44923, 869, 316, 290, 64585, 3521,
      8712, 413, 9927, 402, 261, 440, 69383, 9571, 11, 326, 290, 98938, 41620, 920, 21806, 306,
      122467, 220, 20, 8712, 12760, 306, 9578, 395, 220, 17, 350, 38397, 8, 2101, 13,
    ],
  },
  conversa: {
    pt: [
      87878, 3671, 135639, 661, 7888, 109436, 27970, 293, 78064, 15539, 43754, 334, 20773, 163123,
      20834, 549, 569, 3819, 9495, 18977, 11, 10374, 661, 5658, 22210, 49418, 12975, 729, 5653,
      1669, 3180, 30, 1378, 2319, 863, 3975, 220, 1055, 1349, 11, 9923, 21527, 59239, 334, 434,
      3690, 26738,
    ],
    en: [
      70200, 357, 8535, 6423, 481, 25219, 634, 77378, 2418, 163123, 4275, 88466, 2105, 11, 1682,
      668, 316, 30051, 656, 326, 3644, 481, 261, 15104, 30, 17291, 413, 1354, 306, 1299, 220, 1055,
      1349, 11, 1327, 34631, 17418,
    ],
  },
  tutorial: {
    pt: [
      15115, 68135, 472, 9630, 21524, 621, 28626, 11, 57384, 293, 21801, 898, 33847, 146523, 319,
      35718, 293, 69016, 46979, 13, 16400, 99544, 293, 66018, 334, 176903, 11, 77086, 472, 28331,
      124242, 126570, 319, 103005, 261, 33847, 4596, 30486, 13, 1550, 74513, 1713, 41823, 334, 5961,
      44270, 11, 183717, 458, 7888, 5541, 44007, 261, 64443, 621, 10882, 178026, 860, 169981, 13,
    ],
    en: [
      1385, 5657, 290, 192962, 44543, 11, 2494, 290, 21801, 306, 290, 6577, 15610, 326, 2461, 290,
      6348, 4895, 13, 1225, 31523, 290, 12282, 1974, 11, 42404, 290, 3759, 34098, 326, 18518, 290,
      4596, 30486, 15610, 13, 1843, 481, 1921, 261, 14158, 2915, 11, 2371, 484, 481, 553, 2360, 290,
      10882, 3926, 12073, 306, 290, 169981, 13,
    ],
  },
};

describe("adaptador da OpenAI: o200k_base", () => {
  it("cobre os doze textos dos exemplos", () => {
    assert.deepEqual(
      Object.keys(REFERENCIA_O200K),
      EXEMPLOS.map((exemplo) => exemplo.id),
    );
  });

  for (const exemplo of EXEMPLOS) {
    for (const idioma of /** @type {const} */ (["pt", "en"])) {
      it(`${exemplo.id} (${idioma}): os mesmos ids do tiktoken`, () => {
        const { ids } = o200k.contar(exemplo[idioma]);

        assert.deepEqual(Array.from(ids), REFERENCIA_O200K[exemplo.id]?.[idioma]);
      });

      it(`${exemplo.id} (${idioma}): os bytes refazem o texto`, () => {
        const { ids, bytes, fronteiras } = o200k.contar(exemplo[idioma]);

        assert.equal(fronteiras.length, ids.length);
        assert.equal(fronteiras.at(-1), bytes.length);
        assert.equal(UTF8.decode(bytes), exemplo[idioma]);
        assert.equal(
          pedacosLegiveis(bytes, fronteiras)
            .map((pedaco) => pedaco.texto)
            .join(""),
          exemplo[idioma],
        );
      });
    }
  }

  it("o e-mail tem a contagem do desenho de referência e o 🧾 partido em três tokens", () => {
    const [pt, en] = [EXEMPLOS[0]?.pt ?? "", EXEMPLOS[0]?.en ?? ""].map((texto) => {
      const { bytes, fronteiras } = o200k.contar(texto);
      return { tokens: fronteiras.length, pedacos: pedacosLegiveis(bytes, fronteiras) };
    });

    assert.equal(pt?.tokens, 69);
    assert.equal(en?.tokens, 61);
    assert.deepEqual(pt?.pedacos.at(-1), { texto: " 🧾", tokens: 3, parcial: true });
  });

  it("a palavra partida de 'Como funciona': tr|abal|hando contra working", () => {
    /** @param {string} texto */
    const partes = (texto) => {
      const { bytes, fronteiras } = o200k.contar(texto);
      return pedacosLegiveis(bytes, fronteiras).map((pedaco) => pedaco.texto);
    };

    assert.deepEqual(partes("trabalhando"), ["tr", "abal", "hando"]);
    assert.deepEqual(partes("working"), ["working"]);
  });

  it("o nome de um token especial é contado como texto, sem o token especial", () => {
    const texto = "<|endoftext|> fim";
    const { ids, bytes } = o200k.contar(texto);

    // Referência: encode_ordinary do tiktoken. O <|endoftext|> do o200k_base é o id 199999.
    assert.deepEqual(Array.from(ids), [27, 91, 419, 1440, 919, 91, 29, 26206]);
    assert.ok(!ids.includes(199999));
    assert.equal(UTF8.decode(bytes), texto);
  });

  it("texto vazio: nenhum token", () => {
    const { ids, bytes, fronteiras } = o200k.contar("");

    assert.equal(ids.length, 0);
    assert.equal(bytes.length, 0);
    assert.equal(fronteiras.length, 0);
  });
});
