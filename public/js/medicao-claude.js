/**
 * @file A medição do Claude nos textos dos exemplos (RF-07 e ADR-6 a ADR-8 da spec 003).
 *
 * Gerado por `scripts/medir-claude.mjs`: não edite à mão. Cada texto dos exemplos foi contado
 * pela API da Anthropic (`POST /v1/messages/count_tokens`), com o modelo de cada geração, e da
 * contagem foi descontada a moldura, os tokens que a API soma a toda mensagem (a contagem do texto
 * `a`, menos 1). O fator de cada idioma é a soma dos tokens do Claude nos seis textos dividida
 * pela soma dos tokens do o200k_base nos mesmos textos. A margem é o maior erro relativo de uma
 * validação "deixa um de fora" (cada texto estimado com o fator dos outros cinco do mesmo
 * idioma, nas duas gerações), em pontos percentuais, arredondado para cima. O hash de cada texto
 * prende a medição a ele: mudar um exemplo pede medir de novo.
 */

// @ts-check

/** @type {import("./claude.js").MedicaoDoClaude} */
export const MEDICAO_CLAUDE = Object.freeze({
  data: "2026-12-08",
  geracoes: [
    {
      id: "nova",
      nome: "Claude 4.7 em diante",
      modelo: "claude-opus-5-5",
      moldura: 8,
      contagens: {
        email: {
          pt: 121,
          en: 92,
        },
        prompt: {
          pt: 117,
          en: 89,
        },
        codigo: {
          pt: 140,
          en: 120,
        },
        contrato: {
          pt: 135,
          en: 99,
        },
        conversa: {
          pt: 80,
          en: 60,
        },
        tutorial: {
          pt: 112,
          en: 77,
        },
      },
      fator: {
        pt: 1.6706,
        en: 1.4632,
      },
    },
    {
      id: "antiga",
      nome: "Claude até 4.6",
      modelo: "claude-sonnet-4-6",
      moldura: 7,
      contagens: {
        email: {
          pt: 90,
          en: 65,
        },
        prompt: {
          pt: 96,
          en: 66,
        },
        codigo: {
          pt: 115,
          en: 97,
        },
        contrato: {
          pt: 109,
          en: 72,
        },
        conversa: {
          pt: 68,
          en: 47,
        },
        tutorial: {
          pt: 79,
          en: 58,
        },
      },
      fator: {
        pt: 1.3199,
        en: 1.1035,
      },
    },
  ],
  margem: 15,
  hashes: {
    email: {
      pt: "f904a546ff364a0dbe6af70ec40ae17ec0dd3cdd5c2e2e8c74edd5fdca7e7e8a",
      en: "a9ef341c377bca44e05265cb92e69b523ed0aea9bca6925b692bac474c98dbef",
    },
    prompt: {
      pt: "1d7e19ee6fa0612ceac13b9e7d68c36371277bfaf16c2ddb697d6329ca6df2b0",
      en: "a57ec2b0bb77eef404215bd4666bade4eef103f193e9c9c7736933ff40eea830",
    },
    codigo: {
      pt: "2b8f3ce85a7f36d443202a0d467dc661c199f99164c81340c9c09778345bda65",
      en: "b7d5a9f9661e44dfdbddf51cba1749f34060021f9edf3362b2100de021147b8e",
    },
    contrato: {
      pt: "0a45b6f0bd23179bdf48ee0c945e1973abbb88a60b2188b88103ce7e326f977f",
      en: "e3a6005f74a0a789c141af3423b105ecf81a88a84e7570084ad0802e8880d9a1",
    },
    conversa: {
      pt: "03107f2470ec022531cedeb339476d9d1514b9ed52e28a5d2e55767044380953",
      en: "f6a869fa8e7e4a2fe8a3d266a398a61375e0444c218892924f30fd66ac7ea88e",
    },
    tutorial: {
      pt: "0572e70303858e8e8947f3cc632beef1d43870d68e052ca514f37e4e4c5fcd7c",
      en: "b639e67961b1f98d544d2ac5900e0b3d38c6b8d93f074ae82229ad696e1b63dc",
    },
  },
});
