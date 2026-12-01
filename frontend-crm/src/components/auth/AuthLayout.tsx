import { Outlet } from "react-router-dom";
import { ConversationToLead } from "./ConversationToLead";

/** Estrutura dos ecrãs de acesso. É rota de layout: a cena não volta a animar ao navegar entre eles. */
export default function AuthLayout() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="hidden border-r bg-[hsl(var(--kanban-column))] lg:flex lg:items-center lg:justify-center lg:p-12">
        <ConversationToLead />
      </aside>
      <main className="flex flex-col justify-center bg-background px-6 py-12 sm:px-12 lg:px-16">
        <div className="mx-auto w-full max-w-sm lg:mx-0">
          <p className="mb-10 text-lg font-semibold">AutoDigital</p>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
