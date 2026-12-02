import { getTranslations } from "next-intl/server";
import { Card } from "@systemcraft/design-system/components";

export async function PlaceholderScreen({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const t = await getTranslations("settings");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Card className="p-6 text-sm text-muted-foreground">
        {t("placeholder.body")}
      </Card>
    </div>
  );
}
