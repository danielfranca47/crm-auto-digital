import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Check, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import { useUsage } from "@/hooks/useUsage";
import { useToast } from "@/hooks/use-toast";
import { pickCrmSubscription, type SubscriptionState } from "@/lib/subscription";
import { cn } from "@/lib/utils";
import { api, type CorePlan, type GoogleCalendarStatus } from "@/services/api";

// ─── O que o plano inclui ────────────────────────────────────────────────────

type Period = "day" | "week" | "month";

type IncludedItem = {
  /** Chave em `entitlements.limits` (`UserLimits` no backend-core). */
  key: string;
  label: string;
  description: string;
  /** "count": número por período (sem período, é o total); "feature": incluído ou não. */
  kind: "count" | "feature";
  period?: Period;
};

type IncludedRow = IncludedItem & { value: string; unit?: string; included: boolean };

const PERIOD_LABEL: Record<Period, string> = {
  day: "por dia",
  week: "por semana",
  month: "por mês",
};

/**
 * Os limites que o cliente usa hoje, com o nome da tela onde os encontra. Ficam de fora as
 * chaves que nenhuma tela usa: max_pesquisa_selenium_daily, max_pesquisa_turbo_monthly,
 * max_prospec_monthly, ia_memory_advanced, require_agent_local_activation_fee e as da
 * pesquisa de sites (max_prospects_daily, max_maps_search_daily, max_maps_enrich_daily).
 */
const INCLUDED_GROUPS: { title: string; items: IncludedItem[] }[] = [
  {
    title: "Agente de IA",
    items: [
      {
        key: "max_ia_conversas_monthly",
        kind: "count",
        period: "month",
        label: "Conversas atendidas pela IA",
        description: "Cada pessoa diferente que escreve para o seu WhatsApp conta uma vez por mês.",
      },
      {
        key: "follow_up_enabled",
        kind: "feature",
        label: "Follow-up automático",
        description: "Mensagens programadas para retomar a conversa com quem parou de responder.",
      },
      {
        key: "knowledge_ingest_weekly_limit",
        kind: "count",
        period: "week",
        label: "Envios de materiais ao agente",
        description: "Cada lote de arquivos (PDF, imagem, planilha) processado na etapa Conhecimento.",
      },
      {
        key: "playground_monthly_limit",
        kind: "count",
        period: "month",
        label: "Testes no Playground",
        description: "Cada mensagem que você envia ao agente para ver como ele responde.",
      },
    ],
  },
  {
    title: "Contatos e prospecção",
    items: [
      {
        key: "max_leads",
        kind: "count",
        label: "Contatos no CRM",
        description: "Todos os contatos guardados, em qualquer etapa da venda.",
      },
      {
        key: "max_whatsapp_send_daily",
        kind: "count",
        period: "day",
        label: "WhatsApp na Prospecção",
        description: "Mensagens que você envia aos contatos pela página Prospecção.",
      },
      {
        key: "max_email_send_daily",
        kind: "count",
        period: "day",
        label: "E-mails na Prospecção",
        description: "E-mails que você envia aos contatos pela página Prospecção.",
      },
      {
        key: "max_copy_generation_monthly",
        kind: "count",
        period: "month",
        label: "Mensagens escritas pelo Assistente IA",
        description: "Textos que a IA escreve para os contatos de uma planilha.",
      },
      {
        key: "max_agents_local",
        kind: "count",
        label: "Computadores com o Gerador de Leads",
        description: "Computadores que podem usar o app Gerador de Leads com a sua conta.",
      },
    ],
  },
];

function describeLimit(item: IncludedItem, raw: unknown): IncludedRow | null {
  if (item.kind === "feature") {
    if (typeof raw !== "boolean") return null;
    return { ...item, value: raw ? "Incluído" : "Não incluído", included: raw };
  }
  if (raw === null) return { ...item, value: "Ilimitado", included: true };
  if (typeof raw !== "number") return null;
  if (raw <= 0) return { ...item, value: "Não incluído", included: false };
  return {
    ...item,
    value: raw.toLocaleString("pt-BR"),
    unit: item.period ? PERIOD_LABEL[item.period] : undefined,
    included: true,
  };
}

function buildIncludedGroups(limits: Record<string, unknown> | undefined) {
  if (!limits) return [];
  return INCLUDED_GROUPS.map((group) => ({
    title: group.title,
    rows: group.items
      .map((item) => describeLimit(item, limits[item.key]))
      .filter((row): row is IncludedRow => row !== null),
  })).filter((group) => group.rows.length > 0);
}

