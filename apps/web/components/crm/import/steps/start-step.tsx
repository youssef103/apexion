"use client";
import { useTranslations } from "next-intl";

import { useState } from "react";
import {
  Button,
  RadioGroup,
  RadioGroupItem,
} from "@systemcraft/design-system/components";
import type { CrmImportObject } from "@systemcraft/shared";
import { cn } from "@/lib/utils";

const OBJECTS = (
  t: (key: string) => string,
): readonly {
  id: CrmImportObject;
  title: string;
  description: string;
}[] => [
  {
    id: "contact",
    title: t("contacts"),
    description: t("peopleTheirEmailsAndPhonesUnderACompany"),
  },
  {
    id: "opportunity",
    title: t("opportunities"),
    description: t("dealsWithAnAmountAndAStageInYourPipeline"),
  },
  {
    id: "company",
    title: t("companies"),
    description: t("businessesWithTheirAddressAndWebsite"),
  },
];

/** The wizard's first screen: pick an object to import, over the run history. */
export function StartStep({
  onStart,
}: {
  onStart: (object: CrmImportObject) => void;
}) {
  const t = useTranslations("crm");
  const [selected, setSelected] = useState<CrmImportObject | null>(null);

  return (
    <div className="flex flex-col gap-5">
      <RadioGroup
        aria-label={t("whatToImport")}
        value={selected ?? ""}
        onValueChange={(value) => {
          if (typeof value !== "string" || value === "") return;
          setSelected(value as CrmImportObject);
        }}
        className="grid gap-3 sm:grid-cols-3"
      >
        {OBJECTS(t).map((object) => (
          <label
            key={object.id}
            className={cn(
              "flex cursor-pointer flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-shadow duration-150 outline-none focus-within:ring-2 focus-within:ring-ring hover:ring-foreground/20",
              selected === object.id && "ring-2 ring-ring",
            )}
          >
            <span className="flex items-center gap-2.5">
              <RadioGroupItem value={object.id} />
              <span className="text-sm font-medium">{object.title}</span>
            </span>
            <span className="text-[13px] text-muted-foreground">
              {object.description}
            </span>
          </label>
        ))}
      </RadioGroup>
      <div>
        <Button
          type="button"
          onClick={() => {
            if (selected) onStart(selected);
          }}
          disabled={selected === null}
        >
          {t("startCsvImport")}
        </Button>
      </div>
    </div>
  );
}
