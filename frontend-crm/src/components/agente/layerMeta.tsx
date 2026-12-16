/**
 * Mapa único das secções da área do Agente: nome curto, ícone e número da camada.
 *
 * Existe para que o mesmo glifo signifique sempre a mesma camada — na barra de
 * navegação e no cabeçalho dessa camada no Resumo. Um ícone que aparece em dois
 * sítios com significados diferentes deixa de ser atalho e passa a decoração.
 *
 * Antes daqui, a ordem das camadas era dada por `①`–`⑧` escritos dentro do texto
 * do rótulo. O IBM Plex Sans não traz esses glifos (U+2460–2467): o Windows caía
 * para a Segoe UI Symbol, com outro peso e outra linha de base, e o algarismo
 * dentro do anel ficava com ~6px numa barra de 12px. O número não desapareceu —
 * passou a aparecer por extenso onde há espaço para o ler (`Camada 3 de 8` no
 * cabeçalho do painel, `Camada 3 — Pipeline` nos títulos do Resumo).
 */
import {
  BookOpen,
  CalendarClock,
  Filter,
  Fingerprint,
  Kanban,
  LayoutGrid,
  Presentation,
  Route,
  Smartphone,
  Tag,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Uma secção da área do Agente — cada uma vive em `/ai-profile/<slug>`. */
export type PanelId =
  | 'overview' | 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6'
  | 'fluxo' | 'followup' | 'conexao';

interface LayerMeta {
  /** Nome na barra de navegação. Curto: o título completo vive no painel. */
  navLabel: string;
  /** O ícone da secção. */
  Icon: LucideIcon;
  /** Número da camada. As secções que não são camada (Resumo, Conexão) não têm. */
  layer?: number;
}

/** Quantas camadas o agente tem, para o `Camada N de 8` do cabeçalho. */
export const TOTAL_LAYERS = 8;

/**
 * Cada ícone sai do vocabulário do próprio produto, não de uma biblioteca de
 * símbolos genéricos: funil porque a Camada 2 são os "Filtros 1–3", Kanban
 * porque a Camada 3 configura mesmo as colunas do Kanban, rota porque a Camada 7
 * é o caminho p0 → p5.
 */
export const LAYER_META: Record<PanelId, LayerMeta> = {
  overview: { navLabel: 'Resumo',         Icon: LayoutGrid },
  c1:       { navLabel: 'Identidade',     Icon: Fingerprint,   layer: 1 },
  c2:       { navLabel: 'Qualificação',   Icon: Filter,        layer: 2 },
  c3:       { navLabel: 'Pipeline',       Icon: Kanban,        layer: 3 },
  c4:       { navLabel: 'Conhecimento',   Icon: BookOpen,      layer: 4 },
  c5:       { navLabel: 'Apresentação',   Icon: Presentation,  layer: 5 },
  c6:       { navLabel: 'Oferta',         Icon: Tag,           layer: 6 },
  fluxo:    { navLabel: 'Fluxo de Venda', Icon: Route,         layer: 7 },
  followup: { navLabel: 'Follow-up',      Icon: CalendarClock, layer: 8 },
  conexao:  { navLabel: 'Conexão',        Icon: Smartphone },
};

/**
 * O ícone de uma secção. `aria-hidden` sempre: o rótulo ao lado já diz o nome,
 * e um leitor de ecrã a anunciar os dois leria tudo a dobrar.
 *
 * O traço acompanha o peso do texto ao lado — mais grosso no item ativo da
 * barra, para o estado não depender só da cor.
 */
export function LayerIcon({ panel, size = 15, active = false, muted = false }: {
  panel: PanelId;
  size?: number;
  active?: boolean;
  /** Para o cabeçalho de secção, onde o ícone é marca e o título é a voz. */
  muted?: boolean;
}) {
  const { Icon } = LAYER_META[panel];
  return (
    <Icon
      size={size}
      strokeWidth={active ? 2 : 1.75}
      aria-hidden="true"
      style={{ flexShrink: 0, color: muted ? 'var(--o-sub)' : undefined }}
    />
  );
}

/** `Camada 3 de 8` para o cabeçalho do painel; nada nas secções sem número. */
export function layerEyebrow(panel: PanelId): string | undefined {
  const { layer } = LAYER_META[panel];
  return layer ? `Camada ${layer} de ${TOTAL_LAYERS}` : undefined;
}
