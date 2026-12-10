import type { PictoId } from "@/components/Picto";

export type Need = {
  id: string;
  icon: PictoId;
  label: string;
  phrase: string;
};

/** The six needs shown on the device and in the demo. */
export const NEEDS: Need[] = [
  { id: "agua", icon: "p-agua", label: "Agua", phrase: "Ma, tengo sed" },
  { id: "comer", icon: "p-comer", label: "Comer", phrase: "Tengo hambre" },
  { id: "bano", icon: "p-bano", label: "Baño", phrase: "Quiero ir al baño" },
  { id: "duele", icon: "p-duele", label: "Me duele", phrase: "Me duele algo" },
  { id: "dormir", icon: "p-dormir", label: "Dormir", phrase: "Tengo sueño" },
  { id: "ayuda", icon: "p-ayuda", label: "Ayuda", phrase: "¡Necesito ayuda!" },
];

export const ANSWERS: Need[] = [
  { id: "si", icon: "p-si", label: "Sí", phrase: "Sí" },
  { id: "no", icon: "p-no", label: "No", phrase: "No" },
  { id: "mas", icon: "p-mas", label: "Más", phrase: "Quiero más" },
];

export const FAMILY: { name: string; avatar: PictoId }[] = [
  { name: "Mamá", avatar: "av-mama" },
  { name: "Papá", avatar: "av-papa" },
  { name: "Abuela", avatar: "av-abuela" },
];
