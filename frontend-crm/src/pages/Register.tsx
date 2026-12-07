import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthField, AuthHeader, AuthLink, AuthNotice, AuthSubmit } from "../components/auth/AuthForm";
import { api } from "../services/api";

export default function Register() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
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
      await api.auth.register(email, password, name || undefined);
      navigate("/login?registered=1");
    } catch (e: any) {
      setErr(e?.message ?? "Erro ao criar conta. Verifique os dados.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeader title="Criar conta" description="Use o email com que vai entrar no CRM." />
      <form onSubmit={onSubmit} className="space-y-5">
        <AuthField
          label="Nome"
          type="text"
          placeholder="Seu nome"
          value={name}
          onChange={(e) => setName(e.target.value)}
          hint="opcional"
          autoComplete="name"
          autoFocus
        />
        <AuthField
          label="Email"
          type="email"
          placeholder="seu@email.com"
          value={email}
          onChange={(e) => { setEmail(e.target.value); if (err) setErr(null); }}
          autoComplete="username"
          required
        />
        <AuthField
          label="Senha"
          type="password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); if (err) setErr(null); }}
          hint="mínimo de 6 caracteres"
          autoComplete="new-password"
          required
        />
        <AuthField
          label="Confirmar senha"
          type="password"
          value={confirm}
          onChange={(e) => { setConfirm(e.target.value); if (err) setErr(null); }}
          autoComplete="new-password"
          required
        />
        {err && <AuthNotice kind="error">{err}</AuthNotice>}
        <AuthSubmit disabled={loading}>{loading ? "Criando conta…" : "Criar conta"}</AuthSubmit>
      </form>
      <p className="mt-8 text-sm text-muted-foreground">
        Já tem conta?{" "}
        <AuthLink to="/login">Entrar</AuthLink>
      </p>
    </>
  );
}