// ─── Plano ───────────────────────────────────────────────────────────────────

type Tone = "success" | "warning" | "destructive" | "muted";

const DOT_TONE_CLASSES: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  muted: "bg-muted-foreground",
};

function formatLongDate(iso?: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
}

/** Nome comercial do plano ("Growth"); sem a lista de planos, o código sem o prefixo. */
function planDisplayName(code: string, plans?: CorePlan[]) {
  const name = plans?.find((plan) => plan.code === code)?.name;
  if (name) return name;
  const bare = code.replace(/^crm_/, "").replace(/_/g, " ");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

function planStatus(state: SubscriptionState, endDate: string | null): { tone: Tone; text: string } {
  switch (state) {
    case "active":
      return { tone: "success", text: endDate ? `Ativo até ${endDate}` : "Ativo" };
    case "expired":
      return { tone: "destructive", text: endDate ? `Expirou em ${endDate}` : "Expirado" };
    case "cancelled":
      return { tone: "muted", text: "Assinatura cancelada" };
    default:
      return { tone: "muted", text: "Nenhuma assinatura ativa" };
  }
}

// ─── Google Calendar ─────────────────────────────────────────────────────────

// Motivos devolvidos pelo backend-core (callback OAuth em ?google_error= e last_error do status)
const GOOGLE_ERROR_TEXT: Record<string, { title: string; description: string }> = {
  missing_calendar_scope: {
    title: "O Google não deu acesso ao seu calendário",
    description:
      "A conexão ficou só com o seu e-mail, por isso o CRM não consegue ver nem criar eventos. Conecte de novo e, na página do Google sobre o Google Calendar, escolha Permitir ou Continuar.",
  },
  token_revoked: {
    title: "O acesso ao Google Calendar foi retirado ou expirou",
    description: "O CRM deixou de ver e criar eventos no seu calendário. Conecte de novo para voltar a sincronizar.",
  },
  denied: {
    title: "A conexão com o Google foi cancelada",
    description: "A autorização não foi concluída na janela do Google. Você pode tentar de novo quando quiser.",
  },
};

const GOOGLE_ERROR_FALLBACK = {
  title: "Não foi possível conectar o Google Calendar",
  description: "A conexão não foi concluída. Tente de novo.",
};

const googleErrorText = (code: string) => GOOGLE_ERROR_TEXT[code] ?? GOOGLE_ERROR_FALLBACK;

const GOOGLE_CALENDAR_EFFECTS = [
  "Cada compromisso marcado, alterado ou cancelado no CRM é atualizado na sua agenda do Google.",
  "Os eventos da sua agenda do Google aparecem na página Agenda, só para consulta.",
  "Quando marca compromissos, o agente consulta a sua agenda antes de oferecer horários.",
];

// ─── Peças da página ─────────────────────────────────────────────────────────

/** Secção da conta: título e explicação à esquerda (em ecrã largo), conteúdo à direita. */
function AccountSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="grid gap-x-10 gap-y-4 border-t border-border pt-8 xl:grid-cols-[13rem_minmax(0,1fr)]"
    >
      <div className="space-y-1">
        <h2 id={titleId} className="text-base font-semibold leading-tight">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Card className="min-w-0 overflow-hidden">{children}</Card>
    </section>
  );
}

/** Estado com ponto colorido: a cor fica no ponto, o texto diz o estado. */
function StatusLine({ tone, children, detail }: { tone: Tone; children: ReactNode; detail?: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <span aria-hidden="true" className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOT_TONE_CLASSES[tone])} />
      <div className="min-w-0">
        <p>{children}</p>
        {detail && <p className="break-words text-muted-foreground">{detail}</p>}
      </div>
    </div>
  );
}

