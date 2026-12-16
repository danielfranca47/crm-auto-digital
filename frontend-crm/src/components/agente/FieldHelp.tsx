import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function FieldHelp({ text }: { text: string }) {
  return (
    <Tooltip delayDuration={150}>
      <TooltipTrigger asChild>
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 16, height: 16, borderRadius: '50%',
          border: '1px solid var(--o-dim)', color: 'var(--o-dim)',
          fontSize: 'var(--o-fs-xs)', fontWeight: 600,
          cursor: 'help', marginLeft: 5, verticalAlign: 'middle',
          flexShrink: 0, lineHeight: 1, userSelect: 'none',
        }} onClick={e => e.stopPropagation()}>?</span>
      </TooltipTrigger>
      <TooltipContent style={{ maxWidth: 280, fontSize: 'var(--o-fs-sm)', lineHeight: 1.5 }}>
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
