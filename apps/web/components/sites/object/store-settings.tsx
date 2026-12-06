"use client";

import {
  Badge,
  Button,
  Card,
  Checkbox,
  FieldError,
  IconButton,
  Input,
} from "@systemcraft/design-system/components";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  PlusIcon,
  ShoppingBagIcon,
  Trash2Icon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import {
  STORE_SETUP_KEYS,
  addStoreProduct,
  duplicateStoreProduct,
  moveStoreProduct,
  parsePrice,
  removeStoreProduct,
  setStoreSetup,
  storeReadiness,
  updateStoreProduct,
  type StoreDocument,
} from "../site-store-editor";
import { DraftInput } from "./draft-input";

const PRODUCT_GRID =
  "grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-center";

export function StoreSettings({
  document,
  onChange,
}: {
  document: StoreDocument;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  const format = useFormatter();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [touched, setTouched] = useState(false);
  const nameId = useId();
  const priceId = useId();
  const readiness = storeReadiness(document);
  const parsed = parsePrice(price);
  const nameError = touched && !name.trim();
  const priceError = touched && price.trim() !== "" && parsed === null;

  const add = () => {
    setTouched(true);
    // An empty price means free; anything typed must parse.
    const value = price.trim() === "" ? 0 : parsed;
    if (!name.trim() || value === null) return;
    onChange(addStoreProduct(document, name, value));
    setName("");
    setPrice("");
    setTouched(false);
    nameRef.current?.focus();
  };

  const total = document.products.reduce((sum, product) => sum + product.price, 0);
  const money = (value: number) =>
    format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{t("kind.storeSetup")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("kind.storeSetupHint")}</p>
        </div>
        <Badge variant={readiness.issues.length === 0 ? "default" : "secondary"}>
          {t("kind.storeSetupProgress", {
            done: readiness.setupDone,
            total: readiness.setupTotal,
          })}
        </Badge>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {STORE_SETUP_KEYS.map((key) => (
          <label
            key={key}
            className="flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm"
          >
            <Checkbox
              checked={document.setup[key] ?? false}
              onCheckedChange={(checked) =>
                onChange(setStoreSetup(document, key, checked === true))
              }
            />
            {t(`kind.store${key[0]!.toUpperCase()}${key.slice(1)}`)}
          </label>
        ))}
      </div>

      <div className="mt-6 border-t pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-medium">{t("kind.storeProducts")}</h3>
          {document.products.length > 0 ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("kind.storeSummary", {
                count: document.products.length,
                total: money(total),
              })}
            </p>
          ) : null}
        </div>
        <form
          className={`mt-3 ${PRODUCT_GRID} sm:items-start`}
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
          noValidate
        >
          <div>
            <Input
              ref={nameRef}
              id={nameId}
              aria-label={t("kind.storeProductName")}
              placeholder={t("kind.storeProductName")}
              aria-invalid={nameError || undefined}
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {nameError ? <FieldError>{t("kind.storeNameRequired")}</FieldError> : null}
          </div>
          <div>
            <Input
              id={priceId}
              aria-label={t("kind.storeProductPrice")}
              placeholder={t("kind.storeProductPrice")}
              inputMode="decimal"
              aria-invalid={priceError || undefined}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            {priceError ? <FieldError>{t("kind.storePriceInvalid")}</FieldError> : null}
          </div>
          <Button type="submit">
            <PlusIcon className="size-4" /> {t("kind.storeAddProduct")}
          </Button>
        </form>

        {document.products.length === 0 ? (
          <div className="mt-4 flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center">
            <ShoppingBagIcon className="size-6 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">{t("kind.storeNoProducts")}</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {t("kind.storeNoProductsHint")}
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {document.products.map((product, index) => (
              <li key={product.id} className={`rounded-md border p-3 ${PRODUCT_GRID}`}>
                <DraftInput
                  aria-label={t("kind.storeProductName")}
                  maxLength={120}
                  value={product.name}
                  isValid={(text) => text.trim().length > 0}
                  onCommit={(text) =>
                    onChange(updateStoreProduct(document, product.id, { name: text }))
                  }
                />
                <DraftInput
                  aria-label={t("kind.storeProductPrice")}
                  inputMode="decimal"
                  value={String(product.price)}
                  isValid={(text) => parsePrice(text) !== null}
                  onCommit={(text) =>
                    onChange(
                      updateStoreProduct(document, product.id, {
                        price: parsePrice(text) ?? product.price,
                      }),
                    )
                  }
                />
                <div className="flex items-center gap-0.5">
                  <IconButton
                    label={t("common.moveUp")}
                    disabled={index === 0}
                    onClick={() => onChange(moveStoreProduct(document, product.id, -1))}
                  >
                    <ArrowUpIcon />
                  </IconButton>
                  <IconButton
                    label={t("common.moveDown")}
                    disabled={index === document.products.length - 1}
                    onClick={() => onChange(moveStoreProduct(document, product.id, 1))}
                  >
                    <ArrowDownIcon />
                  </IconButton>
                  <IconButton
                    label={t("kind.storeDuplicateProduct")}
                    onClick={() =>
                      onChange(
                        duplicateStoreProduct(document, product.id, t("kind.storeCopySuffix")),
                      )
                    }
                  >
                    <CopyIcon />
                  </IconButton>
                  <IconButton
                    label={t("kind.storeRemoveProduct")}
                    onClick={() => onChange(removeStoreProduct(document, product.id))}
                  >
                    <Trash2Icon />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
        {readiness.issues.length > 0 && document.products.length > 0 ? (
          <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
            {readiness.issues
              .filter((issue) => issue !== "noProducts")
              .map((issue) => (
                <li key={issue}>{t(`kind.storeIssue.${issue}`)}</li>
              ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}
