/** Área do curso no certificado: define a foto da faixa lateral e o desenho de fundo. */
// Traços 24×24 dos ícones Tabler (licença MIT), exceto "mosquetao" e "tripe", desenhados para a Nexo Academy.
const ICON = {
  mosquetao: "M9 21c-2.8 0-4.5-1.9-4.5-4.5V8.2C4.5 5 6.9 2.8 10 2.8h3.2c3.5 0 6.3 2.5 6.3 5.7 0 1.3-.4 2.4-1.2 3.5l-4.2 6.7C13 20.3 11.3 21 9 21Z M9.3 18c-1.2 0-1.9-.8-1.9-2V8.5c0-1.6 1.1-2.8 2.7-2.8h3c1.9 0 3.5 1.2 3.5 2.8 0 .7-.2 1.3-.7 2l-4 6.3c-.6.9-1.4 1.2-2.6 1.2Z M15.3 11.2l2.6 1.5M12.3 15.9l2.6 1.6",
  tripe: "M12 3L4.5 17M12 3l7.5 14M12 3v8 M10 3h4M7.2 12h9.6 M10.8 11h2.4v2.2a1.2 1.2 0 0 1 -2.4 0z M6.5 19a5.5 2 0 1 0 11 0a5.5 2 0 1 0 -11 0",
  chama: "M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235",
  raio: "M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11",
  engrenagem: "M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065 M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0",
  guindaste: "M6 21h6 M9 21v-18l-6 6h18 M9 3l10 6 M17 9v4a2 2 0 1 1 -2 2",
  frasco: "M9 3l6 0 M10 9l4 0 M10 3v6l-4 11a.7 .7 0 0 0 .5 1h11a.7 .7 0 0 0 .5 -1l-4 -11v-6",
  coracao: "M19.5 13.572l-7.5 7.428l-2.896 -2.868m-6.117 -8.104a5 5 0 0 1 9.013 -3.022a5 5 0 1 1 7.5 6.572 M3 13h2l2 3l2 -6l1 3h3",
  socorro: "M8 8v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2 M4 10a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -8 M10 14h4 M12 12v4",
  escudo: "M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06 M15 19l2 2l4 -4",
  pessoas: "M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M3 19a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2 M16 3.13a4 4 0 0 1 0 7.75 M18 15.15a4 4 0 0 1 3 3.85a2 2 0 0 1 -2 2h-1",
  planta: "M2 9a10 10 0 1 0 20 0 M12 19a10 10 0 0 1 10 -10 M2 9a10 10 0 0 1 10 10 M12 4a9.7 9.7 0 0 1 2.99 7.5 M9.01 11.5a9.7 9.7 0 0 1 2.99 -7.5",
};

// A primeira regra que casar vale, por isso as mais específicas vêm antes.
const AREAS: [RegExp, photo: string, icon: keyof typeof ICON][] = [
  [/nr ?33|confinad|permissao de entrada|monitoramento atmosferico|emergencia e salvamento/, "confinado", "tripe"],
  [/nr ?35|altura|ancoragem|andaime|pemt|plataforma elevatoria|nocoes de resgate|equipes de emergencia|contra quedas/, "altura", "mosquetao"],
  [/primeiros socorros|atendimento (inicial|pre)|\baph\b|\bdea\b/, "defesa-civil", "socorro"],
  [/nr ?23\b|incendio|brigad|extintor|plano de emergencia|preparacao empresarial/, "incendio", "chama"],
  [/nr ?10\b|eletricidade|seguranca eletrica|sistema eletrico|bloqueio e etiquetagem|loto\b/, "eletricidade", "raio"],
  [/nr ?11\b|munck|guindaste|guindauto|empilhadeira|paleteira|ponte rolante|talha|rebocador|icamento|movimentacao|sinaleiro/, "cargas", "guindaste"],
  [/nr ?12\b|maquina|prensa|injetora|energias perigosas/, "maquinas", "engrenagem"],
  [/nr ?(09|9|13|19|20|34)\b|quimic|inflamave|combustive|explosiv|caldeira|unidades de processo|\bfds\b|a quente|solda/, "quimicos", "frasco"],
  [/nr ?(31|36)\b|rural|cipatr|agric|carnes/, "rural", "planta"],
  [/nr ?(0?7|17|24|32)\b|saude|ergonomi|psicossocia|assedio|sanitari/, "saude", "coracao"],
  [/defesa civil|desastre|evacuacao|abandono de area|abrigo|contingencia|humanitaria|eventos adversos|comunicacao de riscos|mapeamento|sinalizacao/, "defesa-civil", "escudo"],
  [/nr ?(0?5|38)\b|\bcipa\b|dialogo|integracao|lideranca|comportamental|limpeza urbana/, "equipe", "pessoas"],
];

export function certificateArea(title: string) {
  const t = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const [, photo, icon] = AREAS.find(([re]) => re.test(t)) ?? [null, "seguranca", "escudo" as const];
  return { photo, icon: ICON[icon] };
}
