import { notFound } from "next/navigation";
import { Menu } from "../../../../components/Menu";

export default async function RestaurantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^R\d+$/.test(id)) notFound();
  return <Menu id={id} />;
}
