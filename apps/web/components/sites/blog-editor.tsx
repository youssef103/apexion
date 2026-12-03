"use client";

import {
  Badge,
  Button,
  Card,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@systemcraft/design-system/components";
import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { type BlogPost, type SiteDocument } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { RichTextEditor } from "@/components/crm/rich-text/rich-text-editor";
import { sitesPressClass } from "./sites-ui";

const newId = () => crypto.randomUUID();

function newPost(title: string, category: string): BlogPost {
  return {
    id: newId(),
    title,
    slug: `post-${Date.now().toString(36)}`,
    content: "",
    description: "",
    status: "draft",
    category,
    author: "",
    keywords: [],
    coverImageKey: null,
    scheduledAt: null,
    seo: { title: "", description: "" },
    updatedAt: new Date().toISOString(),
  };
}

export function BlogPanel({
  document,
  onChange,
}: {
  document: Extract<SiteDocument, { kind: "blogs" }>;
  onChange: (next: SiteDocument) => void;
}) {
  const [view, setView] = useState("posts");
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = document.posts.find((post) => post.id === activeId) ?? null;
  const updatePost = (post: BlogPost) =>
    onChange({
      ...document,
      posts: document.posts.map((item) =>
        item.id === post.id
          ? { ...post, updatedAt: new Date().toISOString() }
          : item,
      ),
    });
  const t = useTranslations("sites");
  const addPost = () => {
    const post = newPost(t("blog.newPost"), t("blog.defaultCategory"));
    onChange({ ...document, posts: [...document.posts, post] });
    setActiveId(post.id);
  };

  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label={t("blog.views")}
        className="flex flex-wrap gap-4 border-b"
      >
        {[
          ["posts", t("blog.posts")],
          ["imported", t("blog.imported")],
          ["csv", t("blog.csvImports")],
          ["rss", t("blog.rssImports")],
          ["comments", t("blog.comments")],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setView(value)}
            aria-current={view === value ? "page" : undefined}
            className={cn(
              sitesPressClass,
              "border-b-2 pb-3 text-sm font-medium",
              view === value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {view === "posts" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={addPost}>
              <PlusIcon className="size-4" /> {t("blog.newPost")}
            </Button>
            <Field>
              <FieldLabel htmlFor="blogeditor-siteaddress">
                {t("blog.siteAddress")}
              </FieldLabel>
              <Input
                id="blogeditor-siteaddress"
                value={document.slug}
                onChange={(e) =>
                  onChange({ ...document, slug: e.target.value })
                }
                placeholder="my-blog"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="blogeditor-description">
                {t("common.description")}
              </FieldLabel>
              <Input
                id="blogeditor-description"
                value={document.metaDescription}
                maxLength={100}
                onChange={(e) =>
                  onChange({ ...document, metaDescription: e.target.value })
                }
                placeholder="A short description of your blog"
              />
            </Field>
          </div>
          <Card className="py-0">
            {document.posts.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
                <p className="text-sm font-medium">{t("blog.noPosts")}</p>
                <p className="text-sm text-muted-foreground">
                  {t("blog.noPostsHint")}
                </p>
                <Button onClick={addPost}>{t("blog.newPost")}</Button>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("blog.post")}</TableHead>
                    <TableHead>{t("common.lastUpdated")}</TableHead>
                    <TableHead>{t("blog.category")}</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {document.posts.map((post) => (
                    <TableRow
                      key={post.id}
                      onClick={() => setActiveId(post.id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="font-medium">
                        {post.title}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(post.updatedAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell>{post.category}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{post.status}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
          {active ? (
            <Card className="p-5">
              <h2 className="text-lg font-semibold">{active.title}</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="blogeditor-title">
                    {t("common.title")}
                  </FieldLabel>
                  <Input
                    id="blogeditor-title"
                    value={active.title}
                    onChange={(e) =>
                      updatePost({ ...active, title: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="blogeditor-urlslug">
                    {t("blog.urlSlug")}
                  </FieldLabel>
                  <Input
                    id="blogeditor-urlslug"
                    value={active.slug}
                    onChange={(e) =>
                      updatePost({ ...active, slug: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="blogeditor-publishsettings">
                    {t("blog.publishSettings")}
                  </FieldLabel>
                  <Select
                    value={active.status}
                    onValueChange={(value) =>
                      updatePost({
                        ...active,
                        status: value as BlogPost["status"],
                      })
                    }
                  >
                    <SelectTrigger id="blogeditor-publishsettings">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">{t("blog.draft")}</SelectItem>
                      <SelectItem value="published">
                        {t("blog.publish")}
                      </SelectItem>
                      <SelectItem value="scheduled">
                        {t("blog.schedule")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                {active.status === "scheduled" ? (
                  <Field>
                    <FieldLabel htmlFor="blogeditor-scheduledfor">
                      {t("blog.scheduledFor")}
                    </FieldLabel>
                    <Input
                      id="blogeditor-scheduledfor"
                      type="datetime-local"
                      value={active.scheduledAt ?? ""}
                      onChange={(e) =>
                        updatePost({ ...active, scheduledAt: e.target.value })
                      }
                    />
                  </Field>
                ) : null}
                <Field>
                  <FieldLabel htmlFor="blogeditor-category">
                    {t("blog.category")}
                  </FieldLabel>
                  <Input
                    id="blogeditor-category"
                    value={active.category}
                    onChange={(e) =>
                      updatePost({ ...active, category: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="blogeditor-author">
                    {t("blog.author")}
                  </FieldLabel>
                  <Input
                    id="blogeditor-author"
                    value={active.author}
                    onChange={(e) =>
                      updatePost({ ...active, author: e.target.value })
                    }
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="blogeditor-keywords">
                  {t("blog.keywords")}
                </FieldLabel>
                <Input
                  id="blogeditor-keywords"
                  className="mt-3"
                  value={active.keywords.join(", ")}
                  onChange={(e) =>
                    updatePost({
                      ...active,
                      keywords: e.target.value
                        .split(",")
                        .map((item) => item.trim()),
                    })
                  }
                />
              </Field>
              <Field>
                <FieldLabel>{t("blog.postDescription")}</FieldLabel>
                <Textarea
                  aria-label={t("blog.postDescription")}
                  className="mt-3"
                  maxLength={250}
                  value={active.description}
                  onChange={(e) =>
                    updatePost({ ...active, description: e.target.value })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  {active.description.length}/250
                </p>
              </Field>
              <Field>
                <FieldLabel>{t("blog.content")}</FieldLabel>
                <div className="mt-3">
                  <RichTextEditor
                    value={active.content}
                    onChange={(html) =>
                      updatePost({ ...active, content: html })
                    }
                    placeholder={t("blog.writePost")}
                    ariaLabel={t("blog.postContent")}
                    minHeight="14rem"
                  />
                </div>
              </Field>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                disabled
                title={t("blog.contentAiPlanned")}
              >
                {t("blog.contentAi")}
              </Button>
            </Card>
          ) : null}
        </>
      ) : (
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">
            {view === "imported"
              ? t("blog.importedPlanned")
              : view === "comments"
                ? t("blog.commentsPlanned")
                : t("blog.importsPlanned")}
          </p>
        </Card>
      )}
    </div>
  );
}
