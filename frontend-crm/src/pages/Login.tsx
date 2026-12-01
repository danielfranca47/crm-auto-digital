import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AuthField, AuthHeader, AuthLink, AuthNotice, AuthSubmit } from "../components/auth/AuthForm";
import { api } from "../services/api";

export default function Login() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const justRegistered = searchParams.get("registered") === "1";
  const justReset = searchParams.get("reset") === "1";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      await api.auth.login(email, password);
      await api.auth.me();
      window.location.href = "/";
    } catch (e: any) {
      setErr(e?.message ?? "Falha ao entrar");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeader title="Entrar" description="Acesse o CRM AutoDigital." />
      {(justRegistered || justReset) && (
        <div className="mb-6">
          <AuthNotice kind="success">
            {justRegistered ? "Conta criada. Entre com o seu email e senha." : "Senha redefinida. Entre com a nova senha."}
          </AuthNotice>
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-5">
        <AuthField
          label="Email"
          type="email"
          placeholder="seu@email.com"
          value={email}
          onChange={(e) => { setEmail(e.target.value); if (err) setErr(null); }}
          autoComplete="username"
          autoFocus
          required
        />
        <AuthField
          label="Senha"
          type="password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); if (err) setErr(null); }}
          autoComplete="current-password"
          required
        />
        <p className="text-sm">
          <AuthLink to="/forgot-password">Esqueci a senha</AuthLink>
        </p>
        {err && <AuthNotice kind="error">{err}</AuthNotice>}
        <AuthSubmit disabled={loading}>{loading ? "Entrando…" : "Entrar"}</AuthSubmit>
      </form>
      <p className="mt-8 text-sm text-muted-foreground">
        Não tem conta?{" "}
        <AuthLink to="/register">Criar conta</AuthLink>
      </p>
    </>
  );
}
