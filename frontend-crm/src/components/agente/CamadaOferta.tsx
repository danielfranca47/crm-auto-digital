import { useState } from 'react';
import { SuggestInput } from './SuggestField';
import { EditCard, DrawerBase, ModalBase, OptCard, preview } from './ui';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { AgentConfig } from '@/types/agente';
import { PAYMENT_GATEWAY_LABELS, OFFER_MEDIA_TYPE_LABELS } from '@/types/agente';
import { api } from '@/services/api';
import { buildVariableList } from '@/types/variables';
import { VariableTextarea } from './VariableTextarea';

interface CamadaOfertaProps {
  config: AgentConfig;
  onUpdate: (partial: Partial<AgentConfig>) => void;
}

// ─── Drawer: Mídia do pitch ───────────────────────────────────
function DrawerMidia({ mediaUrl, mediaType, onSave, onClose }: {
  mediaUrl: string; mediaType: string;
  onSave: (url: string, type: string) => void; onClose: () => void;
}) {
  const [url, setUrl]   = useState(mediaUrl);
  const [type, setType] = useState(mediaType);
  return (
    <DrawerBase title="Mídia do pitch" sub="Imagem, vídeo ou áudio enviado junto com a oferta" onClose={onClose} onSave={() => onSave(url, type)}>
      <div className="o-field">
        <label className="o-field-label">Tipo de mídia</label>
        <select className="o-select" value={type} onChange={e => setType(e.target.value)}>
          <option value="image">Imagem</option>
          <option value="video">Vídeo</option>
          <option value="audio">Áudio</option>
        </select>
      </div>
      <div className="o-field">
        <label className="o-field-label">URL da mídia</label>
        <div className="o-field-hint">Link público direto para o arquivo. O WhatsApp deve conseguir acessar esta URL.</div>
        <SuggestInput className="o-input" type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" />
      </div>
    </DrawerBase>
  );
}

