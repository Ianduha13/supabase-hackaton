import { TableroWeb } from "@/components/comunicador/TableroWeb";

export default async function TableroPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  return <TableroWeb codigo={codigo} />;
}
