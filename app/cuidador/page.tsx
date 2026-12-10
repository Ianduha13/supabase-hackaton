import type { Metadata } from "next";
import { CaregiverAlert } from "@/components/CaregiverAlert";

export const metadata: Metadata = {
  title: "Cuidador — alerta urgente · Hablá con un toque",
};

export default function CuidadorPage() {
  return <CaregiverAlert />;
}
