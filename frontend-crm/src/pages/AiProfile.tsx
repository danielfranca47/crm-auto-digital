import { Fragment, useEffect, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpDown, HelpCircle, Moon, Sparkles, Sun } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { OrionShell } from '@/components/agente/OrionShell';
import { CamadaIdentidade } from '@/components/agente/CamadaIdentidade';
import { CamadaQualificacao } from '@/components/agente/CamadaQualificacao';
import { CamadaPipeline } from '@/components/agente/CamadaPipeline';
import { CamadaFollowup } from '@/components/agente/CamadaFollowup';
import { CamadaConhecimento } from '@/components/agente/CamadaConhecimento';
import { CamadaApresentacao } from '@/components/agente/CamadaApresentacao';
import { CamadaOferta } from '@/components/agente/CamadaOferta';
import { ConexaoNumero } from '@/components/agente/ConexaoNumero';
import { CamadaFluxoVenda } from '@/components/agente/CamadaFluxoVenda';
import { AgentExportImportPanel } from '@/components/agente/AgentExportImportPanel';
import { LAYER_META, LayerIcon, layerEyebrow } from '@/components/agente/layerMeta';
import { SeletorTipoAgente } from '@/components/agente/SeletorTipoAgente';
import type { PanelId } from '@/components/agente/layerMeta';
import { DraftBanner, EditCard, PanelFooter, PanelHeader, SectionHeader, SectionTag, useScrollEdges } from '@/components/agente/ui';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/services/api';
import { DEFAULT_AGENT_CONFIG, KNOWLEDGE_CATEGORIES_BY_TEMPLATE } from '@/types/agente';
import type { AgentConfig } from '@/types/agente';
import { AGENT_MODE_LABELS, IDENTITY_MODE_LABELS, MEDIA_FALLBACK_LABELS, TEMPLATE_KEY_LABELS, getActivePreset } from '@/types/agente';

// `criticalTotal: null` = a conta ainda nao escolheu tipo de agente, logo nao
// ha seccoes criticas definidas e o estado NAO e aferivel. Antes isto vinha
// como 0, e `0 === 0` punha o selo de completo sobre uma conta que nao tinha
// configurado nada -- o indicador falso que o M2 veio tirar da pagina.
interface KnowledgeSummary { criticalFilled: number; criticalTotal: number | null; }

// O tipo `PanelId`, o nome curto e o ícone de cada secção vivem em
// `components/agente/layerMeta.tsx` — é de lá que a barra de navegação e os
// cabeçalhos do Resumo tiram os dois, para nunca divergirem.

// ─── Rotas: um endereço por painel ───────────────────────────
// Cada painel vive em `/ai-profile/<slug>`. Sem isto a troca de aba não
// escrevia nada no histórico e o voltar do browser saía da página inteira,
// levando o rascunho por publicar com ele.
const SLUG_BY_PANEL: Record<PanelId, string> = {
  overview: 'resumo',
  c1:       'identidade',
  c2:       'qualificacao',
  c3:       'pipeline',
  c4:       'conhecimento',
  c5:       'apresentacao',
  c6:       'oferta',
  fluxo:    'fluxo-de-venda',
  followup: 'follow-up',
  conexao:  'conexao',
};

const PANEL_BY_SLUG: Record<string, PanelId> = Object.fromEntries(
  Object.entries(SLUG_BY_PANEL).map(([panel, slug]) => [slug, panel as PanelId]),
);

function aiProfilePath(panel: PanelId) {
  return `/ai-profile/${SLUG_BY_PANEL[panel]}`;
}

