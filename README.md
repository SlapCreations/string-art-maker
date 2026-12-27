# String Art Maker

App web que transforma uma imagem numa peça de *string art* para impressão 3D: desenho multicor suspenso por cordas dentro de uma moldura, com base opcional.

Tudo corre no navegador. A imagem não sai do computador.

## Usar

1. Descarrega o repositório e abre `index.html` com duplo clique.
2. Carrega uma imagem e escolhe a moldura (losango, quadrado ou oval, até 250 × 250 mm).
3. Ajusta o desenho, as cores e as cordas, e descarrega o 3MF.

O 3MF está preparado para o Bambu Studio: Bambu Lab P2S, bico de 0,4 mm, camada de 0,20 mm, PLA, até 4 filamentos, sem suportes.

## Cordas

| Parâmetro | Valor inicial |
|---|---|
| Velocidade da 1.ª passagem | 10 mm/s |
| Fluxo | 130 % |
| Secção | 0,5 mm × 4 camadas |

Imprime primeiro `Exemplos/Teste_das_cordas.3mf`, que compara cinco fluxos, e usa na app o que ficar melhor. Não mudes a escala da peça no Bambu Studio.

## Ficheiros

- `index.html`, `app.js`: interface
- `imagem.js`, `cores.js`: recorte e redução de cores
- `motor.js`: geometria, verificação e escrita do 3MF
- `config.js`: perfil de impressão
- `lib/`: [JSZip](https://stuk.github.io/jszip/) (MIT/GPLv3) e [libtess.js](https://github.com/brendankenny/libtess.js) (SGI Free Software License B)
