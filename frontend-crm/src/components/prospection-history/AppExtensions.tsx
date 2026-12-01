import { useId } from "react";
import { Globe, Instagram, Linkedin, Star, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";

// Os ids e os nomes são os de EXTENSIONS em frontend-admin/src/pages/AdminUsers.tsx.
const EXTENSIONS: { id: string; name: string; description: string; icon: LucideIcon }[] = [
  {
    id: "website_audit",
    name: "Auditoria de Site",
    description: "Verifica se a empresa tem site e sugere o que melhorar.",
    icon: Globe,
  },
  {
    id: "instagram_profile",
    name: "Perfil Instagram",
    description: "Traz os seguidores, a bio e as publicações recentes da empresa.",
    icon: Instagram,
  },
  {
    id: "linkedin_company",
    name: "LinkedIn Empresa",
    description: "Traz o tamanho, o setor e as vagas abertas da empresa.",
    icon: Linkedin,
  },
  {
    id: "google_reviews",
    name: "Avaliações Google",
    description: "Reúne as notas e os comentários da empresa no Google Maps.",
    icon: Star,
  },
];

const contactNumber = (import.meta.env.VITE_WHATSAPP_UPGRADE_NUMBER ?? "").replace(/\D/g, "");

const interestUrl = (name: string) =>
  `https://wa.me/${contactNumber}?text=${encodeURIComponent(
    `Olá! Tenho interesse na extensão ${name} para a minha conta.`
  )}`;

/** Extensões que ainda não existem: servem só para saber quais interessam. */
export function AppExtensions({ enabledIds }: { enabledIds: string[] }) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId}>
      <Card className="p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 id={titleId} className="text-base font-semibold leading-tight">
              Extensões do app
            </h2>
            <Badge variant="secondary">Em breve</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Dados extras sobre as empresas que você encontra. Ainda não estão disponíveis.
          </p>
        </div>

        <ul className="mt-2 divide-y divide-border">
          {EXTENSIONS.map(({ id, name, description, icon: Icon }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 text-sm last:pb-0">
              <div className="flex min-w-0 flex-1 basis-60 gap-3">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-medium">{name}</p>
                  <p className="text-muted-foreground">{description}</p>
                </div>
              </div>
              {enabledIds.includes(id) ? (
                <p className="text-muted-foreground">Liberada na sua conta</p>
              ) : (
                contactNumber && (
                  <Button variant="outline" size="sm" className={quietButtonClass} asChild>
                    <a
                      href={interestUrl(name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Tenho interesse: ${name} (abre o WhatsApp)`}
                    >
                      Tenho interesse
                    </a>
                  </Button>
                )
              )}
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
