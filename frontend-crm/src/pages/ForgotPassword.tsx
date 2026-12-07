import { useState } from "react";
import { AuthField, AuthHeader, AuthLink, AuthNotice, AuthSubmit } from "../components/auth/AuthForm";
import { api } from "../services/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      await api.auth.forgotPassword(email);
      setSent(true);
    } catch (e: any) {
      setErr(e?.message ?? "Ocorreu um erro. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeader
        title="Recuperar senha"
        description={sent ? undefined : "Enviamos um link para criar uma nova senha."}
      />
      {sent ? (
        <AuthNotice kind="success">
          <p className="font-medium">Verifique o seu email</p>
          <p className="[overflow-wrap:anywhere]">
            Se {email} tiver uma conta, o link de recuperação chega em breve.
          </p>
        </AuthNotice>
      ) : (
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
        {err && <AuthNotice kind="error">{err}</AuthNotice>}
        <AuthSubmit disabled={loading}>{loading ? "Enviando…" : "Enviar link de recuperação"}</AuthSubmit>
      </form>
      )}
      <p className="mt-8 text-sm text-muted-foreground">
        <AuthLink to="/login">Voltar ao login</AuthLink>
      </p>
    </>
  );
}
