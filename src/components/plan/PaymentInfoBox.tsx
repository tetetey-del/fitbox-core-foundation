import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { isCloudSession } from "@/lib/cloud/bookings";
import { getPaymentInfoForBox, hasPaymentInfo, type PaymentInfo } from "@/lib/cloud/platform";

/** Cómo pagarle a Kinflow (transferencia / Bizum). Solo lo ve la dueña, y solo si la plataforma cargó los datos. */
export function PaymentInfoBox({ className = "" }: { className?: string }) {
  const { currentTenant, currentUser } = useAuth();
  const [info, setInfo] = useState<PaymentInfo | null>(null);
  const tenantId = currentTenant?.id;
  const isOwner = currentUser?.role === "admin";

  useEffect(() => {
    if (!tenantId || !isOwner || !isCloudSession()) return;
    let alive = true;
    void getPaymentInfoForBox(tenantId).then((p) => alive && setInfo(p));
    return () => {
      alive = false;
    };
  }, [tenantId, isOwner]);

  if (!isOwner || !hasPaymentInfo(info)) return null;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copiado");
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  return (
    <div className={`space-y-1 rounded-md border border-border bg-background/60 p-3 text-sm ${className}`}>
      <div className="font-medium">Cómo pagar</div>
      {info.iban && (
        <div className="flex flex-wrap items-center gap-x-2">
          <span>
            <span className="text-muted-foreground">Transferencia:</span> <span className="font-mono">{info.iban}</span>
            {info.holder && <span className="text-muted-foreground"> · a nombre de {info.holder}</span>}
          </span>
          <button type="button" aria-label="Copiar IBAN" onClick={() => copy(info.iban!)} className="text-muted-foreground hover:text-foreground">
            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}
      {info.bizum && (
        <div className="flex flex-wrap items-center gap-x-2">
          <span>
            <span className="text-muted-foreground">Bizum:</span> {info.bizum}
          </span>
          <button type="button" aria-label="Copiar número de Bizum" onClick={() => copy(info.bizum!)} className="text-muted-foreground hover:text-foreground">
            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}
      {info.note && <div className="text-muted-foreground">{info.note}</div>}
    </div>
  );
}
