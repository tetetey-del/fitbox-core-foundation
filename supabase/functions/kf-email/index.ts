// Kinflow: envía emails con Resend. La llama la base de datos (pg_net) con el secreto compartido.
// Tipos: new_box (aviso a la plataforma), welcome (bienvenida al dueño de un box nuevo),
// invitation (invitación), trial_ending (prueba por terminar), fee (recordatorio de cuota a la socia),
// charge_due (le toca pagar Kinflow: aviso a la dueña y a la plataforma), trial_ended (terminó la prueba).
// Cada lugar elige cómo llamarse (gimnasio, box, centro, estudio): los textos usan esa palabra.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const APP = "https://kinflow.es";
const FROM = Deno.env.get("RESEND_FROM") ?? "Kinflow <hola@kinflow.es>";
const FALLBACK_FROM = "Kinflow <onboarding@resend.dev>";
const SUPPORT_WA = "https://wa.me/34613431913";

let sharedSecret = "";
async function secret(): Promise<string> {
  if (sharedSecret) return sharedSecret;
  const { data, error } = await admin.rpc("kf_push_config");
  if (error || !data) throw new Error("sin configuración");
  sharedSecret = (data as { secret: string }).secret;
  return sharedSecret;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type TenantData = { name?: string; slug?: string; brandColor?: string; appIcon?: Record<string, string>; settings?: { placeWord?: string } };
function terms(td: TenantData) {
  const w = ["gimnasio", "box", "centro", "estudio"].includes(td.settings?.placeWord ?? "") ? td.settings!.placeWord! : "gimnasio";
  return { place: w, wod: w === "box" ? "WOD del día" : "entreno del día" };
}

function layout(opts: { color?: string; logo?: string; boxName?: string; title: string; body: string; cta?: { label: string; url: string }; footer?: string }) {
  const color = /^#[0-9a-f]{6}$/i.test(opts.color ?? "") ? opts.color! : "#14B8A6";
  const header = opts.logo
    ? `<img src="${esc(opts.logo)}" alt="${esc(opts.boxName)}" width="56" height="56" style="border-radius:12px;display:block;margin:0 auto 8px"/>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f1f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0e2a3a">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="height:6px;background:${color}"></td></tr>
<tr><td style="padding:28px 28px 8px;text-align:center">${header}${opts.boxName ? `<div style="font-size:13px;color:#5b6b73">${esc(opts.boxName)}</div>` : ""}
<h1 style="font-size:20px;margin:8px 0 0">${esc(opts.title)}</h1></td></tr>
<tr><td style="padding:12px 28px 8px;font-size:15px;line-height:1.55">${opts.body}</td></tr>
${opts.cta ? `<tr><td style="padding:12px 28px 24px;text-align:center"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:${color};color:#0e2a3a;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">${esc(opts.cta.label)}</a></td></tr>` : ""}
<tr><td style="padding:16px 28px 24px;font-size:12px;color:#7b8a91;text-align:center;border-top:1px solid #eef2f1">${opts.footer ?? "Enviado con Kinflow · kinflow.es"}</td></tr>
</table></td></tr></table></body></html>`;
}

async function send(to: string[], subject: string, html: string): Promise<{ ok: boolean; info: string }> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { ok: false, info: "falta RESEND_API_KEY" };
  const post = (from: string) =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html, reply_to: "hola.kinflow@gmail.com" }),
    });
  let res = await post(FROM);
  if (!res.ok && (res.status === 403 || res.status === 422)) {
    const first = await res.text();
    res = await post(FALLBACK_FROM);
    if (!res.ok) return { ok: false, info: `${first} | ${await res.text()}` };
    return { ok: true, info: "enviado (remitente de Resend)" };
  }
  return { ok: res.ok, info: res.ok ? "enviado" : await res.text() };
}

async function platformEmails(): Promise<string[]> {
  const { data } = await admin.from("platform_admins").select("email");
  return (data ?? []).map((r: { email: string }) => r.email);
}

async function ownerEmails(tenantId: string): Promise<string[]> {
  const { data: tus } = await admin.from("tenant_users").select("user_id").eq("tenant_id", tenantId).eq("role", "admin");
  const out: string[] = [];
  for (const tu of tus ?? []) {
    const { data } = await admin.auth.admin.getUserById(tu.user_id);
    if (data?.user?.email) out.push(data.user.email);
  }
  return out;
}

// Anual = 12 meses con 20 % de descuento (igual que src/lib/plans.ts y kf_plan_price).
const PLANS_HTML = `<ul><li><b>Starter</b> · 29 €/mes o 278 €/año · hasta 50 socios, 1 coach, reservas o turnos fijos</li><li><b>Pro</b> · 59 €/mes o 566 €/año · hasta 150 socios, coaches ilimitados, hasta 2 sedes, marcas, retos, rutinas y tienda</li><li><b>Business</b> · 99 €/mes o 950 €/año · socios y sedes sin límite, puesta en marcha acompañada</li></ul>
<p style="font-size:13px;color:#5b6b73">Pagando el año entero tienes un 20 % de descuento.</p>`;
/** Datos para pagarle a Kinflow (los carga la plataforma en /plataforma). Vacío si no hay ninguno. */
async function paymentHtml(): Promise<string> {
  const { data } = await admin.from("platform_settings").select("pay_holder,pay_iban,pay_bizum,pay_note").eq("id", 1).maybeSingle();
  if (!data) return "";
  const rows: string[] = [];
  if (data.pay_iban) rows.push(`<b>Transferencia</b>: ${esc(data.pay_iban)}${data.pay_holder ? ` · a nombre de ${esc(data.pay_holder)}` : ""}`);
  if (data.pay_bizum) rows.push(`<b>Bizum</b>: ${esc(data.pay_bizum)}`);
  if (data.pay_note) rows.push(esc(data.pay_note));
  if (!rows.length) return "";
  return `<div style="margin:12px 0;padding:12px 14px;border-radius:10px;background:#f1f5f4;font-size:14px"><div style="font-weight:600;margin-bottom:4px">Cómo pagar</div>${rows.map((r) => `<div>${r}</div>`).join("")}</div>`;
}

/**
 * Link a una pantalla de la app pasando por el link del box (kinflow.es/b/<dirección>?ir=/pantalla):
 * así el login sale con el nombre y el logo de ESE box, aunque en ese móvil se haya entrado antes a otro.
 */
function boxUrl(td: TenantData, path: string): string {
  return td.slug ? `${APP}/b/${encodeURIComponent(td.slug)}?ir=${encodeURIComponent(path)}` : `${APP}${path}`;
}

const PLAN_NAME: Record<string, string> = { starter: "Starter", pro: "Pro", business: "Business" };
const euros = (n: number) => `${Number(n).toLocaleString("es-ES", { maximumFractionDigits: 2 })} €`;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  try {
    const body = await req.json();
    if (!body?.secret || body.secret !== (await secret())) return new Response("No autorizado", { status: 401 });

    if (body.kind === "new_box") {
      const { data: a } = await admin.from("platform_alerts").select("*").eq("id", body.id).maybeSingle();
      if (!a) return Response.json({ ok: false, info: "sin aviso" });
      const to = await platformEmails();
      if (!to.length) return Response.json({ ok: false, info: "sin admins de plataforma" });
      const html = layout({
        title: a.title,
        body: `<p>${esc(a.body ?? "")}</p><p>Arrancó con 14 días de prueba del plan Pro. Ya le llegó el mail de bienvenida.</p>`,
        cta: { label: "Abrir la plataforma", url: `${APP}/plataforma` },
      });
      // A todas las cuentas de la plataforma (Cele y hola.kinflow).
      return Response.json(await send(to, a.title, html));
    }

    if (body.kind === "welcome") {
      const { data: t } = await admin.from("tenants").select("data").eq("id", body.id).maybeSingle();
      if (!t) return Response.json({ ok: false, info: "sin box" });
      const td = (t.data ?? {}) as TenantData;
      const tt = terms(td);
      const to = await ownerEmails(body.id);
      if (!to.length) return Response.json({ ok: false, info: "sin dueño" });
      const { data: owner } = await admin.from("records").select("data").eq("tenant_id", body.id).eq("collection", "users")
        .eq("data->>role", "admin").limit(1).maybeSingle();
      const first = String((owner?.data as { name?: string } | undefined)?.name ?? "").trim().split(/\s+/)[0];
      const box = td.name ?? `tu ${tt.place}`;
      const link = td.slug ? `${APP}/b/${encodeURIComponent(td.slug)}` : null;
      const html = layout({
        title: `¡Bienvenido a Kinflow${first ? `, ${first}` : ""}!`,
        body: `<p>Ya está creado <b>${esc(box)}</b> en Kinflow. Tienes <b>14 días gratis</b> del plan Pro para probarlo todo, sin tarjeta.</p>
<p>Para dejarlo listo, te recomiendo estos pasos:</p>
<ol style="padding-left:20px;margin:0 0 12px">
<li><b>Configuración → Apariencia</b>: sube tu logo y elige tus colores.</li>
<li><b>Configuración → Planes y precios</b>: crea las cuotas que cobras.</li>
<li><b>Clases</b>: carga tu horario semanal y genera las clases.</li>
<li><b>Socios → Nuevo socio</b>: da de alta a tus socios e invítalos a la app por WhatsApp o email.</li>
</ol>
<p>En la sección <b>Ayuda</b> de la app tienes el manual paso a paso, con capturas y en PDF.</p>
${link ? `<p>El link de tu ${esc(tt.place)} para tus socios es <a href="${esc(link)}">${esc(link.replace("https://", ""))}</a>.</p>` : ""}
<p>Cualquier duda, respóndeme este mail o escríbeme por <a href="${SUPPORT_WA}">WhatsApp</a>. Te ayudo a ponerlo en marcha.</p>
<p>¡Gracias por confiar en Kinflow!<br/>Cele</p>`,
        cta: { label: "Entrar a Kinflow", url: boxUrl(td, "/dashboard") },
      });
      return Response.json(await send(to, `Bienvenido a Kinflow: ${box} ya está listo`, html));
    }

    if (body.kind === "invitation") {
      const { data: rec } = await admin.from("records").select("tenant_id,data").eq("collection", "invitations").eq("id", body.id).maybeSingle();
      if (!rec) return Response.json({ ok: false, info: "sin invitación" });
      const inv = rec.data as { email?: string; code: string; role?: string; status?: string };
      if (!inv.email || inv.status !== "pending") return Response.json({ ok: false, info: "sin email o ya usada" });
      const { data: t } = await admin.from("tenants").select("data").eq("id", rec.tenant_id).maybeSingle();
      const td = (t?.data ?? {}) as TenantData;
      const tt = terms(td);
      const box = td.name ?? `tu ${tt.place}`;
      const link = `${APP}/invitacion/${encodeURIComponent(inv.code)}`;
      const coach = inv.role === "coach";
      const html = layout({
        color: td.brandColor,
        logo: td.appIcon?.["192"] ?? td.appIcon?.["180"],
        boxName: box,
        title: coach ? `Te invitan al equipo de ${box}` : `Te invitan a la app de ${box}`,
        body: coach
          ? `<p>Crea tu cuenta de coach para ver las clases del día, marcar asistencia y dejar notas de cada socio.</p>`
          : `<p>Desde la app vas a poder reservar tus clases, ver el ${tt.wod}, tu membresía y tus marcas.</p><p>Crea tu cuenta con este enlace (vale 7 días):</p>`,
        cta: { label: "Crear mi cuenta", url: link },
        footer: `Si el botón no funciona, copia este enlace: ${esc(link)}<br/>Código: <b>${esc(inv.code)}</b> · Enviado por ${esc(box)} con Kinflow`,
      });
      return Response.json(await send([inv.email], `${box}: tu invitación a la app`, html));
    }

    if (body.kind === "trial_ending") {
      const { data: p } = await admin.from("tenant_plans").select("tenant_id,trial_ends_at,status").eq("tenant_id", body.id).maybeSingle();
      if (!p || p.status !== "trial" || !p.trial_ends_at) return Response.json({ ok: false, info: "no está en prueba" });
      const { data: t } = await admin.from("tenants").select("data").eq("id", p.tenant_id).maybeSingle();
      const td = (t?.data ?? {}) as TenantData;
      const tt = terms(td);
      const days = Math.max(1, Math.ceil((new Date(p.trial_ends_at).getTime() - Date.now()) / 86_400_000));
      const end = new Date(p.trial_ends_at).toLocaleDateString("es-ES", { day: "numeric", month: "long" });
      const to = await ownerEmails(p.tenant_id);
      if (!to.length) return Response.json({ ok: false, info: "sin dueño" });
      const html = layout({
        color: td.brandColor,
        logo: td.appIcon?.["192"],
        boxName: td.name,
        title: `Tu prueba de Kinflow termina en ${days} día${days === 1 ? "" : "s"}`,
        body: `<p>¡Hola! La prueba gratis de ${esc(td.name ?? `tu ${tt.place}`)} termina el <b>${esc(end)}</b>.</p>
<p>¿Te está gustando Kinflow? Si tienes alguna duda o algo que quieras distinto, respóndeme este mail o escríbeme por <a href="${SUPPORT_WA}">WhatsApp</a> y lo vemos.</p>
<p>Para seguir usando la app, elige un plan:</p>
${PLANS_HTML}
${await paymentHtml()}
<p>Tus datos quedan guardados: no se pierde nada.</p>`,
        cta: { label: "Ver mi plan", url: boxUrl(td, "/configuracion") },
      });
      return Response.json(await send(to, `Tu prueba de Kinflow termina en ${days} día${days === 1 ? "" : "s"}`, html));
    }

    if (body.kind === "trial_ended") {
      const { data: p } = await admin.from("tenant_plans").select("tenant_id,status").eq("tenant_id", body.id).maybeSingle();
      if (!p || p.status !== "trial") return Response.json({ ok: false, info: "no está en prueba" });
      const { data: t } = await admin.from("tenants").select("data").eq("id", p.tenant_id).maybeSingle();
      const td = (t?.data ?? {}) as TenantData;
      const tt = terms(td);
      const to = await ownerEmails(p.tenant_id);
      if (!to.length) return Response.json({ ok: false, info: "sin dueño" });
      const html = layout({
        color: td.brandColor,
        logo: td.appIcon?.["192"],
        boxName: td.name,
        title: "Tu prueba gratis de Kinflow terminó",
        body: `<p>¡Hola! Hoy terminó la prueba gratis de ${esc(td.name ?? `tu ${tt.place}`)}. Para que tu app no se pause, elige un plan:</p>
${PLANS_HTML}
${await paymentHtml()}
<p>Cuando hagas el pago, lo dejo activo en el momento. Si tienes alguna duda, respóndeme este mail o escríbeme por <a href="${SUPPORT_WA}">WhatsApp</a>.</p>
<p>¡Gracias por confiar en Kinflow!</p>`,
        cta: { label: "Ver mi plan", url: boxUrl(td, "/configuracion") },
      });
      return Response.json(await send(to, "Tu prueba gratis de Kinflow terminó", html));
    }

    if (body.kind === "charge_due") {
      const { data: p } = await admin
        .from("tenant_plans")
        .select("tenant_id,plan,billing_period,next_charge_on")
        .eq("tenant_id", body.id)
        .maybeSingle();
      if (!p?.next_charge_on) return Response.json({ ok: false, info: "sin próximo cobro" });
      const { data: t } = await admin.from("tenants").select("data").eq("id", p.tenant_id).maybeSingle();
      const td = (t?.data ?? {}) as TenantData;
      const { data: amount } = await admin.rpc("kf_plan_charge", { t: p.tenant_id });
      const plan = PLAN_NAME[p.plan as string] ?? "Pro";
      const annual = p.billing_period === "annual";
      const when = new Date(`${p.next_charge_on}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
      const amountTxt = amount != null ? euros(Number(amount)) : "";
      const results: Record<string, unknown> = {};

      const owners = await ownerEmails(p.tenant_id);
      if (owners.length) {
        const html = layout({
          color: td.brandColor,
          logo: td.appIcon?.["192"],
          boxName: td.name,
          title: annual ? "Tu plan anual de Kinflow se renueva pronto" : "Tu plan de Kinflow se renueva pronto",
          body: `<p>¡Hola! Te recuerdo que el <b>${esc(when)}</b> se renueva el plan <b>${esc(plan)}</b> ${annual ? "anual" : "mensual"} de ${esc(td.name ?? "tu gimnasio")}${amountTxt ? `: <b>${esc(amountTxt)}</b>` : ""}.</p>
${(await paymentHtml()) || "<p>Puedes hacer la transferencia o el Bizum como siempre.</p>"}
<p>Si tienes alguna duda o quieres cambiar de plan, respóndeme este mail o escríbeme por <a href="${SUPPORT_WA}">WhatsApp</a>.</p>
<p>¡Gracias por confiar en Kinflow!</p>`,
          cta: { label: "Ver mi plan", url: boxUrl(td, "/configuracion") },
        });
        results.owner = await send(owners, `Tu plan de Kinflow se renueva el ${when}`, html);
      }

      const platform = await platformEmails();
      if (platform.length) {
        const html = layout({
          title: `Toca cobrar: ${td.name ?? "un box"}`,
          body: `<p><b>${esc(td.name ?? "")}</b> · ${esc(plan)} ${annual ? "anual" : "mensual"}${amountTxt ? ` · <b>${esc(amountTxt)}</b>` : ""}</p>
<p>Le toca el <b>${esc(when)}</b>. A la dueña ya le llegó el recordatorio. Cuando te pague, regístralo en la plataforma con <b>Registrar pago</b>.</p>`,
          cta: { label: "Abrir la plataforma", url: `${APP}/plataforma` },
        });
        results.platform = await send(platform, `Toca cobrar: ${td.name ?? "un box"} · ${when}`, html);
      }
      return Response.json({ ok: true, ...results });
    }

    if (body.kind === "fee") {
      const { data: rec } = await admin.from("records").select("tenant_id,data").eq("collection", "notifications").eq("id", body.id).maybeSingle();
      if (!rec) return Response.json({ ok: false, info: "sin aviso" });
      const n = rec.data as { userId: string; title: string; body: string };
      const { data: u } = await admin.from("records").select("data").eq("tenant_id", rec.tenant_id).eq("collection", "users").eq("id", n.userId).maybeSingle();
      const email = (u?.data as { email?: string } | undefined)?.email;
      if (!email) return Response.json({ ok: false, info: "sin email" });
      const { data: t } = await admin.from("tenants").select("data").eq("id", rec.tenant_id).maybeSingle();
      const td = (t?.data ?? {}) as TenantData;
      const box = td.name ?? `tu ${terms(td).place}`;
      const html = layout({
        color: td.brandColor,
        logo: td.appIcon?.["192"] ?? td.appIcon?.["180"],
        boxName: box,
        title: n.title,
        body: `<p>${esc(n.body)}</p>`,
        cta: { label: "Ver mi cuota", url: boxUrl(td, "/membresia") },
        footer: `Enviado por ${esc(box)} con Kinflow`,
      });
      return Response.json(await send([email], `${box}: ${n.title.toLowerCase()}`, html));
    }

    return Response.json({ ok: false, info: "tipo desconocido" });
  } catch (e) {
    console.error(e);
    return new Response("Error", { status: 500 });
  }
});
