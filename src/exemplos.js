import { hoje } from "./modelo.js";

// Cópia temporária para experimentar o balcão. Nunca é lida nem gravada no banco da loja.
export function exemplos() {
  const dia = deslocamento => {
    const data = new Date();
    data.setDate(data.getDate() + deslocamento);
    return hoje(data);
  };
  const clientes = [
    ["Marina Rocha", "4821"], ["Paulo Nunes", "5230"], ["Oficina São Pedro", "3154"],
    ["André Costa", "8079"], ["Bia Ribeiro", "2660"], ["Elisa Alves", "9376"],
  ].map(([nome, codigo], n) => ({ id: `c${n}`, nome, codigo, tel: `(00) 90000-000${n + 1}` }));
  const lanc = [
    [0, "compra", 210, -6, "Furadeira de impacto"],
    [0, "compra", 34.9, -3, "Jogo de brocas"],
    [0, "pag", 60, 0, "Pix"],
    [1, "compra", 59.5, -2, "Rolo de pintura e duas lixas"],
    [2, "compra", 368.75, -5, "Fios, tomadas e disjuntores"],
    [2, "pag", 120, -1, "Dinheiro"],
    [3, "compra", 42, -9, "Torneira de jardim"],
    [3, "pag", 42, 0, "Pix"],
    [4, "compra", 20, -1, "Dobradiças"],
    [4, "pag", 25, -1, "Dinheiro"],
    [5, "compra", 118.4, 0, "Tinta acrílica e fita crepe"],
  ].map(([cliente, tipo, valor, quando, desc], n) => ({
    id: `l${n}`, clienteId: `c${cliente}`, tipo, valor, desc, data: dia(quando),
  }));
  const prod = [
    ["Furadeira de impacto", "Ferramentas", 210], ["Jogo de brocas", "Ferramentas", 34.9],
    ["Tinta acrílica 3,6 L", "Pintura", 108.5], ["Fita crepe 24 mm", "Pintura", 9.9],
    ["Torneira de jardim", "Hidráulica", 42], ["Trena de 5 m", "Ferramentas", 29.9],
  ].map(([nome, cat, preco], n) => ({ id: `p${n}`, nome, cat, preco }));
  const promo = [
    { id: "r1", titulo: "Jogo de brocas", texto: "Kit com brocas para madeira, aço e concreto.", precoDe: 34.9, preco: 27.5, ate: dia(7) },
    { id: "r2", titulo: "Trena de 5 m", texto: "Trava manual e presilha de cinto.", precoDe: 29.9, preco: 24.9, ate: dia(2) },
    { id: "r3", titulo: "Tinta acrílica", texto: "Lata de 3,6 L, branco fosco.", precoDe: 108.5, preco: 94, ate: dia(-2) },
  ];
  return { clientes, lanc, prod, promo };
}
