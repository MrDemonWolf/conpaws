import { DesignSystemPage } from "@/components/design-system-page";
import { pageMetadata } from "@/lib/root-metadata";

export const metadata = pageMetadata({
  title: "Design system",
  description:
    "The colors, typography, components and accessibility principles behind the ConPaws website, with separate guidance for native platforms.",
  path: "/design-system",
});

export default function DesignSystem() {
  return <DesignSystemPage />;
}
