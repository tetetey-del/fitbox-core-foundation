import { createFileRoute } from "@tanstack/react-router";
import { DemoChooser } from "./demo";

/** Demo personalizada para Old School Gym (Alcúdia): sus horarios, el Reto 6 semanas, su logo y cuotas con recordatorio. */
export const Route = createFileRoute("/demo_/oldschool")({
  head: () => ({ meta: [{ title: "Old School Gym en Kinflow" }, { name: "robots", content: "noindex" }] }),
  component: () => <DemoChooser country="oldschool" />,
});
