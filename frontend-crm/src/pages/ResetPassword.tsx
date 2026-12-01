import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { AuthField, AuthHeader, AuthLink, AuthNotice, AuthSubmit } from "../components/auth/AuthForm";
import { api } from "../services/api";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (password !== confirm) {
      setErr("As senhas não coincidem.");
      return;
    }
    if (password.length < 6) {
      setErr("A senha deve ter pelo menos 6 caracteres.");
      return;
    }
    setLoading(true);
    try {
      await api.auth.resetPassword(token, password);
      navigate("/login?reset=1");
    } catch (e: any) {
      setErr(e?.message ?? "Link expirado ou inválido.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <>
        <AuthHeader title="Link inválido" description="Falta o código deste link. Peça um novo." />
        <AuthLink to="/forgot-password">Pedir novo link</AuthLink>
      </>
    );
  }

  return (
    <>
      <AuthHeader title="Nova senha" description="Defina a senha com que vai entrar." />
      <form onSubmit={onSubmit} className="space-y-5">
        <AuthField
          label="Nova senha"
          type="password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); if (err) setErr(null); }}
          hint="mínimo de 6 caracteres"
          autoComplete="new-password"
          autoFocus
          required
        />
        <AuthField
          label="Confirmar nova senha"
          type="password"
          value={confirm}
          onChange={(e) => { setConfirm(e.target.value); if (err) setErr(null); }}
          autoComplete="new-password"
          required
        />
        {err && <AuthNotice kind="error">{err}</AuthNotice>}
        <AuthSubmit disabled={loading}>{loading ? "Salvando…" : "Definir nova senha"}</AuthSubmit>
      </form>
    </>
  );
}
