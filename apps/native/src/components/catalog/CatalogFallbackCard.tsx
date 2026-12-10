import { Button, Card, Text } from "@/components/ui";

export function CatalogFallbackCard({
  title,
  body,
  importLabel,
  createLabel,
  onImport,
  onCreate,
  focusable,
}: {
  title: string;
  body: string;
  importLabel: string;
  createLabel: string;
  onImport: () => void;
  onCreate: () => void;
  /** False only for a pretend card inside a how-to picture. */
  focusable?: boolean;
}) {
  return (
    <Card className="mx-4 mt-4 gap-2">
      <Text variant="headline">{title}</Text>
      <Text variant="caption" className="text-muted-foreground">
        {body}
      </Text>
      <Button
        onPress={onImport}
        variant="outline"
        className="mt-1 w-full"
        focusable={focusable}
      >
        {importLabel}
      </Button>
      <Button
        onPress={onCreate}
        variant="ghost"
        className="w-full"
        focusable={focusable}
      >
        {createLabel}
      </Button>
    </Card>
  );
}