// ─── CTA Agente Espião ───────────────────────────────────────
function SpyAgentCTA() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      padding: '12px 16px', marginBottom: 24, borderRadius: 8,
      border: '1px solid var(--o-purple)', background: 'color-mix(in srgb, var(--o-purple) 8%, transparent)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 18 }}>✦</span>
        <div>
          <div style={{ fontSize: 'var(--o-fs-base)', fontWeight: 600, color: 'var(--o-text)' }}>Agente Espião</div>
          <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', marginTop: 2, lineHeight: 1.5 }}>
            Aprenda com suas conversas reais e configure o agente automaticamente.
          </div>
        </div>
      </div>
      <Link
        to="/spy-agent"
        style={{
          fontSize: 'var(--o-fs-xs)', fontWeight: 600, color: 'var(--o-purple)',
          border: '1px solid var(--o-purple)', borderRadius: 4,
          padding: '4px 12px', whiteSpace: 'nowrap', textDecoration: 'none',
        }}
      >
        Ativar →
      </Link>
    </div>
  );
}

/**
 * O primeiro passo de uma conta nova. So aparece quando nao ha tipo de agente
 * escolhido (`template_key` vazio, que e o que o `GET /ai-profiles/me` grava ao
 * criar o perfil -- ver o enum em docs/architecture/agents.md).
 *
 * Existe porque sem ele o Resumo de uma conta nova e uma parede de ~20 cartoes a
 * `--`, com a escolha que comanda todas as camadas escondida como mais um deles.
 * O resto do Resumo continua visivel por baixo: esconde-lo trocaria um indicador
 * falso por um ecra que tapa o que la esta.
 *
 * Nao grava: poe a escolha no rascunho e o DraftBanner la em cima trata do resto.
 */