function GoogleCalendarPanel() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [gcalStatus, setGcalStatus] = useState<GoogleCalendarStatus | null>(null);
  // A consulta do estado falhou (rede, ou 503 quando o Google não está configurado no servidor)
  const [gcalStatusFailed, setGcalStatusFailed] = useState(false);
  const [gcalLoading, setGcalLoading] = useState(false);
  const [gcalConnecting, setGcalConnecting] = useState(false);
  // Motivo da última tentativa de ligação falhada — fica visível (não é toast) até nova tentativa
  const [gcalConnectError, setGcalConnectError] = useState<string | null>(null);

  const fetchGcalStatus = useCallback(async () => {
    setGcalStatusFailed(false);
    try {
      const status = await api.googleCalendar.getStatus();
      setGcalStatus(status);
    } catch {
      setGcalStatusFailed(true);
    }
  }, []);

  useEffect(() => {
    fetchGcalStatus();
  }, [fetchGcalStatus]);

  useEffect(() => {
    const connected = searchParams.get("google_connected");
    const errParam = searchParams.get("google_error");
    if (connected === "1") {
      toast({ title: "Google Calendar conectado" });
      setGcalConnectError(null);
      fetchGcalStatus();
      setSearchParams({}, { replace: true });
    } else if (errParam) {
      setGcalConnectError(errParam);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, toast, fetchGcalStatus]);

  async function handleGcalConnect() {
    setGcalConnecting(true);
    try {
      const url = await api.googleCalendar.connectUrl();
      window.location.href = url;
    } catch {
      toast({ title: "Não foi possível abrir a conexão com o Google", variant: "destructive" });
      setGcalConnecting(false);
    }
  }

  async function handleGcalDisconnect() {
    setGcalLoading(true);
    try {
      await api.googleCalendar.disconnect();
      setGcalStatus({ connected: false, email: null });
      toast({ title: "Google Calendar desconectado" });
    } catch {
      toast({ title: "Não foi possível desconectar o Google Calendar", variant: "destructive" });
    } finally {
      setGcalLoading(false);
    }
  }

  const connected = Boolean(gcalStatus?.connected);
  const accessError = connected && gcalStatus?.last_error ? googleErrorText(gcalStatus.last_error) : null;
  const connectError = gcalConnectError ? googleErrorText(gcalConnectError) : null;
  const working = connected && !accessError;
  const connectLabel = gcalConnecting ? "Abrindo o Google…" : "Conectar de novo";

  let statusRow: ReactNode;
  if (gcalStatus === null && gcalStatusFailed) {
    statusRow = (
      <>
        <StatusLine tone="muted">Não foi possível verificar a conexão com o Google.</StatusLine>
        <Button variant="outline" size="sm" className={quietButtonClass} onClick={fetchGcalStatus}>
          <RefreshCw />
          Tentar de novo
        </Button>
      </>
    );
  } else if (gcalStatus === null) {
    statusRow = <Skeleton className="h-5 w-64" />;
  } else if (connected) {
    statusRow = (
      <>
        <StatusLine tone={accessError ? "warning" : "success"} detail={gcalStatus.email}>
          {accessError ? "Sem acesso ao calendário" : "Conectado"}
        </StatusLine>
        <Button
          variant="outline"
          size="sm"
          className={quietButtonClass}
          onClick={handleGcalDisconnect}
          disabled={gcalLoading}
        >
          {gcalLoading ? "Desconectando…" : "Desconectar"}
        </Button>
      </>
    );
  } else {
    statusRow = (
      <>
        <StatusLine tone="muted">Não conectado</StatusLine>
        <Button size="sm" onClick={handleGcalConnect} disabled={gcalConnecting}>
          {gcalConnecting ? "Abrindo o Google…" : "Conectar Google Calendar"}
        </Button>
      </>
    );
  }

  return (
    <>
      <div className="space-y-4 p-6">
        {connectError && (
          <Alert variant="destructive" className="text-foreground">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>{connectError.title}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{connectError.description}</p>
              {/* Desligada, o botão principal já liga; com o aviso de acesso perdido, o botão está nele */}
              {connected && !accessError && (
                <Button
                  size="sm"
                  variant="outline"
                  className={quietButtonClass}
                  onClick={handleGcalConnect}
                  disabled={gcalConnecting}
                >
                  {connectLabel}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        {accessError && (
          <Alert className="border-amber-500/50 bg-amber-500/10 [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>{accessError.title}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{accessError.description}</p>
              <Button size="sm" onClick={handleGcalConnect} disabled={gcalConnecting}>
                {connectLabel}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">{statusRow}</div>
      </div>
      <div className="border-t border-border p-6">
        <p className="text-sm font-medium">Com o Google Calendar conectado:</p>
        <ul className="mt-3 space-y-2.5 text-sm text-muted-foreground">
          {GOOGLE_CALENDAR_EFFECTS.map((text) => (
            <li key={text} className="flex gap-2.5">
              <Check
                aria-hidden="true"
                className={cn("mt-0.5 h-4 w-4 shrink-0", working ? "text-success" : "text-muted-foreground")}
              />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

export default function MinhaConta() {
  const { data, error, refetch } = useUsage();
  const entitlements = data?.entitlements;
  const { state, product } = pickCrmSubscription(entitlements);
  const planCode = product?.plan_code ?? null;

  // Leituras de apoio: se falharem, a página continua (sem e-mail; nome do plano a partir do código)
  const accountQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => api.auth.me(),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const plansQuery = useQuery({
    queryKey: ["core-plans", "crm"],
    queryFn: () => api.core.getPlans("crm"),
    enabled: Boolean(planCode),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const planName = planCode ? planDisplayName(planCode, plansQuery.data) : null;
  const status = planStatus(state, formatLongDate(product?.current_period_end));
  const groups = buildIncludedGroups(entitlements?.limits as Record<string, unknown> | undefined);
  const email = accountQuery.data?.email;

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Minha conta</h1>
        {accountQuery.isPending ? (
          <Skeleton className="h-5 w-56" />
        ) : email ? (
          <p className="text-sm text-muted-foreground">{email}</p>
        ) : null}
      </header>

      <AccountSection title="Seu plano" description="O plano desta conta e até quando ele está ativo.">
        {/* Ao tentar de novo, o hook limpa o erro e a secção volta ao esqueleto até chegar a resposta */}
        {error && !data ? (
          <div className="flex flex-col items-start gap-3 p-6 text-sm text-muted-foreground">
            <p>Não foi possível carregar o seu plano.</p>
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={refetch}>
              <RefreshCw />
              Tentar de novo
            </Button>
          </div>
        ) : !data ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-5 p-6">
            <div className="space-y-3">
              <Skeleton className="h-8 w-36" />
              <Skeleton className="h-5 w-60" />
            </div>
            <Skeleton className="h-9 w-44" />
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-5 p-6">
            <div className="space-y-2.5">
              <p className="text-3xl font-semibold leading-none tracking-tight">{planName ?? "Sem plano"}</p>
              <StatusLine tone={status.tone}>{status.text}</StatusLine>
            </div>
            <Button asChild variant="outline" size="sm" className={quietButtonClass}>
              <Link to="/assinatura">{state === "none" ? "Escolher um plano" : "Gerenciar assinatura"}</Link>
            </Button>
          </div>
        )}
      </AccountSection>

      <AccountSection
        title="O que o plano inclui"
        description="Quanto você pode usar de cada recurso. Os limites por dia, semana ou mês recomeçam a cada período."
      >
        {!data ? (
          error ? (
            <p className="p-6 text-sm text-muted-foreground">Os recursos do plano aparecem aqui quando o plano carregar.</p>
          ) : (
            <div className="space-y-4 p-6">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="flex items-start justify-between gap-6">
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-4 w-full max-w-sm" />
                  </div>
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          )
        ) : groups.length ? (
          <>
            <div className="divide-y divide-border">
              {groups.map((group) => (
                <div key={group.title}>
                  <h3 className="border-b border-border bg-muted/40 px-6 py-2.5 text-sm font-medium text-muted-foreground">
                    {group.title}
                  </h3>
                  <dl className="divide-y divide-border px-6">
                    {group.rows.map((row) => (
                      <div key={row.key} className="flex items-start justify-between gap-6 py-4">
                        <dt className="min-w-0">
                          <span className="block text-sm font-medium">{row.label}</span>
                          <span className="mt-0.5 block text-sm text-muted-foreground">{row.description}</span>
                        </dt>
                        <dd
                          className={cn(
                            "shrink-0 text-right text-sm tabular-nums",
                            row.included ? "font-semibold" : "text-muted-foreground",
                          )}
                        >
                          {row.value}
                          {row.unit && (
                            <span className="block text-xs font-normal text-muted-foreground">{row.unit}</span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
              <p className="text-sm text-muted-foreground">Quer saber quanto já usou de cada recurso?</p>
              <Button asChild variant="outline" size="sm" className={quietButtonClass}>
                <Link to="/uso-do-plano">Ver uso do plano</Link>
              </Button>
            </div>
          </>
        ) : (
          <p className="p-6 text-sm text-muted-foreground">Este plano não tem limites informados.</p>
        )}
      </AccountSection>

      <AccountSection title="Google Calendar" description="Conecte a sua agenda do Google aos compromissos do CRM.">
        <GoogleCalendarPanel />
      </AccountSection>
    </div>
  );
}
