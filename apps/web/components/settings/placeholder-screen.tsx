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
        <h2 className="font-display text-3xl tracking-[-0.04em]">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Card className="p-6 text-sm text-muted-foreground">
        {t("placeholder.body")}
      </Card>
    </div>
  );
}
