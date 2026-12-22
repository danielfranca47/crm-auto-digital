/**
 * Mapa único dos tipos de bloco da Camada 7 (Fluxo de Venda): ícone, cor e
 * descrição de cada um.
 *
 * É o irmão do `layerMeta.tsx` — mesma forma, mesma razão de existir. Ali o mapa
 * garante que o mesmo glifo significa sempre a mesma camada; aqui garante que
 * significa sempre o mesmo tipo de bloco, na grelha de escolha, no cabeçalho do
 * gatilho e na linha da fase.
 *
 * Antes daqui, cada ícone era um emoji escrito no texto, entre 14 e 20px. Um
 * emoji não é desenhado pela aplicação: quem o desenha é o sistema operativo, e
 * o mesmo bloco não se parecia no Windows, no Mac e no telemóvel. Nenhum token
 * do Orion lhe tocava — nem cor, nem traço — apesar de o bloco já ter uma cor
 * própria, usada na moldura, no selo e na linha vertical do grupo. O ícone era a
 * única peça do card que não a conseguia vestir; agora veste.
 *
 * Cada ícone sai do vocabulário do próprio produto, não de uma biblioteca de
 * símbolos genéricos: um balão com aspas porque o `kw_trigger` procura uma
 * palavra dita pelo lead, um caminho que se divide porque a `condicao` divide o fluxo em
 * caminhos nomeados, um clipe porque o bloco de mídia envia um ficheiro de
 * qualquer tipo — não só áudio, como a nota musical de antes dava a entender.
 */
import {
  ArrowRightToLine,
  AudioLines,
  Brain,
  CirclePlay,
  Compass,
  Film,
  FileText,
  Hourglass,
  Link2,
  MessageSquare,
  MessageSquareDashed,
  MessageSquareQuote,
  Paperclip,
  Split,
  Webhook,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SalesFlowBlockTypeId } from '@/types/agente';

interface BlockMeta {
  /** O ícone do tipo de bloco. */
  Icon: LucideIcon;
  /** Cor da categoria: gatilho (âmbar), ação, lógica. Veste moldura, selo e traço. */
  color: string;
  /** Uma linha a dizer o que o bloco faz, no card de escolha de tipo. */
  desc: string;
}

export const BLOCK_META: Record<SalesFlowBlockTypeId, BlockMeta> = {
  kw_trigger:       { Icon: MessageSquareQuote,  color: '#fbbf24', desc: 'Dispara ao detectar palavra-chave do lead' },
  phase_trigger:    { Icon: CirclePlay,          color: '#fbbf24', desc: 'Dispara automaticamente ao entrar na fase' },
  no_reply_trigger: { Icon: MessageSquareDashed, color: '#fbbf24', desc: 'Dispara se o lead não responder em X tempo' },
  intent_trigger:   { Icon: Brain,               color: '#fbbf24', desc: 'Dispara quando a IA detecta uma intenção' },
  block_trigger:    { Icon: Link2,               color: '#fbbf24', desc: 'Dispara automaticamente depois que outro bloco já disparou — sem precisar de palavra-chave ou intenção' },
  orientacao:       { Icon: Compass,             color: '#6ee7b7', desc: 'Instrução injetada no contexto do agente' },
  mensagem:         { Icon: MessageSquare,       color: '#38bdf8', desc: 'Mensagem de texto fixo enviada ao lead' },
  midia:            { Icon: Paperclip,           color: '#a78bfa', desc: 'Envio real de arquivo (áudio/imagem/doc)' },
  avancar_fase:     { Icon: ArrowRightToLine,    color: '#34d399', desc: 'Move o lead para outra fase automaticamente' },
  webhook:          { Icon: Webhook,             color: '#f472b6', desc: 'Chamada HTTP a sistema externo' },
  condicao:         { Icon: Split,               color: '#fb923c', desc: 'Divide o fluxo em caminhos nomeados avaliados pela IA' },
  espera:           { Icon: Hourglass,           color: '#94a3b8', desc: 'Pausa o fluxo por um tempo definido' },
};

export const BLOCK_TYPE_LABELS: Record<SalesFlowBlockTypeId, string> = {
  kw_trigger:       'Palavra-chave',
  phase_trigger:    'Fase iniciada',
  no_reply_trigger: 'Sem resposta',
  intent_trigger:   'Intenção IA',
  block_trigger:    'Após bloco anterior',
  orientacao:       'Orientação ao Agente',
  mensagem:         'Mensagem fixa',
  midia:            'Enviar Mídia',
  avancar_fase:     'Avançar Fase',
  webhook:          'Webhook / API',
  condicao:         'Lógica de Ramificação',
  espera:           'Espera',
};

/**
 * O ícone de um tipo de bloco. `aria-hidden` sempre: o rótulo ao lado já diz o
 * nome, e um leitor de ecrã a anunciar os dois leria tudo a dobrar.
 *
 * Dois tamanhos só, e não os quatro de antes (15/16/18/20): **16px** na lista de
 * blocos de uma fase e nos resumos, **18px** no card de escolha de tipo e no
 * cabeçalho do gatilho. Os 20px existiam porque um emoji a 16px se lê mais
 * pequeno do que um traço a 16px — um traço não precisa dessa compensação.
 */
export function BlockIcon({ typeId, size = 16, tinted = true }: {
  typeId: SalesFlowBlockTypeId;
  size?: number;
  /** A cor da categoria. Desligar quando o fundo já é essa cor. */
  tinted?: boolean;
}) {
  const { Icon, color } = BLOCK_META[typeId];
  return (
    <Icon
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      style={{ flexShrink: 0, color: tinted ? color : undefined }}
    />
  );
}

/**
 * O ícone de um ficheiro no `MediaPreviewChip` — o que entra na caixa de 40px
 * quando o ficheiro não é imagem (as imagens mostram-se a si próprias).
 */
export function MediaIcon({ mediaType, size = 18 }: { mediaType?: string; size?: number }) {
  const Icon = mediaType === 'pdf' ? FileText
    : mediaType === 'video' ? Film
    : (mediaType === 'audio' || mediaType === 'myaudio' || mediaType === 'ptt') ? AudioLines
    : Paperclip;
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" style={{ color: 'var(--o-sub)' }} />;
}