function PrimeiroPassoTipoAgente({
  config, onUpdate,
}: {
  config: AgentConfig;
  onUpdate: (partial: Partial<AgentConfig>) => void;
}) {
  return (
    <div style={{
      padding: '16px 18px 4px', marginBottom: 24, borderRadius: 8,
      border: '1px solid var(--o-active)',
      background: 'color-mix(in srgb, var(--o-active) 8%, transparent)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
        <Sparkles size={18} strokeWidth={1.75} style={{ color: 'var(--o-active)', flexShrink: 0 }} aria-hidden="true" />
        <div className="font-display" style={{ fontSize: 'var(--o-fs-xl)', fontWeight: 400, color: 'var(--o-text)' }}>
          Comece por aqui
        </div>
      </div>
      <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', lineHeight: 1.5, marginBottom: 14 }}>
        Todas as outras camadas dependem desta escolha: as seções da base de
        conhecimento, as fases do fluxo de venda e a forma como o agente conduz a
        conversa saem todas do tipo escolhido aqui.
      </div>
      <SeletorTipoAgente
        templateKey={config.template_key}
        agentMode={config.agent_mode}
        onSelect={onUpdate}
        label="Escolha o tipo de agente"
        marginBottom={12}
      />
    </div>
  );
}

// ─── Painel: Resumo ──────────────────────────────────────────
function PainelResumo({
  config, onNavigate, onUpdate, onSave, onDiscard, saving, dirty, knowledgeSummary,
}: {
  config: AgentConfig;
  onNavigate: (p: PanelId) => void;
  onUpdate: (partial: Partial<AgentConfig>) => void;
  onSave: () => void; onDiscard: () => void; saving: boolean; dirty: boolean;
  knowledgeSummary: KnowledgeSummary | null;
}) {
  // `template_key` entra aqui porque sem tipo escolhido a camada nao esta completa,
  // por muito que o nome e a empresa estejam preenchidos. Ver o enum em
  // docs/architecture/agents.md: a string vazia e o estado de uma conta nova.
  const layer1Complete = !!(config.template_key && config.name && config.brand_name && config.agent_mode && config.identity_mode);
  const isSdrMode = config.agent_mode === 'sdr_scheduler';
  // Para SDR: conta via f1/f2/f3 (derivados de qualification_fields ao salvar)
  // Para outros: conta qualification_fields diretamente (sem group)
  const layer2Questions = isSdrMode
    ? config.f1_questions.length + config.f2_questions.length + config.f3_questions.length
    : config.qualification_fields.filter(f => f.mode !== 'off').length;
  const layer2Progress  = Math.min(100, Math.round((layer2Questions / 8) * 100));
  const followupAutoOn  = config.followup_auto_trigger_enabled || config.followup_checkin_auto_trigger_enabled;
  // O template_key e um slug interno (ex.: `hybrid_scheduler`). No resumo
  // mostra-se o mesmo nome que o utilizador escolheu na Camada 1.
  const activePreset = getActivePreset(config.template_key, config.agent_mode);
  const templateValue = activePreset
    ? activePreset.title
    : (TEMPLATE_KEY_LABELS[config.template_key] || '—');
  const templateSub = activePreset
    ? activePreset.chip
    : (config.template_key ? 'Combinação personalizada' : undefined);

  return (
    <div className="o-panel o-fade-in">
      {dirty && (
        <DraftBanner
          title="Modo de edição"
          message="Alterações salvas como rascunho — aplicadas apenas em novas conversas."
          saveLabel="Publicar alterações"
          onSave={onSave}
          saving={saving}
          cancelLabel="Descartar"
          onCancel={onDiscard}
        />
      )}

      <PanelHeader
        eyebrow={`Configuração · ${config.name || '—'}`}
        title="Resumo do agente"
        description="Visão consolidada de todas as camadas. Clique em qualquer seção para editar."
      />

      {/* CTA Agente Espião */}
      <SpyAgentCTA />

      {/* Sem tipo de agente escolhido, a escolha e o primeiro passo -- nao mais um
          cartao entre vinte. `''` e o estado de qualquer conta nova. */}
      {config.template_key === '' && (
        <PrimeiroPassoTipoAgente config={config} onUpdate={onUpdate} />
      )}

      {/* Camada 1 */}
      <SectionHeader
        icon={<LayerIcon panel="c1" size={16} muted />}
        title="Camada 1 — Identidade e estratégia"
        aside={<SectionTag tone={layer1Complete ? 'ok' : 'warn'}>{layer1Complete ? 'Completa' : 'Incompleta'}</SectionTag>}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginBottom: 24 }}>
        <EditCard label="Nome do agente"  value={config.name || '—'}                               onClick={() => onNavigate('c1')} />
        <EditCard label="Empresa"         value={config.brand_name || '—'}                         onClick={() => onNavigate('c1')} />
        <EditCard label="Tipo de agente"  value={templateValue} sub={templateSub}                  onClick={() => onNavigate('c1')} />
        <EditCard label="Modo de identidade" value={IDENTITY_MODE_LABELS[config.identity_mode] || '—'} onClick={() => onNavigate('c1')} />
        <EditCard label="Forma de vender" value={AGENT_MODE_LABELS[config.agent_mode] || '—'}     onClick={() => onNavigate('c1')} />
        <EditCard label="Perfil gerado"   value={config.custom_instructions ? config.custom_instructions.slice(0, 50) + '…' : 'Não configurado'}
          onClick={() => onNavigate('c1')} italic />
      </div>

      {/* Camada 2 */}
      <SectionHeader
        icon={<LayerIcon panel="c2" size={16} muted />}
        title="Camada 2 — Qualificação"
        aside={<SectionTag tone={layer2Progress === 100 ? 'ok' : layer2Progress === 0 ? 'hot' : 'warn'}>{layer2Progress}% preenchida</SectionTag>}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginBottom: 24 }}>
        <EditCard label="Produto / Serviço"  value={config.offer_description || '—'} onClick={() => onNavigate('c2')} />
        <EditCard label="Principal dor"       value={config.main_pain || '—'}          onClick={() => onNavigate('c2')} />
        {isSdrMode ? (
          <>
            <EditCard label="Filtro 1 · F1" value={`${config.f1_questions.length} pergunta(s)`} onClick={() => onNavigate('c2')} />
            <EditCard label="Filtro 2 · F2" value={`${config.f2_questions.length} pergunta(s)`} onClick={() => onNavigate('c2')} />
            <EditCard label="Filtro 3 · F3" value={`${config.f3_questions.length} pergunta(s)`} onClick={() => onNavigate('c2')} />
          </>
        ) : (
          <>
            <EditCard
              label="Campos de qualificação"
              value={config.qualification_fields.length === 0
                ? 'Não configurado'
                : `${config.qualification_fields.filter(f => f.mode === 'required').length} obrig. · ${config.qualification_fields.filter(f => f.mode === 'optional').length} opcionais`}
              onClick={() => onNavigate('c2')}
            />
            <EditCard
              label="Modo de coleta"
              value={config.response_style === 'passive' ? 'Passivo (persuasão)' : 'Ativo (pergunta)'}
              onClick={() => onNavigate('c2')}
            />
            <EditCard
              label="Preço na qualificação"
              value={config.qualification_price_disclosure === 'on_request' ? 'Responde com a tabela' : 'Fica para a apresentação'}
              onClick={() => onNavigate('c2')}
            />
          </>
        )}
      </div>

      {/* Camada 3 */}
      <SectionHeader icon={<LayerIcon panel="c3" size={16} muted />} title="Camada 3 — Pipeline e comportamento" />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <EditCard label="Opt-out"        value="Automático" sub="Reconhecido e aplicado pelo CRM" onClick={() => onNavigate('c3')} />
        <EditCard label="Mídia inválida" value={MEDIA_FALLBACK_LABELS[config.media_fallback] || '—'} sub="Vídeo, figurinha e reação" onClick={() => onNavigate('c3')} />
      </div>

      {/* Camada 4 */}
      {knowledgeSummary !== null && (
        <>
          <SectionHeader icon={<LayerIcon panel="c4" size={16} muted />} title="Camada 4 — Base de conhecimento" style={{ marginTop: 24 }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginTop: 8 }}>
            {/* Sem tipo de agente escolhido: sem selo nenhum. E o contrato do
                proprio EditCard -- "indefinido = o card nao mostra selo (use
                isto quando o estado nao e aferivel)" -- e e o que o card "Tipo
                de agente" desta mesma grelha ja faz. O clique leva a Camada 1,
                que e onde isto se resolve, e nao a uma Camada 4 que ainda nao
                tem nada para mostrar. */}
            {knowledgeSummary.criticalTotal === null ? (
              <EditCard
                label="Seções críticas"
                value="Escolha o tipo de agente"
                sub="As seções críticas dependem do tipo escolhido"
                onClick={() => onNavigate('c1')}
              />
            ) : (
              <EditCard
                label="Seções críticas"
                value={`${knowledgeSummary.criticalFilled} de ${knowledgeSummary.criticalTotal} preenchidas`}
                status={knowledgeSummary.criticalFilled === knowledgeSummary.criticalTotal ? 'ok' : 'miss'}
                critical={knowledgeSummary.criticalFilled !== knowledgeSummary.criticalTotal}
                onClick={() => onNavigate('c4')}
              />
            )}
          </div>
        </>
      )}

      {/* Fluxo de Venda */}
      <SectionHeader
        icon={<LayerIcon panel="fluxo" size={16} muted />}
        title="Camada 7 — Fluxo de venda"
        style={{ marginTop: 24 }}
        aside={<SectionTag tone={config.sales_flow?.enabled ? 'ok' : undefined}>{config.sales_flow?.enabled ? 'Ativo' : 'Inativo'}</SectionTag>}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginTop: 8 }}>
        <EditCard
          label="Regras configuradas"
          value={!config.sales_flow || config.sales_flow.nodes.length === 0
            ? 'Nenhuma regra'
            : `${config.sales_flow.nodes.filter(n => n.enabled).length} ativa(s) de ${config.sales_flow.nodes.length}`}
          status={config.sales_flow && config.sales_flow.nodes.length > 0 ? 'ok' : undefined}
          onClick={() => onNavigate('fluxo')}
        />
      </div>

      {/* Follow-up */}
      <SectionHeader icon={<LayerIcon panel="followup" size={16} muted />} title="Camada 8 — Follow-up" style={{ marginTop: 24 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginTop: 8 }}>
        <EditCard
          label="Disparo e cadência"
          value={followupAutoOn ? 'Disparo automático ativo' : `Manual · máx. ${config.followup_max_attempts} tentativas`}
          status={followupAutoOn ? 'ok' : undefined}
          onClick={() => onNavigate('followup')}
        />
      </div>
    </div>
  );
}

