import {
  findMembershipByUserId,
  replaceAgentModelCatalog,
} from "@systemcraft/db";
import { OPENAI_BASE_URL } from "@systemcraft/shared";
import { auth } from "@/platform/auth/server";
import { fetchOpenAIChatGPTPlanCatalog } from "@/lib/agent/openai-catalog";
import {
  exchangeOpenAIOAuthCode,
  openAIOAuthConfigured,
  openSealedOpenAIOAuthTransaction,
  saveOpenAIOAuthConnection,
} from "@/lib/openai-oauth";
import { routes } from "@/lib/routes";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const COOKIE_NAME =
  process.env["NODE_ENV"] === "production"
    ? "__Host-systemcraft-openai-oauth"
    : "systemcraft-openai-oauth";

function appUrl(path: string): URL {
  const appOrigin = process.env["NEXT_PUBLIC_APP_URL"];
  if (!appOrigin) throw new Error("The app origin isn't configured.");
  return new URL(path, appOrigin);
}

function redirectToAgent(status: "connected" | "error"): NextResponse {
  const url = appUrl(routes.agent);
  url.searchParams.set("openai", status);
  const response = NextResponse.redirect(url);
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  if (!openAIOAuthConfigured()) return redirectToAgent("error");

  const transactionCookie = request.cookies.get(COOKIE_NAME)?.value;
  const transaction = transactionCookie
    ? openSealedOpenAIOAuthTransaction(transactionCookie)
    : null;
  const returnedState = request.nextUrl.searchParams.get("state");
  if (!transaction || !returnedState || returnedState !== transaction.state) {
    return redirectToAgent("error");
  }

  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return redirectToAgent("error");
  }
  const membership = await findMembershipByUserId(data.user.id);
  if (
    !membership ||
    data.user.id !== transaction.ownerId ||
    membership.workspace.id !== transaction.workspaceId
  ) {
    return redirectToAgent("error");
  }

  if (request.nextUrl.searchParams.has("error")) {
    return redirectToAgent("error");
  }
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return redirectToAgent("error");

  try {
    const tokens = await exchangeOpenAIOAuthCode({
      code,
      transaction,
      returnedClientId: request.nextUrl.searchParams.get("client_id"),
    });
    await saveOpenAIOAuthConnection(transaction.workspaceId, tokens);
    try {
      const catalog = await fetchOpenAIChatGPTPlanCatalog(tokens.accessToken);
      if (catalog.valid) {
        await replaceAgentModelCatalog(
          transaction.workspaceId,
          "openai",
          OPENAI_BASE_URL,
          catalog.models,
        );
      }
    } catch {
      // Connection succeeds independently of the optional initial model refresh.
    }
    return redirectToAgent("connected");
  } catch {
    return redirectToAgent("error");
  }
}
