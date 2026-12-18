/**
 * @file Manual de uso de Kinflow (sección Ayuda). Un manual para el dueño, otro para los coaches
 * y otro para los socios. Los textos usan las palabras que eligió cada lugar (gimnasio, box…;
 * entreno del día o WOD). En los textos, **así** se muestra en negrita.
 */
import type { PlaceTerms } from "@/lib/placeTerms";

export type HelpBlock =
  | { type: "p"; text: string }
  | { type: "steps"; items: string[] }
  | { type: "list"; items: string[] }
  | { type: "tip"; text: string }
  | { type: "img"; src: string; alt: string; phone?: boolean };

export interface HelpSection {
  id: string;
  title: string;
  /** Una línea que resume la sección (va en el índice). */
  summary: string;
  blocks: HelpBlock[];
}

export type HelpAudience = "owner" | "coach" | "member";

const img = (name: string, alt: string, phone = false): HelpBlock => ({
  type: "img",
  src: `/ayuda/${name}.webp`,
  alt,
  phone,
});

export function helpContent(t: PlaceTerms): Record<HelpAudience, HelpSection[]> {
  const place = t.place;
  const wod = t.wod;
  const Wod = t.Wod;

  const owner: HelpSection[] = [
    {
      id: "empezar",
      title: "Primeros pasos",
      summary: `Qué hacer el primer día para dejar tu ${place} listo.`,
      blocks: [
        {
          type: "p",
          text: `Kinflow es la app de tu ${place}: tú la manejas desde el ordenador o el móvil, y tus socios la usan en su móvil para reservar, ver el ${wod} y saber cuándo vence su cuota.`,
        },
        {
          type: "p",
          text: "En **Inicio** tienes una lista de **Primeros pasos**. Síguela en orden y en 15 minutos queda todo listo:",
        },
        {
          type: "steps",
          items: [
            `Pon el logo y el color de tu ${place} (Configuración → Apariencia).`,
            "Crea tus planes y precios (Configuración → Planes y precios).",
            "Crea tus clases y genera el horario (Clases).",
            "Invita a tus primeros socios (Socios → Nuevo socio).",
            `Publica el primer ${t.wodShort.toLowerCase()} o un aviso (Feed).`,
            "Comparte el link de tu app (Configuración → La app de tus socios).",
          ],
        },
        img("o-inicio", "Inicio con los primeros pasos"),
        {
          type: "tip",
          text: "En el ordenador, el menú está a la izquierda. En el móvil, abajo: Inicio, Reservas y Socios, y el resto en el botón **Más**.",
        },
      ],
    },
    {
      id: "configuracion",
      title: `Datos del ${place} y reglas`,
      summary: "Nombre, cómo se reserva, cancelaciones y moneda.",
      blocks: [
        { type: "p", text: `Todo está en **Configuración → Datos del ${place}**. Cuando cambies algo, toca **Guardar cambios**.` },
        {
          type: "list",
          items: [
            `**Nombre** y **¿Cómo lo llamas?**: gimnasio, box, centro o estudio. La app usa esa palabra en todos lados.`,
            "**¿Cómo se organizan las clases?**: **Con reservas** (cada socio reserva desde la app) o **Turnos fijos** (cada socio tiene sus días y horarios; todos los planes).",
            "**Cancelar sin cargo hasta**: cuántas horas antes de la clase pueden cancelar sin perder la clase.",
            "**Con menos antelación**: eliges si pueden cancelar igual (se les descuenta la clase y el lugar pasa a la lista de espera) o si ya no pueden cancelar (te avisan y tú los quitas desde la clase: el lugar pasa solo a la lista de espera).",
            "**Cuando se libera un lugar (lista de espera)**: **Se apunta sola la primera de la lista** (por defecto; le llega el aviso \"¡Ya tienes plaza!\") o **Se le ofrece y tiene que confirmarlo** en 15, 30 o 60 minutos. Si la lista le da el lugar a alguien cuando ya falta menos que el plazo de cancelación, esa persona puede cancelar sin que se le descuente.",
            "**Más de una clase por día**: si está apagado, cada socio puede reservar una sola clase de cada actividad por día.",
            "**Cuándo pueden reservar**: **Hasta X días antes** (cada día se abre un día más) o **Por semana** (la semana siguiente se abre entera el día que elijas, desde las 00:00, y a los socios les llega un aviso a las 8:00).",
            `**Moneda** y **Visibilidad del ${wod}**: si los socios lo ven al publicarlo, al día siguiente o nunca.`,
          ],
        },
        img("o-datos", `Datos del ${place}`),
      ],
    },
    {
      id: "apariencia",
      title: "Logo, colores y link de la app",
      summary: "Tu marca en la app y en el móvil de tus socios.",
      blocks: [
        {
          type: "steps",
          items: [
            "Ve a **Configuración → Apariencia**.",
            "Elige un **tema**: define el fondo y el color de los **botones**. En cada tarjeta ves el botón con su color y, al lado, un puntito con el color de acento. Por ejemplo, **Flow Amarillo** es el fondo petróleo de Kinflow con botones amarillos, ideal si tu marca es negra y amarilla.",
            "Si quieres, cambia el **color de acento**: el color de los detalles (subrayados, marcas destacadas). Si lo dejas vacío, usa el del tema.",
            "Sube tu **logo** (PNG o JPG; mejor con fondo transparente).",
            "Revisa el **Ícono de la app**: así lo verán tus socios en la pantalla de inicio. Puedes cambiar el tamaño del logo y el fondo.",
            "Toca **Guardar apariencia**.",
          ],
        },
        img("o-apariencia", "Apariencia"),
        {
          type: "p",
          text: `En **La app de tus socios** está el **link** para compartir por WhatsApp o Instagram. Al instalar la app desde ese link, les queda con el logo y el nombre de tu ${place}.`,
        },
        {
          type: "tip",
          text: "Si cambias el logo después, quien ya tenía la app en el iPhone tiene que borrar el ícono y volver a añadirlo para ver el nuevo.",
        },
      ],
    },
    {
      id: "planes",
      title: "Planes y precios",
      summary: "Las cuotas que vendes: ilimitado, por clases, bonos…",
      blocks: [
        { type: "p", text: "En **Configuración → Planes y precios** creas las cuotas que puedes asignar a tus socios. Toca **Nuevo plan**:" },
        {
          type: "list",
          items: [
            "**Tipo**: **Ilimitado** (todas las clases que quiera), **Créditos** (un bono con un número de clases) o **Veces por semana** (por ejemplo, 2 veces por semana, sin contar clases).",
            "**Precio**: 0 = gratis (por ejemplo, la clase de prueba).",
            "**Duración**: en días, semanas o meses. Ejemplos: 1 mes, 3 meses (trimestral), 30 días (un bono), 1 semana (semana de prueba).",
            "**Clases incluidas**: solo en los planes por créditos.",
            "**Máximo de reservas por semana**: cuántas clases pueden reservar por semana (de lunes a domingo) por su cuenta. 0 = sin límite. Tú y los coaches podéis apuntarlos igual, por ejemplo para recuperar una semana que faltaron.",
            "**Solo una vez por persona**: para la clase de prueba.",
            "**Incluye entreno personalizado**: los socios con este plan ven Rutinas y se les pueden asignar.",
            "**Plan activo**: si lo apagas, el plan se archiva y ya no se puede asignar (los que lo tienen lo siguen teniendo).",
          ],
        },
        {
          type: "tip",
          text: "**¿8 créditos con máximo 2 por semana o \"2 veces por semana\"?** Las dos dejan venir 2 veces por semana. La diferencia es el total: con **8 créditos** hay un tope de 8 clases en el plan y la socia ve cuántas le quedan; con **Veces por semana** no hay total, solo el límite semanal (en un mes de 5 semanas puede venir 10 veces).",
        },
        img("o-plan-nuevo", "Nuevo plan"),
        img("o-planes", "Lista de planes"),
      ],
    },
    {
      id: "clases",
      title: "Clases y horario",
      summary: "Crear las clases y generar el horario del mes.",
      blocks: [
        {
          type: "p",
          text: "Las clases se arman en dos pasos: primero las **plantillas** (qué clases das) y después **generas** el horario (cuándo las das).",
        },
        {
          type: "steps",
          items: [
            "Ve a **Clases → Plantillas** y toca **Nueva plantilla**.",
            "Pon el nombre (por ejemplo, Funcional), el tipo, el coach por defecto, la duración, el aforo y un color.",
            "Repite con cada clase que das.",
            "Toca **Generar sesiones**: elige la plantilla, los días de la semana, la hora, el aforo, desde y hasta qué fecha, y el coach.",
            "Toca **Generar**. Las clases aparecen en Reservas y tus socios ya pueden reservarlas.",
          ],
        },
        img("o-plantilla", "Nueva plantilla"),
        img("o-generar", "Generar sesiones recurrentes"),
        img("o-clases", "Plantillas de clase"),
        {
          type: "tip",
          text: "En **Sesiones próximas** puedes cambiar una clase suelta (otro coach, otro aforo) o cancelarla. Si cancelas, los socios anotados reciben un aviso y recuperan su clase.",
        },
      ],
    },
    {
      id: "cerrados",
      title: "Festivos y días cerrados",
      summary: "Cerrar un día o unas vacaciones sin tener que borrar clases.",
      blocks: [
        {
          type: "steps",
          items: [
            "Ve a **Clases → Días cerrados**.",
            "Elige el **día** (o **Hasta** para varios días seguidos) y escribe el **motivo** (por ejemplo, Festivo: Inmaculada).",
            "Deja marcado **Publicar un aviso en el Feed** si quieres que todos se enteren.",
            "Toca **Cerrar este día**.",
          ],
        },
        img("o-dias-cerrados", "Días cerrados"),
        {
          type: "list",
          items: [
            "Se cancelan las clases de ese día: los anotados reciben un aviso y recuperan su clase.",
            "El día queda bloqueado: aunque vuelvas a generar el horario, ese día no se crean clases.",
            "¿Quieres dar una clase especial ese día? En la lista, toca **Agregar clase**: solo esa clase se puede reservar y el resto del día sigue cerrado.",
            "¿Te equivocaste? Toca **Abrir**. Las clases que se cancelaron siguen canceladas: vuelve a generar ese día si hace falta.",
          ],
        },
      ],
    },
    {
      id: "entreno",
      title: `${Wod} y Feed`,
      summary: `Publicar el ${wod}, avisos, consejos y recetas.`,
      blocks: [
        {
          type: "p",
          text: `En **Clases → ${Wod}** cargas el entrenamiento de cada día (calentamiento, fuerza, metcon…). Tus socios lo ven en Reservas, arriba de las clases de ese día. Con **Ciclo de programación** (Pro y Business) armas varias semanas de una vez y se van publicando solas.`,
        },
        img("o-entreno", Wod),
        {
          type: "p",
          text: "En **Feed** publicas lo que quieras que vean todos: toca **Nuevo post**, elige el tipo (aviso, consejo, receta…), escribe el título y el texto y, si quieres, añade una imagen. **Fijar arriba** lo deja primero en la lista.",
        },
        img("o-post", "Nuevo post"),
      ],
    },
    {
      id: "reservas",
      title: "Reservas y asistencia",
      summary: "Ver quién viene, pasar lista y gestionar cada clase.",
      blocks: [
        {
          type: "p",
          text: "En **Reservas** ves el calendario de la semana con la ocupación de cada clase. Toca una clase para ver quién está anotado.",
        },
        img("o-reservas", "Calendario de reservas"),
        {
          type: "list",
          items: [
            "**Pasar lista**: toca ✓ al lado de cada socio que vino (check-in).",
            "**Anotar a alguien**: busca al socio y agrégalo. Tú puedes hacerlo en cualquier fecha; los coaches, solo en las clases del día.",
            "**Quitar a alguien**: toca la papelera.",
            "**Cancelar la clase completa**: abajo de todo. Los anotados reciben un aviso y recuperan su clase.",
          ],
        },
        img("o-sesion", "Detalle de una clase"),
        {
          type: "tip",
          text: "Si la clase está llena, el socio entra en **lista de espera**. Cuando se libera un lugar (porque alguien cancela o porque tú lo quitas), por defecto **se apunta solo el primero de la lista** y le llega un aviso. En **Configuración** puedes cambiarlo para que se le ofrezca y tenga 15, 30 o 60 minutos para confirmarlo.",
        },
      ],
    },
    {
      id: "socios",
      title: "Socios",
      summary: "Dar de alta, invitar a la app y ver la ficha de cada socio.",
      blocks: [
        {
          type: "steps",
          items: [
            "Ve a **Socios** y toca **Nuevo socio**.",
            "Elige **Socio/a** o **Coach**.",
            "Completa el nombre y el móvil o el email (con uno alcanza).",
            "Si ya sabes su plan, elígelo. Si ya te pagó, marca **Ya pagó** y el plan arranca hoy; si no, queda **Pendiente de pago**.",
            "Deja marcado **Enviar invitación a la app** por WhatsApp, por email o los dos.",
            "Toca **Crear e invitar**.",
          ],
        },
        img("o-nuevo-socio", "Nuevo socio"),
        {
          type: "p",
          text: "Toca un socio de la lista para abrir su **ficha**: sus datos, las notas de los coaches, su membresía (asignar plan, renovar, cancelar, **Editar fechas** y **Quitar 1 / Sumar 1** clase), sus pagos y su asistencia. Las fechas y las clases solo las cambia la dueña o el dueño.",
        },
        img("o-ficha", "Ficha del socio"),
        img("o-socios", "Lista de socios"),
        {
          type: "tip",
          text: "Si un socio no recibió la invitación, en su ficha toca **Invitar a la app** para mandársela otra vez. Arriba de la lista de socios están las **invitaciones pendientes** (quien todavía no creó su cuenta); las aceptadas quedan plegadas en **Ver todas**.",
        },
      ],
    },
    {
      id: "cuotas",
      title: "Cuotas y pagos",
      summary: "Cobrar, renovar y los avisos automáticos de vencimiento.",
      blocks: [
        {
          type: "p",
          text: "La cuota empieza a contar **cuando registras el pago**, no cuando das de alta al socio. Mientras no pague, figura como **Pendiente de pago** y no puede reservar.",
        },
        {
          type: "steps",
          items: [
            "Abre la ficha del socio y toca **Registrar pago** (o **Renovar**).",
            "Revisa el importe, el método y la fecha.",
            "Deja marcado **Es la cuota de…** para que se active o se renueve el plan.",
            "Revisa **El período nuevo empieza el…** y toca **Registrar**.",
          ],
        },
        img("o-pago", "Registrar pago"),
        {
          type: "list",
          items: [
            "Si paga **antes de que venza**, el período nuevo empieza cuando termina el actual: no pierde días.",
            "Si paga **atrasado**, empieza el día del pago. Puedes cambiar la fecha si lo prefieres.",
          ],
        },
        {
          type: "p",
          text: "**Cambiar las fechas después**: en la ficha, junto a \"Del … al …\", toca **Editar fechas**. Si cambias el inicio, el vencimiento se calcula solo; también puedes cambiarlo a mano (por ejemplo, para alargarlo por vacaciones). Si el inicio queda en el futuro (pagó el viernes y empieza el lunes), la ficha dice **empieza el …** y no puede reservar hasta ese día.",
        },
        {
          type: "p",
          text: "**Avisos automáticos**: a cada socio le llega un aviso (notificación y email) 3 días antes de que venza su cuota, el día que vence y si ya venció. No tienes que hacer nada.",
        },
        {
          type: "p",
          text: "En **Inicio → Cuotas por cobrar** ves quién debe y quién vence pronto. Con el botón de WhatsApp le mandas un recordatorio ya escrito; con **Cobrar** registras el pago.",
        },
        img("o-cuotas", "Cuotas por cobrar"),
      ],
    },
    {
      id: "turnos-fijos",
      title: "Turnos fijos (sin reservas)",
      summary: "Para los que trabajan con días y horarios fijos.",
      blocks: [
        {
          type: "p",
          text: "Si en tu " + place + " cada socio viene siempre los mismos días y a la misma hora, no hace falta que reserve.",
        },
        {
          type: "steps",
          items: [
            "En **Configuración → Datos**, elige **Turnos fijos** y guarda.",
            "En cada plan, pon los **Días por semana** (por ejemplo, 2).",
            "Al asignar el plan a un socio, elige sus días y horarios. Se pueden cambiar en su ficha con **Cambiar turnos**.",
          ],
        },
        {
          type: "p",
          text: "El socio ve **Mis turnos** con sus días, su plan y cuándo vence. Tú ves en **Horario** quién viene a cada clase y pasas lista igual que con reservas.",
        },
      ],
    },
    {
      id: "extras",
      title: "Marcas, retos, rutinas y tienda",
      summary: "Lo que suma comunidad (planes Pro y Business).",
      blocks: [
        {
          type: "list",
          items: [
            "**PRs**: los socios registran sus marcas personales (sentadilla, Fran, 5K…) y hay un ranking.",
            "**Retos**: crea un reto (por ejemplo, 12 clases este mes o baja tu Fran) y los socios se unen y compiten.",
            "**Rutinas**: arma programas de varias semanas y asígnalos a los socios con un plan que incluya entreno personalizado.",
            `**Tienda**: carga productos (agua, proteína, camisetas…); los socios los piden desde la app y los recogen en el ${place}. Tú marcas el pedido como listo, entregado y pagado.`,
            "**Salud**: los socios registran su peso y medidas, y pueden compartirlo con su coach.",
          ],
        },
        img("o-retos", "Retos"),
        img("o-tienda", "Pedidos de la tienda"),
        {
          type: "tip",
          text: "¿No usas alguna de estas partes? Apágala en **Configuración → Módulos** y desaparece del menú para todos.",
        },
        img("o-modulos", "Módulos"),
      ],
    },
    {
      id: "equipo",
      title: "Coaches y sedes",
      summary: "Sumar a tu equipo y, si tienes más de un local, tus sedes.",
      blocks: [
        {
          type: "p",
          text: "Para sumar un coach: **Socios → Nuevo socio → Coach**. Le llega una invitación para crear su cuenta.",
        },
        {
          type: "list",
          items: [
            "Ve las clases del día, pasa lista y anota socios en las clases de hoy.",
            "Deja notas sobre cada socio (por ejemplo, una lesión) que ven los demás coaches y tú.",
            "Publica en el Feed y carga el " + wod + ".",
            "No ve los pagos, los precios ni la configuración.",
          ],
        },
        {
          type: "p",
          text: "**Sedes**: si tienes más de un local, créalas en **Configuración → Sedes** (Pro: hasta 2; Business: sin límite). Cada clase y cada socio se asigna a una sede.",
        },
      ],
    },
    {
      id: "app-socios",
      title: "La app de tus socios",
      summary: "Cómo la instalan en el móvil y qué pueden hacer.",
      blocks: [
        {
          type: "p",
          text: "Tus socios no la descargan de ninguna tienda: se instala desde el navegador con el link de tu " + place + " (o el de su invitación).",
        },
        {
          type: "list",
          items: [
            "**iPhone**: abrir el link en **Safari** → tocar **Compartir** → **Añadir a pantalla de inicio**.",
            "**Android**: abrir el link en **Chrome** → menú ⋮ → **Instalar aplicación** (o **Añadir a pantalla de inicio**).",
          ],
        },
        {
          type: "p",
          text: "Desde la app reservan y cancelan clases, ven el " + wod + ", su plan y sus pagos, y reciben los avisos. Tienen su propia guía en **Ayuda**.",
        },
      ],
    },
    {
      id: "kinflow",
      title: "Tu plan de Kinflow",
      summary: "La prueba gratis, los planes y tus datos.",
      blocks: [
        {
          type: "list",
          items: [
            "Empiezas con **14 días de prueba** del plan Pro.",
            "**Starter** (29 €/mes): hasta 50 socios y 1 coach, con reservas o turnos fijos.",
            "**Pro** (59 €/mes): hasta 150 socios, coaches ilimitados, hasta 2 sedes, marcas, retos, rutinas, tienda y salud.",
            "**Business** (99 €/mes): todo lo del Pro, socios y sedes sin límite, y puesta en marcha acompañada.",
            "Puedes pagar **por mes o por año**. Pagando el año entero tienes un **20 % de descuento**: Starter 278 €, Pro 566 € y Business 950 € al año.",
            "Unos días antes de cada renovación te llega un **mail** y un **aviso arriba en la app** para que hagas la transferencia o el Bizum, con los datos para pagar. En **Configuración → Tu plan** ves si pagas por mes o por año, cuándo se renueva y cómo pagar.",
            "Durante la prueba puedes sumar todos los socios que quieras. Si pasas de 150, te avisamos que al terminarla te corresponde el Business.",
            "Cuando termina la prueba, **elige un plan para que tu app no se pause**. Te avisamos por mail 5 días antes y el mismo día en que termina (con los precios y cómo pagar), además de un aviso en la campanita y arriba en la app.",
          ],
        },
        {
          type: "p",
          text: "Lo ves y lo cambias en **Configuración → Tu plan**. En **Backup y datos** puedes descargar una copia de todo tu " + place + ".",
        },
      ],
    },
    {
      id: "faq",
      title: "Preguntas frecuentes",
      summary: "Las dudas más comunes.",
      blocks: [
        {
          type: "list",
          items: [
            "**Un socio no puede reservar.** Mira su ficha: puede estar **Pendiente de pago**, con la cuota **vencida**, sin créditos, con un plan que **empieza más adelante** o con el **máximo de reservas por semana** ya usado. También puede ser que la clase todavía no esté abierta (según **Cuándo pueden reservar**).",
            "**Un socio quiere cancelar y la app no lo deja.** Si elegiste que con poca antelación **ya no pueden cancelar**, te tiene que avisar a ti: quítalo desde la clase en **Reservas** y el lugar pasa solo a la lista de espera.",
            "**No veo un botón para guardar en una ventana.** Los botones están siempre abajo de la ventana. Si la ventana del navegador es más grande que la pantalla, haz doble clic en la barra de arriba del navegador para que se ajuste.",
            "**Un socio no recibe las notificaciones.** En el iPhone solo llegan si instaló la app en la pantalla de inicio y la abre desde ese ícono. Además tiene que tocar **Activar avisos** (en Mi cuenta). Si ya los tenía activados y dejaron de llegar, basta con que abra la app una vez desde ese ícono: los avisos se vuelven a conectar solos.",
            "**Cambié el logo y en el móvil se ve el viejo.** Borra el ícono de la pantalla de inicio y vuelve a añadirlo.",
            "**Me equivoqué al generar el horario.** En **Clases → Sesiones próximas** puedes cancelar las clases que sobran. Si es un festivo, mejor usa **Días cerrados**.",
            "**Un socio se olvidó la contraseña.** En la pantalla de entrar, que toque **¿Olvidaste tu contraseña?** y le llega un email para cambiarla.",
          ],
        },
      ],
    },
  ];

  const coach: HelpSection[] = [
    {
      id: "coach-inicio",
      title: "Tu día",
      summary: "Las clases de hoy de un vistazo.",
      blocks: [
        {
          type: "p",
          text: "En **Inicio** ves las clases de hoy con cuántos vienen a cada una. Toca una clase para ver la lista.",
        },
        img("c-inicio", "Inicio del coach"),
      ],
    },
    {
      id: "coach-lista",
      title: "Pasar lista",
      summary: "Check-in y anotar socios en la clase de hoy.",
      blocks: [
        {
          type: "steps",
          items: [
            "Toca la clase (en Inicio o en **Reservas**).",
            "Toca ✓ al lado de cada socio que vino.",
            "Si alguien vino sin reservar, anótalo desde la misma pantalla (solo en las clases de hoy).",
          ],
        },
        img("c-sesion", "Lista de una clase"),
      ],
    },
    {
      id: "coach-notas",
      title: "Notas de los socios",
      summary: "Lesiones, técnica y lo que el equipo tiene que saber.",
      blocks: [
        {
          type: "p",
          text: "En **Socios** abre la ficha de un socio y escribe una nota en **Notas de los coaches** (por ejemplo, «Le molesta el hombro: nada de overhead»). Si eliges un ejercicio, el aviso aparece en la clase el día que ese ejercicio esté en el " + wod + ". Las notas solo las ven el dueño y los coaches.",
        },
      ],
    },
    {
      id: "coach-entreno",
      title: `${Wod}, Feed y rutinas`,
      summary: "Lo que puedes publicar.",
      blocks: [
        {
          type: "list",
          items: [
            `**${Wod}**: en **Clases → ${Wod}** cargas el entrenamiento de cada día.`,
            "**Feed**: toca **Nuevo post** para publicar un aviso, un consejo o una receta.",
            "**Rutinas** (si tu " + place + " las usa): arma programas y asígnalos a los socios.",
          ],
        },
      ],
    },
    {
      id: "coach-app",
      title: "Tener la app en el móvil",
      summary: "Instalarla y recibir avisos.",
      blocks: [
        {
          type: "list",
          items: [
            "**iPhone**: abre la app en **Safari** → **Compartir** → **Añadir a pantalla de inicio**.",
            "**Android**: abre la app en **Chrome** → menú ⋮ → **Instalar aplicación**.",
          ],
        },
      ],
    },
  ];

  const member: HelpSection[] = [
    {
      id: "instalar",
      title: "Instala la app en tu móvil",
      summary: "Para tenerla a un toque, como cualquier app.",
      blocks: [
        { type: "p", text: "No hace falta descargarla de ninguna tienda. Abre el link que te mandó tu " + place + " y:" },
        {
          type: "list",
          items: [
            "**iPhone**: en **Safari**, toca **Compartir** (el cuadrado con la flecha) → **Añadir a pantalla de inicio** → **Añadir**.",
            "**Android**: en **Chrome**, toca el menú ⋮ → **Instalar aplicación** (o **Añadir a pantalla de inicio**).",
          ],
        },
        {
          type: "tip",
          text: "Después, entra siempre desde el ícono. En el iPhone, los avisos solo llegan si usas la app desde la pantalla de inicio.",
        },
      ],
    },
    {
      id: "donde",
      title: "Dónde está cada cosa",
      summary: "El menú de abajo, en dos minutos.",
      blocks: [
        {
          type: "list",
          items: [
            `**Feed**: las novedades del ${place} (avisos, consejos, recetas) y tu próxima clase.`,
            "**Reservas**: el calendario de clases para reservar o cancelar.",
            `**Tienda**: lo que vende tu ${place} (si tiene tienda).`,
            "**Más**: tu **Membresía** (plan, clases y pagos), **Retos**, **Mis marcas** y **Rutinas**.",
            "Arriba a la derecha, tu foto: **Mi cuenta** (tus datos y los avisos) y **Ayuda**.",
          ],
        },
        img("m-feed", "Feed", true),
        img("m-mas", "Más", true),
      ],
    },
    {
      id: "reservar",
      title: "Reservar una clase",
      summary: "Elegir el día, la clase y confirmar.",
      blocks: [
        {
          type: "steps",
          items: [
            "Ve a **Reservas**.",
            "Elige el día arriba (con las flechas pasas a la semana siguiente).",
            "Toca la clase que quieras.",
            "Toca **Confirmar**. Listo: aparece en **Mis próximas clases**.",
          ],
        },
        img("m-reservas2", "Clases del día", true),
        img("m-reservar", "Confirmar reserva", true),
        {
          type: "list",
          items: [
            "**Si la clase está llena**, entras en **lista de espera**. Si se libera un lugar, te avisamos: según tu gimnasio, quedas apuntado directamente o tienes unos minutos para confirmarlo desde Reservas.",
            "**Para cancelar**, toca **Cancelar** en Mis próximas clases. Si cancelas con poca antelación, según tu gimnasio la clase se descuenta igual o ya no se puede cancelar desde la app (en ese caso, avisa a tu gimnasio).",
            "**Si tu plan tiene un máximo por semana** (por ejemplo, 2), la semana va de lunes a domingo. Si quieres venir otro día, pídeselo a tu gimnasio.",
            `**Arriba de las clases** está el ${wod}, para saber qué toca.`,
          ],
        },
      ],
    },
    {
      id: "membresia",
      title: "Tu plan y tus pagos",
      summary: "Cuántas clases te quedan y cuándo vence.",
      blocks: [
        {
          type: "p",
          text: "En **Más → Membresía** ves tu plan, las clases que te quedan, hasta cuándo está vigente y tus pagos. Unos días antes de que venza te llega un aviso para renovarlo.",
        },
        img("m-membresia", "Mi membresía", true),
        {
          type: "tip",
          text: `Si tu plan dice **Pendiente de pago**, empieza a correr cuando el ${place} registre tu pago. Hasta entonces no puedes reservar. Si dice **Empieza el…**, ya está pagado y puedes reservar desde ese día.`,
        },
      ],
    },
    {
      id: "cuenta",
      title: "Tus datos y los avisos",
      summary: "Completar tu perfil y activar las notificaciones.",
      blocks: [
        {
          type: "p",
          text: `En **Mi cuenta** (tu foto, arriba a la derecha) completas tus datos: foto, fecha de nacimiento, DNI, dirección y un contacto de emergencia. Tu ${place} los necesita por si pasa algo.`,
        },
        {
          type: "p",
          text: "Ahí mismo toca **Activar avisos** para recibir las notificaciones: lugar libre en la lista de espera, clases canceladas, tu cuota y las novedades.",
        },
        img("m-mi-cuenta", "Mi cuenta", true),
      ],
    },
    {
      id: "socio-faq",
      title: "Preguntas frecuentes",
      summary: "Si algo no te funciona.",
      blocks: [
        {
          type: "list",
          items: [
            "**No puedo reservar.** Puede que tu cuota esté vencida o pendiente de pago, que no te queden clases, que ya hayas usado tus clases de esta semana o que esa semana todavía no esté abierta. Te lo dice la app al intentar reservar.",
            "**Me apuntaron solo/a desde la lista de espera y no puedo ir.** Cancela desde Reservas. Si te dieron el lugar cuando ya faltaba poco para la clase, no se te descuenta.",
            "**No me llegan los avisos.** Entra desde el ícono de la pantalla de inicio y toca **Activar avisos** en Mi cuenta. Si ya pone «Activadas», con abrir la app desde ese ícono se vuelven a conectar solos.",
            "**Olvidé mi contraseña.** En la pantalla de entrar, toca **¿Olvidaste tu contraseña?** y te llega un email.",
            `**Otra duda.** Habla con tu ${place}: ellos manejan tu plan y tus clases.`,
          ],
        },
      ],
    },
  ];

  return { owner, coach, member };
}
