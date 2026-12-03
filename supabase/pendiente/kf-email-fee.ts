// PENDIENTE: agregar este bloque en la Edge Function kf-email (antes de "tipo desconocido") y volver a desplegarla.
// Tipo 'fee': recordatorio de cuota a la socia, con el logo y el color del gimnasio. Lo dispara kf_fee_notices().

if (body.kind === "fee") {
  const { data: rec } = await admin.from("records").select("tenant_id,data").eq("collection", "notifications").eq("id", body.id).maybeSingle();
  if (!rec) return Response.json({ ok: false, info: "sin aviso" });
  const n = rec.data as { userId: string; title: string; body: string };
  const { data: u } = await admin.from("records").select("data").eq("tenant_id", rec.tenant_id).eq("collection", "users").eq("id", n.userId).maybeSingle();
  const email = (u?.data as { email?: string } | undefined)?.email;
  if (!email) return Response.json({ ok: false, info: "sin email" });
  const { data: t } = await admin.from("tenants").select("data").eq("id", rec.tenant_id).maybeSingle();
  const td = (t?.data ?? {}) as TenantData & { slug?: string };
  const box = td.name ?? `tu ${terms(td).place}`;
  const html = layout({
    color: td.brandColor,
    logo: td.appIcon?.["192"] ?? td.appIcon?.["180"],
    boxName: box,
    title: n.title,
    body: `<p>${esc(n.body)}</p>`,
    cta: { label: "Ver mi cuota", url: `${APP}/membresia` },
    footer: `Enviado por ${esc(box)} con Kinflow`,
  });
  return Response.json(await send([email], `${box}: ${n.title.toLowerCase()}`, html));
}