// ─── Drawer: Detalhes da oferta ───────────────────────────────
function DrawerDetalhes({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const [price, setPrice]         = useState(config.offer_anchor_price);
  const [guarantee, setGuarantee] = useState(config.offer_guarantee_text);
  const [upsell, setUpsell]       = useState(config.offer_upsell_message);
  const variables = buildVariableList(config.custom_variables || {});
  return (
    <DrawerBase title="Detalhes da oferta" sub="Preço, garantia e mensagem de upsell pós-compra" onClose={onClose}
      onSave={() => onSave({ offer_anchor_price: price, offer_guarantee_text: guarantee, offer_upsell_message: upsell })}>
      <div className="o-field">
        <label className="o-field-label">Preço âncora</label>
        <div className="o-field-hint">Ex: "de R$997 por R$497" ou "R$1.500/mês"</div>
        <SuggestInput className="o-input" value={price} onChange={e => setPrice(e.target.value)} maxLength={80} placeholder="R$ 997,00" />
        <div className="o-char-count">{price.length}/80</div>
      </div>
      <div className="o-field">
        <label className="o-field-label">Texto da garantia</label>
        <VariableTextarea
          value={guarantee}
          onChange={setGuarantee}
          variables={variables}
          maxLength={300}
          placeholder="Ex: Garantia incondicional de 7 dias. Se não gostar, devolvemos 100%."
        />
      </div>
      <div className="o-field">
        <label className="o-field-label">Mensagem de upsell pós-compra</label>
        <div className="o-field-hint">Enviada após o cliente confirmar a compra.</div>
        <VariableTextarea
          value={upsell}
          onChange={setUpsell}
          variables={variables}
          maxLength={400}
          placeholder="Ex: Parabéns, {{lead.nome}}! Enquanto aguarda o acesso, que tal nosso complemento exclusivo?"
        />
      </div>
    </DrawerBase>
  );
}

// ─── Modal: Gateway de pagamento ─────────────────────────────
function ModalGateway({ value, onSave, onClose }: { value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [local, setLocal] = useState(value);
  const opts = [
    { v: 'hotmart',  label: 'Hotmart',       desc: 'Plataforma de infoprodutos e cursos digitais.' },
    { v: 'kiwify',   label: 'Kiwify',        desc: 'Checkout otimizado para produtos digitais.' },
    { v: 'stripe',   label: 'Stripe',        desc: 'Gateway internacional, cartão e PIX.' },
    { v: 'generico', label: 'Link genérico', desc: 'Qualquer link de pagamento externo.' },
  ];
  return (
    <ModalBase title="Gateway de pagamento" sub="Plataforma onde o lead finaliza a compra" onClose={onClose} onSave={() => onSave(local)}>
      {opts.map(o => (
        <OptCard key={o.v} selected={local === o.v} onClick={() => setLocal(o.v)} label={o.label} desc={o.desc} />
      ))}
    </ModalBase>
  );
}

// ─────────────────────────────────────────────────────────────
// Componente principal
// ─────────────────────────────────────────────────────────────

type DrawerKey = 'midia' | 'detalhes' | null;
type ModalKey  = 'gateway' | null;

export function CamadaOferta({ config, onUpdate }: CamadaOfertaProps) {
  const [drawer, setDrawer]             = useState<DrawerKey>(null);
  const [modal, setModal]               = useState<ModalKey>(null);
  const [secretRevealed, setSecretRevealed] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const { toast } = useToast();

  const mediaLabel = config.offer_media_url
    ? `${OFFER_MEDIA_TYPE_LABELS[config.offer_media_type] || config.offer_media_type} configurado`
    : 'Sem mídia';

  const gatewayLabel = PAYMENT_GATEWAY_LABELS[config.payment_gateway] || 'Não configurado';

  const detalhes = [
    config.offer_anchor_price && 'preço',
    config.offer_guarantee_text && 'garantia',
    config.offer_upsell_message && 'upsell',
  ].filter(Boolean) as string[];
  const detalhesPreenchidos = detalhes.length;
  const detalhesLabel = detalhesPreenchidos === 0
    ? 'Nada preenchido'
    : detalhes.join(' · ');

  async function handleRegenerateSecret() {
    setConfirmRegenerate(false);
    setRegenerating(true);
    try {
      const result = await api.core.regenerateWebhookSecret();
      onUpdate({ payment_webhook_secret: result.payment_webhook_secret ?? '' });
      toast({ title: 'Token regenerado' });
    } catch {
      toast({
        title: 'Não foi possível regenerar o token',
        description: 'Tente novamente em alguns instantes.',
        variant: 'destructive',
      });
    } finally {
      setRegenerating(false);
    }
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
  }

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 24 }}>
        <EditCard
          label="Mídia do pitch"
          value={mediaLabel}
          sub="Imagem, vídeo ou áudio enviado com a oferta"
          onClick={() => setDrawer('midia')}
          status={config.offer_media_url ? 'ok' : undefined}
          help="Use um link público direto — o WhatsApp precisa de aceder ao URL para descarregar o ficheiro."
        />
        <EditCard
          label="Detalhes da oferta"
          value={detalhesLabel}
          sub={preview(config.offer_anchor_price, 'Preço, garantia e upsell pós-compra', 40)}
          onClick={() => setDrawer('detalhes')}
          status={detalhesPreenchidos === 3 ? 'ok' : detalhesPreenchidos > 0 ? 'warn' : undefined}
          help="Preço âncora, texto da garantia e a mensagem enviada depois de o cliente confirmar a compra."
        />
        <EditCard
          label="Plataforma de pagamento"
          value={gatewayLabel}
          sub="Onde o lead finaliza a compra"
          onClick={() => setModal('gateway')}
          status={config.payment_gateway ? 'ok' : undefined}
          help="O agente envia o link de checkout depois de fechar a venda, e passa a receber o aviso de compra confirmada."
        />
      </div>

      {/* Webhook de pagamento */}
      {config.payment_gateway && (
        <>
          <div className="o-section-hdr">
            <span className="font-mono-orion" style={{ fontSize: 9, letterSpacing: '2.5px', textTransform: 'uppercase', color: 'var(--o-sub)' }}>
              Webhook de pagamento
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
            {/* URL do webhook */}
            <div>
              <div className="font-mono-orion o-card-label">
                URL do webhook
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  className="o-input"
                  readOnly
                  value={config.payment_webhook_url || '(gerado ao salvar o gateway)'}
                  style={{ flex: 1, background: 'var(--o-b0)', cursor: 'default', fontSize: 12 }}
                />
                {config.payment_webhook_url && (
                  <button className="o-btn" style={{ whiteSpace: 'nowrap' }} onClick={() => copyToClipboard(config.payment_webhook_url)}>
                    Copiar
                  </button>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--o-sub)', marginTop: 4, fontWeight: 300 }}>
                Configure este URL no painel do {gatewayLabel} para receber notificações de compra.
              </div>
            </div>

            {/* Token do webhook */}
            <div>
              <div className="font-mono-orion o-card-label">
                Token de validação (secret)
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  className="o-input"
                  readOnly
                  type={secretRevealed ? 'text' : 'password'}
                  value={config.payment_webhook_secret || '(não gerado)'}
                  style={{ flex: 1, background: 'var(--o-b0)', cursor: 'default', fontSize: 12 }}
                />
                <button className="o-btn" style={{ whiteSpace: 'nowrap' }} onClick={() => setSecretRevealed(v => !v)}>
                  {secretRevealed ? 'Ocultar' : 'Revelar'}
                </button>
                <button className="o-btn" style={{ whiteSpace: 'nowrap', color: 'var(--o-warn)' }} onClick={() => setConfirmRegenerate(true)} disabled={regenerating}>
                  {regenerating ? '…' : 'Regenerar'}
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--o-sub)', marginTop: 4, fontWeight: 300 }}>
                Configure-o também no painel do {gatewayLabel}: é ele que prova que o aviso de compra veio mesmo de lá. Nunca o partilhe.
              </div>
            </div>
          </div>
        </>
      )}

      {/* Drawers */}
      {drawer === 'midia' && (
        <DrawerMidia
          mediaUrl={config.offer_media_url}
          mediaType={config.offer_media_type}
          onClose={() => setDrawer(null)}
          onSave={(url, type) => { onUpdate({ offer_media_url: url, offer_media_type: type }); setDrawer(null); }}
        />
      )}
      {drawer === 'detalhes' && (
        <DrawerDetalhes config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />
      )}

      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerar o token do webhook?</AlertDialogTitle>
            <AlertDialogDescription>
              O token atual deixa de ser aceite assim que o novo for gerado. Enquanto não
              puser o novo token no painel do {gatewayLabel}, os avisos de compra confirmada
              dessa plataforma serão recusados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleRegenerateSecret}>Regenerar token</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modais */}
      {modal === 'gateway' && (
        <ModalGateway
          value={config.payment_gateway}
          onClose={() => setModal(null)}
          onSave={v => { onUpdate({ payment_gateway: v }); setModal(null); }}
        />
      )}
    </>
  );
}
