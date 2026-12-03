import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { AuthError } from "@/lib/services/auth.service";
import { cloudResetWithCode } from "@/lib/cloud/auth";
import { sessionStore } from "@/lib/storage/session";
import { AuthShell, ErrorBox, Field } from "./login";

export const Route = createFileRoute("/recuperar")({
  head: () => ({
    meta: [
      { title: "Recuperar contraseña — Kinflow" },
      { name: "description", content: "Recupera el acceso a tu cuenta Kinflow." },
    ],
  }),
  component: RecoverPage,
});

function RecoverPage() {
  const navigate = useNavigate();
  const { requestPasswordReset, resetPassword, _setSession } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Gimnasio real: contraseña cambiada pero la cuenta aún no está en ningún gimnasio.
  const [noGym, setNoGym] = useState(false);

  const requestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await requestPasswordReset(email);
      if (res.cloud) {
        setEmailSent(true);
        setCode("");
        return;
      }
      setIssuedCode(res.code);
      setStep(2);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "No se pudo enviar el código");
    } finally {
      setLoading(false);
    }
  };

  const doCloudReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await cloudResetWithCode(email, code, newPassword);
      if (!session) {
        setNoGym(true);
        return;
      }
      sessionStore.write(session);
      _setSession(session);
      navigate({ to: session.role === "member" ? "/feed" : "/dashboard" });
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "No se pudo cambiar la contraseña");
    } finally {
      setLoading(false);
    }
  };

  const doReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await resetPassword(email, code, newPassword);
      setStep(3);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "No se pudo restablecer la contraseña");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Recuperar contraseña"
      subtitle="Te ayudamos a elegir una contraseña nueva."
    >
      {emailSent && noGym && (
        <div className="space-y-3 text-sm">
          <p className="font-medium">Contraseña cambiada.</p>
          <p>
            Tu cuenta todavía no está unida a ningún gimnasio. Abre la invitación que te mandó tu gimnasio y elige{" "}
            <strong>“¿Ya tienes cuenta en Kinflow? Entra y únete”</strong> con tu email y esta contraseña.
          </p>
          <p className="text-xs text-muted-foreground">Si la invitación caducó, pídele al gimnasio que te la reenvíe.</p>
        </div>
      )}

      {emailSent && !noGym && (
        <form onSubmit={doCloudReset} className="space-y-4">
          <p className="text-sm">
            Si hay una cuenta con <strong>{email}</strong>, te llegó un email con un <strong>código</strong>. Escríbelo aquí
            junto con tu contraseña nueva. (También puedes tocar el botón del email.)
          </p>
          <p className="text-xs text-muted-foreground">
            Si pediste varios, usa el del último email. Si no lo ves en unos minutos, revisa la carpeta de spam.
          </p>
          <Field label="Código del email">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              className="font-mono tracking-widest text-center"
            />
          </Field>
          <Field label="Nueva contraseña" hint="Mínimo 8 caracteres.">
            <PasswordInput
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" className="w-full h-10" disabled={loading || code.length < 6}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Guardar y entrar"}
          </Button>
          <button
            type="button"
            onClick={() => {
              setEmailSent(false);
              setError(null);
            }}
            className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
          >
            No me llegó: pedir otro
          </button>
        </form>
      )}

      {step === 1 && !emailSent && (
        <form onSubmit={requestCode} className="space-y-4">
          <Field label="Email">
            <Input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" className="w-full h-10" disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enviar código"}
          </Button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={doReset} className="space-y-4">
          {issuedCode && (
            <div className="flex items-start gap-2 rounded-md border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-3 py-2 text-xs">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#14B8A6]" strokeWidth={1.5} />
              <div>
                <div className="font-medium">Modo demo</div>
                <div className="text-muted-foreground mt-0.5">
                  Como no enviamos emails reales, tu código es{" "}
                  <span className="font-mono font-semibold text-foreground">{issuedCode}</span>
                </div>
              </div>
            </div>
          )}
          <Field label="Código de 6 dígitos">
            <Input
              inputMode="numeric"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              className="font-mono tracking-widest text-center"
            />
          </Field>
          <Field label="Nueva contraseña" hint="Mínimo 8 caracteres.">
            <PasswordInput
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>Atrás</Button>
            <Button type="submit" className="flex-1 h-10" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Restablecer contraseña"}
            </Button>
          </div>
        </form>
      )}

      {step === 3 && (
        <div className="space-y-4 text-center">
          <p className="text-sm">Contraseña actualizada correctamente.</p>
          <Button className="w-full h-10" onClick={() => navigate({ to: "/login" })}>
            Ir a iniciar sesión
          </Button>
        </div>
      )}

      <div className="mt-4 text-xs text-center text-muted-foreground">
        <Link to="/login" className="hover:text-foreground">Volver al inicio de sesión</Link>
      </div>
    </AuthShell>
  );
}
