import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComponentDetail } from "@/components/catalog/component-detail";
import { CATALOG_COMPONENTS } from "@/lib/catalog/data";

interface ComponentPageProps {
  params: Promise<{ componentId: string }>;
}

export async function generateMetadata({ params }: ComponentPageProps): Promise<Metadata> {
  const { componentId } = await params;
  const component = CATALOG_COMPONENTS.find((item) => item.id === componentId);
  if (!component) return { title: "Component not found" };
  return {
    title: component.name,
    description: component.primaryFunction,
  };
}

export function generateStaticParams() {
  return CATALOG_COMPONENTS.map((component) => ({ componentId: component.id }));
}

export default async function ComponentDetailPage({ params }: ComponentPageProps) {
  const { componentId } = await params;
  const component = CATALOG_COMPONENTS.find((item) => item.id === componentId);
  if (!component) notFound();
  return <ComponentDetail component={component} catalog={CATALOG_COMPONENTS} />;
}
