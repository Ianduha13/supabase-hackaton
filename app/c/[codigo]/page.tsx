import { CirculoWeb } from "@/components/comunicador/CirculoWeb";

export default async function CirculoPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  return <CirculoWeb codigo={codigo} />;
}