// ─── Moldura de um painel de camada ──────────────────────────
/**
 * Tudo o que é igual em todos os painéis: aviso de rascunho, cabeçalho e ações.
 * Sem `onSave` o painel é de leitura (ex.: Conhecimento, Conexão).
 */
function LayerPanel({
  panel, title, description, children, dirty, saving, onSave, onBack, saveLabel,
}: {
  /** Qual secção é: dá o ícone e o número do cabeçalho. */
  panel: PanelId;
  title: string;
  description: string;
  children: ReactNode;
  dirty?: boolean;
  saving?: boolean;
  onSave?: () => void;
  onBack?: () => void;
  saveLabel?: string;
}) {
  return (
    <div className="o-panel o-fade-in">
      {dirty && onSave && onBack && (
        <DraftBanner
          title={`Editando ${title}`}
          message="Alterações aplicadas apenas em novas conversas."
          saveLabel="Salvar camada"
          onSave={onSave}
          saving={!!saving}
          cancelLabel="Cancelar"
          onCancel={onBack}
        />
      )}
      <PanelHeader
        eyebrow={
          layerEyebrow(panel) && (
            <>
              <LayerIcon panel={panel} size={14} />
              {layerEyebrow(panel)}
            </>
          )
        }
        title={title}
        description={description}
      />
      {children}
      {onBack && (
        <PanelFooter
          saveLabel={saveLabel}
          onSave={onSave}
          saving={saving}
          dirty={dirty}
          onBack={onBack}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Página principal
// ─────────────────────────────────────────────────────────────

export default function AiProfile() {
  const { toast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const { secao }                         = useParams<{ secao: string }>();
  const routerNavigate                    = useNavigate();
  // O painel ativo vem do endereço, não de estado: é isso que põe cada aba no
  // histórico do browser. `null` = slug que não corresponde a painel nenhum.
  const activePanel: PanelId | null       = PANEL_BY_SLUG[secao ?? ''] ?? null;
  const [config, setConfig]               = useState<AgentConfig>(DEFAULT_AGENT_CONFIG);
  const [savedConfig, setSavedConfig]     = useState<AgentConfig>(DEFAULT_AGENT_CONFIG);
  const [loading, setLoading]             = useState(true);
  const [saving, setSaving]               = useState(false);
  const [error, setError]                 = useState<string | null>(null);
  const [knowledgeSummary, setKnowledgeSummary] = useState<KnowledgeSummary | null>(null);
  const [showExportImport, setShowExportImport] = useState(false);
  // Em ecrãs estreitos a barra desloca-se: tem de mostrar de que lado continua.
  const { ref: subnavRef, edges: subnavEdges } = useScrollEdges();

  function handleImportSuccess() {
    api.agente.getConfig().then(reloaded => {
      setConfig(reloaded);
      setSavedConfig(reloaded);
    }).catch(() => {
      setError('Configuração importada, mas houve erro ao recarregar. Atualize a página.');
    });
  }

  // Computed flags
  const isDirectMode   = config.agent_mode === 'direto' || config.agent_mode === 'closer';
  const isScheduleMode = !isDirectMode;

  // Subnav config — nome e ícone vêm do LAYER_META, para a barra e o Resumo
  // nunca divergirem. A ordem é a da sequência das camadas.
  const navItems: { id: PanelId; badge?: number }[] = [
    { id: 'overview' },
    { id: 'c1' },
    { id: 'c2' },
    { id: 'c3' },
    {
      id: 'c4',
      badge: knowledgeSummary && knowledgeSummary.criticalTotal !== null
        && knowledgeSummary.criticalFilled < knowledgeSummary.criticalTotal
        ? knowledgeSummary.criticalTotal - knowledgeSummary.criticalFilled
        : undefined,
    },
    ...(isScheduleMode ? [{ id: 'c5' as PanelId }] : []),
    ...(isDirectMode   ? [{ id: 'c6' as PanelId }] : []),
    { id: 'fluxo' as PanelId },
    { id: 'followup' as PanelId },
    { id: 'conexao' },
  ];

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [loaded, knowledgeItems] = await Promise.all([
          api.agente.getConfig(),
          api.crm.getKnowledgeList().catch(() => [] as Awaited<ReturnType<typeof api.crm.getKnowledgeList>>),
        ]);
        if (alive) {
          setConfig(loaded);
          setSavedConfig(loaded);
          // Sem tipo de agente escolhido nao ha mapa de seccoes: o backend-core
          // cria o perfil com `template_key: ""` na primeira leitura
          // (GET /ai-profiles/me), e nada o define antes disso. `??` nao apanha
          // a string vazia, por isso a distincao e feita aqui.
          const categories = KNOWLEDGE_CATEGORIES_BY_TEMPLATE[loaded.template_key];
          const criticalCats = (categories ?? []).filter(c => c.importance === 'critical');
          const filledKeys = new Set(knowledgeItems.map(i => i.category).filter(Boolean));
          setKnowledgeSummary({
            criticalTotal: categories ? criticalCats.length : null,
            criticalFilled: criticalCats.filter(c => filledKeys.has(c.key)).length,
          });
        }
      } catch {
        if (alive) setError('Não foi possível carregar a configuração do agente.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const updateConfig = useCallback((partial: Partial<AgentConfig>) => {
    setConfig(prev => ({ ...prev, ...partial }));
  }, []);

  // Topo do painel ao trocar de secção — vale também para o voltar/avançar do
  // browser e para quem abre uma secção por link direto.
  useEffect(() => { window.scrollTo(0, 0); }, [activePanel]);

  // Endereço que não corresponde a painel nenhum (ex.: /ai-profile/xpto):
  // volta ao Resumo com `replace` para o voltar não ficar preso nele.
  useEffect(() => {
    if (activePanel === null) routerNavigate(aiProfilePath('overview'), { replace: true });
  }, [activePanel, routerNavigate]);

  // As camadas 5 e 6 são exclusivas de um modo de agente e agora têm endereço
  // público, logo dá para chegar à mão a uma que esta conta não tem — sem isto
  // o painel ficava em branco. Só depois de carregar: o default local é
  // `sdr_scheduler` e expulsaria quem abrisse /ai-profile/oferta numa conta de
  // modo direto antes da configuração chegar.
  useEffect(() => {
    if (loading) return;
    const indisponivel =
      (activePanel === 'c5' && !isScheduleMode) || (activePanel === 'c6' && !isDirectMode);
    if (indisponivel) routerNavigate(aiProfilePath('overview'), { replace: true });
  }, [loading, activePanel, isScheduleMode, isDirectMode, routerNavigate]);

  const isDirty = JSON.stringify(config) !== JSON.stringify(savedConfig);

  async function handleSave() {
    setSaving(true);
    try {
      await api.agente.saveConfig(config);
      setSavedConfig(config);
      toast({ title: 'Configuração salva' });
    } catch {
      toast({
        title: 'Erro ao salvar',
        description: 'Não foi possível salvar a configuração. Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    setConfig(savedConfig);
  }

  function navigate(panel: PanelId) {
    routerNavigate(aiProfilePath(panel));
  }

  if (loading) {
    return (
      <OrionShell>
        <div style={{ padding: 48, textAlign: 'center' }}>
          <span className="font-data-orion" style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)' }}>Carregando configuração…</span>
        </div>
      </OrionShell>
    );
  }

  if (error) {
    return (
      <OrionShell>
        <div style={{ padding: 48, textAlign: 'center' }}>
          <div className="o-alert o-alert-danger" style={{ maxWidth: 500, margin: '0 auto' }}>
            <span>⚠</span>
            <span>{error}</span>
          </div>
        </div>
      </OrionShell>
    );
  }

  return (
    <OrionShell>
    <TooltipProvider>
      {/* Topbar */}
      <header className="o-topbar">
        {/* Caixa de frase, sem entreletra: as maiusculas espacejadas a 12px liam-se
            mais devagar e nao acrescentavam informacao nenhuma. */}
        <div className="font-data-orion" style={{ fontSize: 'var(--o-fs-sm)', fontWeight: 500, color: 'var(--o-sub)', paddingRight: 24, borderRight: '1px solid var(--o-b1)', marginRight: 20, whiteSpace: 'nowrap' }}>
          Orion CRM
        </div>
        <div className="font-data-orion" style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>Identidade do Agente</span>
          {/* Glifo decorativo: nao carrega informacao, dai --o-faint. */}
          <span aria-hidden="true" style={{ color: 'var(--o-faint)' }}>›</span>
          <span style={{ color: 'var(--o-text)' }}>{config.name || '—'}</span>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            className="o-btn"
            style={{ display: 'flex', alignItems: 'center' }}
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          {/* Os glifos ↕ ? ← eram texto: vinham de outra fonte que não a do
              rótulo, cada um com o seu peso. Agora são do mesmo conjunto dos
              ícones das secções. */}
          <button className="o-btn" onClick={() => setShowExportImport(true)}>
            <ArrowUpDown size={14} aria-hidden="true" />
            Exportar / Importar
          </button>
          <Link to="/agentes-info" className="o-btn">
            <HelpCircle size={14} aria-hidden="true" />
            Entenda os tipos de agentes
          </Link>
          <Link to="/" className="o-btn">
            <ArrowLeft size={14} aria-hidden="true" />
            CRM
          </Link>
        </div>
      </header>

      {showExportImport && (
        <AgentExportImportPanel
          config={config}
          onClose={() => setShowExportImport(false)}
          onImportSuccess={handleImportSuccess}
        />
      )}

      {/* Subnav — três grupos: o Resumo, as oito camadas por ordem, a Conexão.
          `data-overflow` diz de que lado a barra continua para lá do ecrã. */}
      <nav className="o-subnav" ref={subnavRef} data-overflow={subnavEdges}>
        {navItems.map(item => {
          const ativo = activePanel === item.id;
          const abreGrupo = item.id === 'c1' || item.id === 'conexao';
          return (
            <Fragment key={item.id}>
              {abreGrupo && <span className="o-subnav-sep" aria-hidden="true" />}
            <Link
              to={aiProfilePath(item.id)}
              className={`o-subnav-item o-focusable ${ativo ? 'o-active' : ''}`}
              aria-current={ativo ? 'page' : undefined}
            >
              <LayerIcon panel={item.id} active={ativo} />
              {LAYER_META[item.id].navLabel}
              {item.badge != null && item.badge > 0 && (
                <span className="o-num-badge">{item.badge}</span>
              )}
            </Link>
            </Fragment>
          );
        })}
      </nav>

      {/* Conteúdo por painel */}
      <div className="o-content">
        {activePanel === 'overview' && (
          <PainelResumo
            config={config}
            onNavigate={navigate}
            onUpdate={updateConfig}
            onSave={handleSave}
            onDiscard={handleDiscard}
            saving={saving}
            dirty={isDirty}
            knowledgeSummary={knowledgeSummary}
          />
        )}
        {activePanel === 'c1' && (
          <LayerPanel
            panel="c1"
            title="Identidade e estratégia"
            description="Define quem é o agente, como ele se apresenta, com qual tom fala e como aborda vendas."
            dirty={isDirty} saving={saving} onSave={handleSave}
            onBack={() => navigate('overview')} saveLabel="Salvar Camada 1"
          >
            <CamadaIdentidade config={config} onUpdate={updateConfig} />
          </LayerPanel>
        )}
        {activePanel === 'c2' && (
          <LayerPanel
            panel="c2"
            title="Qualificação"
            description="Define o contexto do negócio e as perguntas dos três filtros de qualificação."
            dirty={isDirty} saving={saving} onSave={handleSave}
            onBack={() => navigate('overview')} saveLabel="Salvar Camada 2"
          >
            <CamadaQualificacao config={config} onUpdate={updateConfig} />
          </LayerPanel>
        )}
        {activePanel === 'c3' && (
          <LayerPanel
            panel="c3"
            title="Pipeline e comportamento"
            description="Configura como o agente reage a eventos, gerencia a cadência e protege o número."
            dirty={isDirty} saving={saving} onSave={handleSave}
            onBack={() => navigate('overview')} saveLabel="Salvar Camada 3"
          >
            <CamadaPipeline config={config} onUpdate={updateConfig} />
          </LayerPanel>
        )}
        {activePanel === 'c4' && (
          <LayerPanel
            panel="c4"
            title="Base de conhecimento"
            description="Documentos e textos que o agente consulta durante as conversas."
            onBack={() => navigate('overview')}
          >
            <CamadaConhecimento templateKey={config.template_key} agentConfig={config} />
          </LayerPanel>
        )}
        {activePanel === 'c5' && isScheduleMode && (
          <LayerPanel
            panel="c5"
            title="Apresentação e agendamento"
            description="Dossiê pré-reunião, disponibilidade de horários e integração de calendário."
            dirty={isDirty} saving={saving} onSave={handleSave}
            onBack={() => navigate('overview')} saveLabel="Salvar Apresentação"
          >
            <CamadaApresentacao config={config} onUpdate={updateConfig} />
          </LayerPanel>
        )}
        {activePanel === 'c6' && isDirectMode && (
          <LayerPanel
            panel="c6"
            title="Oferta e pagamento"
            description="Mídia do pitch, detalhes da oferta e integração com gateway de pagamento."
            dirty={isDirty} saving={saving} onSave={handleSave}
            onBack={() => navigate('overview')} saveLabel="Salvar Oferta"
          >
            <CamadaOferta config={config} onUpdate={updateConfig} />
          </LayerPanel>
        )}
        {activePanel === 'fluxo' && (
          <LayerPanel
            panel="fluxo"
            title="Fluxo de Venda"
            description="Regras condicionais que ativam instruções específicas do agente em momentos cruciais da conversa."
            dirty={isDirty} saving={saving} onSave={handleSave}
            onBack={() => navigate('overview')} saveLabel="Salvar Fluxo de Venda"
          >
            <CamadaFluxoVenda config={config} onUpdate={updateConfig} />
          </LayerPanel>
        )}
        {activePanel === 'followup' && (
          <LayerPanel
            panel="followup"
            title="Follow-up"
            description="Lembrete de reunião, cadência, disparo automático e instruções de conteúdo para as mensagens de follow-up."
            dirty={isDirty} saving={saving} onSave={handleSave}
            onBack={() => navigate('overview')} saveLabel="Salvar Follow-up"
          >
            <CamadaFollowup config={config} onUpdate={updateConfig} />
          </LayerPanel>
        )}
        {activePanel === 'conexao' && (
          <LayerPanel
            panel="conexao"
            title="Conexão do WhatsApp"
            description="Gerencie a conexão do número de WhatsApp vinculado a este agente."
          >
            <ConexaoNumero />
          </LayerPanel>
        )}
      </div>
    </TooltipProvider>
    </OrionShell>
  );
}
